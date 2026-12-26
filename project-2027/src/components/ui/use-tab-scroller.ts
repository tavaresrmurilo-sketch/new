"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Fileira de abas que rola de lado no celular: a aba atual sempre aparece (rola até ela, sem
 * animação) e as bordas esmaecem do lado em que há mais abas, para ninguém achar que o menu
 * "acabou". Quem usa precisa das classes `edge-fade no-scrollbar overflow-x-auto`.
 */
export function useTabScroller(active: string | undefined) {
  const ref = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    const row = el?.firstElementChild;
    if (!el || !row) return;
    const update = () => setEdges({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    const size = () => `${el.clientWidth} ${el.scrollWidth}`;
    let measured = "";
    /** Mostra a aba atual. Se ela já aparece inteira com a fileira em `start`, é ali que a fileira fica. */
    const showCurrent = (start: number) => {
      const current = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (current) {
        const box = el.getBoundingClientRect();
        const tab = current.getBoundingClientRect();
        const left = tab.left - box.left + el.scrollLeft;
        const whole = left >= start && left + tab.width <= start + box.width;
        el.scrollLeft = whole ? start : left - (box.width - tab.width) / 2;
      }
      measured = size();
    };
    showCurrent(el.scrollLeft);
    // A largura muda quando a tela gira ou quando a fonte chega depois: a posição é refeita do começo. Quem já rolou a
    // fileira fica onde está. Vale o gesto, e não a posição: quando a fileira encolhe, o navegador a rola sozinho.
    let moved = false;
    const byHand = () => {
      moved = true;
    };
    const gestures = ["touchmove", "wheel", "focusin"] as const;
    for (const gesture of gestures) el.addEventListener(gesture, byHand, { passive: true });
    const resized = new ResizeObserver(() => {
      if (!moved && size() !== measured) showCurrent(0);
      update();
    });
    resized.observe(el);
    resized.observe(row);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      resized.disconnect();
      el.removeEventListener("scroll", update);
      for (const gesture of gestures) el.removeEventListener(gesture, byHand);
    };
  }, [active]);

  return { ref, "data-fade-left": edges.left ? "1" : undefined, "data-fade-right": edges.right ? "1" : undefined };
}
