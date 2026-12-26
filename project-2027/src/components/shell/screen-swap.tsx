"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useDestination } from "./navigation";
import { RouteSkeleton } from "./route-skeleton";
import { noteReadingPoint } from "./start-at-top";

/** Espera antes de trocar a tela atual pela estrutura da próxima. Quase sempre os dados chegam antes disso. */
const SHOW_STRUCTURE_AFTER_MS = 200;

/**
 * Se a próxima tela demorar (conexão lenta, servidor acordando), mostra a estrutura dela no lugar da atual. Faz o
 * papel dos `loading.tsx`, com duas vantagens: não pisca quando a resposta é rápida e o conteúdo entra assim que
 * chega (depois de um `loading.tsx`, o React segura a tela por pelo menos 300 ms).
 */
export function ScreenSwap({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const destination = useDestination();
  const next = destination !== null && destination !== pathname ? destination : null;
  const [slow, setSlow] = useState<string | null>(null);
  const trip = next && `${pathname}>${next}`;
  const reading = useRef(0);
  useEffect(() => {
    if (!trip) return;
    const timer = setTimeout(() => {
      // Lido antes da troca: a estrutura é mais curta que a tela, e o navegador encurta a rolagem junto.
      reading.current = window.scrollY;
      setSlow(trip);
    }, SHOW_STRUCTURE_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(null);
    };
  }, [trip]);
  const structure = next !== null && slow === trip ? next : null;

  useLayoutEffect(() => {
    if (!structure) return;
    const from = window.location.pathname;
    const top = reading.current;
    noteReadingPoint(top);
    window.scrollTo({ top: 0, behavior: "instant" });
    return () => {
      if (window.location.pathname !== from) return;
      // A troca falhou ou foi desfeita: a pessoa continua de onde estava.
      noteReadingPoint(null);
      window.scrollTo({ top, behavior: "instant" });
    };
  }, [structure]);

  return (
    <>
      {structure && <RouteSkeleton path={structure} />}
      <div className={structure ? "hidden" : "contents"}>{children}</div>
    </>
  );
}

const noSubscribe = () => () => {};

/**
 * A estrutura enquanto a conta é conferida. Se ela aparece com o app já aberto, quase sempre é o "voltar" para uma
 * tela cujos dados um registro descartou: aí fica presa ao alto da janela, num espaço mais comprido que qualquer tela,
 * para o navegador conseguir devolver a rolagem. A tela entra no ponto em que a pessoa estava lendo.
 */
export function WaitingScreen() {
  const appOpen = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!appOpen) return <RouteSkeleton />;
  return (
    <div className="min-h-[100000px]">
      <div className="sticky top-[calc(22*var(--u)+env(safe-area-inset-top))]">
        <RouteSkeleton />
      </div>
    </div>
  );
}
