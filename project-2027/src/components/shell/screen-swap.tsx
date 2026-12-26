"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { useDestination } from "./navigation";
import { RouteSkeleton } from "./route-skeleton";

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
  useEffect(() => {
    if (!trip) return;
    const timer = setTimeout(() => setSlow(trip), SHOW_STRUCTURE_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(null);
    };
  }, [trip]);
  const structure = next !== null && slow === trip ? next : null;

  useLayoutEffect(() => {
    if (!structure) return;
    const from = window.location.pathname;
    const top = window.scrollY;
    window.scrollTo({ top: 0, behavior: "instant" });
    return () => {
      // A troca falhou ou foi desfeita: a pessoa continua de onde estava.
      if (window.location.pathname === from) window.scrollTo({ top, behavior: "instant" });
    };
  }, [structure]);

  return (
    <>
      {structure && <RouteSkeleton path={structure} />}
      <div className={structure ? "hidden" : "contents"}>{children}</div>
    </>
  );
}
