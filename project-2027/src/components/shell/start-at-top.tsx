"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

const READING_POINT = "p27Leitura";

/**
 * Anota, na entrada atual do histórico, onde a pessoa estava lendo, para o "voltar". O navegador guarda isso sozinho,
 * menos quando a estrutura da próxima tela aparece antes de o endereço mudar: a posição que ele vê já é a do topo.
 * Nessa entrada, quem volta ao ponto é o app. `null` apaga a anotação e devolve a tarefa ao navegador.
 */
export function noteReadingPoint(top: number | null): void {
  const state = { ...window.history.state };
  if (top === null) delete state[READING_POINT];
  else state[READING_POINT] = top;
  window.history.replaceState(state, "");
  window.history.scrollRestoration = top === null ? "auto" : "manual";
}

function resumeReading(top: number): void {
  window.scrollTo({ top, behavior: "instant" });
  // O Safari só decide se restaura a posição dele depois do "popstate": a anotação vale até lá.
  setTimeout(() => noteReadingPoint(null));
}

/**
 * Toda tela nova começa no topo, com a marca inteira à vista. O Next só volta ao topo quando o conteúdo
 * da tela nova ficou fora da vista: uma rolagem pequena na tela anterior deixava o alto da seguinte cortado.
 * Voltar e avançar continuam no ponto em que a pessoa estava, e links para uma parte da tela (#) vão até ela.
 */
export function StartAtTop() {
  const pathname = usePathname();
  const shown = useRef(pathname);
  const revisited = useRef<{ path: string; top?: number } | null>(null);

  useEffect(() => {
    // O app recarregou numa entrada que já tinha o ponto anotado.
    const noted: number | undefined = window.history.state?.[READING_POINT];
    if (noted !== undefined) resumeReading(noted);
    const onPopState = (event: PopStateEvent) => {
      revisited.current = { path: window.location.pathname, top: event.state?.[READING_POINT] };
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    const back = revisited.current?.path === pathname ? revisited.current : null;
    revisited.current = null;
    if (back) {
      if (back.top !== undefined) resumeReading(back.top);
      return;
    }
    // A entrada nova nasce com o modo da anterior.
    window.history.scrollRestoration = "auto";
    if (!window.location.hash && window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}
