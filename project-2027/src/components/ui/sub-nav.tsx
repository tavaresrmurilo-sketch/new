"use client";

import { m } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type SubNavItem = { href: string; label: string; exact?: boolean };

/**
 * Navegação secundária do módulo. No celular rola de lado: a aba atual sempre aparece (rola até
 * ela) e as bordas esmaecem do lado em que há mais abas, para ninguém achar que o menu "acabou".
 */
export function SubNav({ items, id }: { items: SubNavItem[]; id: string }) {
  const pathname = usePathname();
  const activeHref = items
    .filter((i) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const scroller = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => setEdges({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    // A aba atual entra na área visível (sem animação, para não chamar atenção ao abrir a tela).
    const active = el.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) {
      const box = el.getBoundingClientRect();
      const tab = active.getBoundingClientRect();
      if (tab.left < box.left || tab.right > box.right) el.scrollLeft += tab.left - box.left - (box.width - tab.width) / 2;
    }
    const frame = requestAnimationFrame(update);
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [activeHref]);

  return (
    <nav
      ref={scroller}
      data-fade-left={edges.left ? "1" : undefined}
      data-fade-right={edges.right ? "1" : undefined}
      className="edge-fade no-scrollbar -mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0"
      aria-label="Seções"
    >
      <ul className="flex w-max gap-1 rounded-2xl border border-line bg-surface p-1">
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <li key={item.href} className="relative">
              {active && <m.span layoutId={`subnav-${id}`} className="absolute inset-0 rounded-xl bg-surface-3" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex h-10 items-center rounded-xl px-3.5 text-[13px] font-semibold transition-colors", active ? "text-fg" : "text-muted hover:text-fg")}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
