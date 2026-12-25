"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Toda tela nova começa no topo, com a marca inteira à vista. O Next só volta ao topo quando o conteúdo
 * da tela nova ficou fora da vista: uma rolagem pequena na tela anterior deixava o alto da seguinte cortado.
 * Voltar e avançar continuam no ponto em que a pessoa estava, e links para uma parte da tela (#) vão até ela.
 */
export function StartAtTop() {
  const pathname = usePathname();
  const shown = useRef(pathname);
  const revisited = useRef<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      revisited.current = window.location.pathname;
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    const back = revisited.current === pathname;
    revisited.current = null;
    if (!back && !window.location.hash && window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}
