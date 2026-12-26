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
    let placed = 0;
    const showCurrent = () => {
      const current = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (current) {
        const box = el.getBoundingClientRect();
        const tab = current.getBoundingClientRect();
        if (tab.left < box.left || tab.right > box.right) el.scrollLeft += tab.left - box.left - (box.width - tab.width) / 2;
      }
      placed = el.scrollLeft;
    };
    showCurrent();
    // A largura muda quando a tela gira ou quando a fonte chega depois. Quem já rolou a fileira fica onde está.
    const resized = new ResizeObserver(() => {
      if (el.scrollLeft === placed) showCurrent();
      update();
    });
    resized.observe(el);
    resized.observe(row);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      resized.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [active]);

  return { ref, "data-fade-left": edges.left ? "1" : undefined, "data-fade-right": edges.right ? "1" : undefined };
}
