"use client";

import { m } from "framer-motion";
import { usePathname } from "next/navigation";
import { useDestination } from "@/components/shell/navigation";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";
import { useTabScroller } from "./use-tab-scroller";

export type SubNavItem = { href: string; label: string; exact?: boolean };

/** Navegação secundária do módulo. */
export function SubNav({ items, id }: { items: SubNavItem[]; id: string }) {
  const pathname = usePathname();
  const destination = useDestination();
  const tabOf = (path: string) =>
    items
      .filter((i) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`)))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const currentHref = tabOf(pathname);
  // A aba tocada se acende na hora, sem esperar a tela dela.
  const activeHref = (destination && tabOf(destination)) ?? currentHref;
  const row = useTabScroller(activeHref);

  return (
    <nav
      {...row}
      className="edge-fade no-scrollbar -mx-(--page-x) mb-5 overflow-x-auto px-(--page-x) sm:mx-0 sm:px-0"
      aria-label="Seções"
    >
      <ul className="flex w-max gap-0.5 rounded-card border border-card-line bg-surface p-1">
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <li key={item.href} className="relative">
              {active && <m.span layoutId={`subnav-${id}`} className="absolute inset-0 rounded-lg border border-accent-line bg-accent-soft" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <Link
                href={item.href}
                aria-current={item.href === currentHref ? "page" : undefined}
                className={cn("num relative flex h-10 items-center rounded-lg px-3 text-base transition-colors", active ? "font-bold text-accent-bright" : "text-fg hover:bg-surface-2")}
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
