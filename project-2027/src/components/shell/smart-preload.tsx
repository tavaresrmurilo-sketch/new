"use client";

import { useRouter, usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { likelyNext, momentOf, recordMoment, recordMove, type Moment } from "@/lib/client/next-screen";
import type { PreloadPolicy } from "@/lib/economy";

type PrefetchOptions = NonNullable<Parameters<ReturnType<typeof useRouter>["prefetch"]>[1]>;

/** Espera depois de a tela aparecer, para não disputar a conexão com ela. */
const AFTER_SCREEN_MS = 900;
/** Depois de um registro, o que estava pronto deixa de valer: espera a pessoa terminar antes de refazer. */
const AFTER_CHANGE_MS = 3000;
/** Uma tela de cada vez. */
const BETWEEN_MS = 350;

/** Economia de dados ligada, conexão muito lenta ou sem conexão: só carrega o que a pessoa pedir. */
function shouldSpareNetwork(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !navigator.onLine || connection?.saveData === true || /(^|-)2g$/.test(connection?.effectiveType ?? "");
}

/**
 * Pré-carregamento inteligente: com a tela atual pronta e o aparelho parado, deixa prontas as telas para onde a pessoa
 * costuma ir em seguida. A troca de aba, então, não espera o servidor. Os dados não envelhecem: um registro descarta o
 * que foi carregado antes (o Next avisa por `onInvalidate`) e, sem registro, vale por três minutos (next.config.ts).
 *
 * Buscar a tela quando o dedo encosta na aba não ajuda: o Next faz dois pedidos seguidos, e o segundo termina junto com
 * o pedido único que o próprio toque faria (medido: 0,46 s contra 0,47 s no 4G).
 */
export function SmartPreload({ screens, chance }: PreloadPolicy) {
  const router = useRouter();
  const pathname = usePathname();
  const moment = useRef<Moment | null>(null);

  useEffect(() => {
    if (moment.current) recordMove(moment.current, pathname);
    moment.current = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const start = (delay: number, now: Moment) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        moment.current = now;
        load(likelyNext(recordMoment(now), now, { screens, chance }));
      }, delay);
    };
    const load = ([path, ...rest]: string[]) => {
      if (stopped || !path || shouldSpareNetwork()) return;
      // Com o app em segundo plano, espera a pessoa voltar.
      if (document.visibilityState === "hidden") {
        document.addEventListener("visibilitychange", () => !stopped && start(AFTER_SCREEN_MS, momentOf(pathname)), { once: true });
        return;
      }
      // A tela inteira, com os dados. (O padrão do Next traz só a parte fixa, que aqui não existe.)
      router.prefetch(path, { kind: "full" as PrefetchOptions["kind"], onInvalidate: () => !stopped && start(AFTER_CHANGE_MS, momentOf(pathname, true)) });
      timer = setTimeout(() => load(rest), BETWEEN_MS);
    };

    start(AFTER_SCREEN_MS, momentOf(pathname));
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pathname, router, screens, chance]);

  return null;
}
