"use client";

import { useRouter, usePathname } from "next/navigation";
import { useEffect } from "react";
import { mostUsed, PRELOADABLE, readVisits, recordVisit } from "@/lib/client/most-used";

type Router = ReturnType<typeof useRouter>;
type PrefetchOptions = NonNullable<Parameters<Router["prefetch"]>[1]>;

/** Quantas telas ficam prontas além da atual. Com o uso comum, são as outras três abas. */
const SCREENS = 3;
/** Espera depois de a tela aparecer, para não disputar a conexão com ela. */
const AFTER_SCREEN_MS = 900;
/** Depois de um registro, o que estava pronto deixa de valer: espera a pessoa terminar antes de refazer. */
const AFTER_CHANGE_MS = 3000;
/** Uma tela de cada vez. */
const BETWEEN_MS = 350;

/** Busca a tela inteira, com os dados. (O padrão do Next traz só a parte fixa, que aqui não existe.) */
function preload(router: Router, path: string, onInvalidate?: () => void): void {
  router.prefetch(path, { kind: "full" as PrefetchOptions["kind"], onInvalidate });
}

/** Economia de dados ligada, conexão muito lenta ou sem conexão: só carrega o que a pessoa pedir. */
function shouldSpareNetwork(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !navigator.onLine || connection?.saveData === true || /(^|-)2g$/.test(connection?.effectiveType ?? "");
}

/**
 * Pré-carregamento inteligente: com a tela atual pronta e o aparelho parado, deixa prontas as telas que a pessoa mais
 * abre. A troca de aba, então, não espera o servidor. Os dados não envelhecem: um registro descarta o que foi
 * carregado antes (o Next avisa por `onInvalidate`) e, sem registro, vale por três minutos (next.config.ts).
 */
export function SmartPreload() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    recordVisit(pathname);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const start = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => next(mostUsed(readVisits(), pathname, SCREENS)), delay);
    };
    const next = (paths: string[]) => {
      const [path, ...rest] = paths;
      if (stopped || !path || shouldSpareNetwork()) return;
      // Com o app em segundo plano, espera a pessoa voltar.
      if (document.visibilityState === "hidden") {
        document.addEventListener("visibilitychange", () => !stopped && start(AFTER_SCREEN_MS), { once: true });
        return;
      }
      preload(router, path, () => !stopped && start(AFTER_CHANGE_MS));
      timer = setTimeout(() => next(rest), BETWEEN_MS);
    };

    start(AFTER_SCREEN_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pathname, router]);

  return null;
}

/**
 * Para as barras de navegação: começa a buscar a tela quando o dedo encosta, um pouco antes de o toque terminar. Se ela
 * já estiver pronta, não pede nada.
 */
export function usePreloadOnTouch(): (path: string) => void {
  const router = useRouter();
  return (path) => {
    if (PRELOADABLE.some((p) => p === path) && path !== window.location.pathname && navigator.onLine) preload(router, path);
  };
}
