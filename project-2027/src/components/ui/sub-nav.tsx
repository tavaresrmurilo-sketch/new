"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export type SubNavItem = { href: string; label: string; exact?: boolean };

/** Navegação secundária do módulo (rolagem horizontal no celular). */
export function SubNav({ items, id }: { items: SubNavItem[]; id: string }) {
  const pathname = usePathname();
  const activeHref = items
    .filter((i) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav className="no-scrollbar -mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0" aria-label="Seções">
      <ul className="flex w-max gap-1 rounded-2xl border border-line bg-surface p-1">
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <li key={item.href} className="relative">
              {active && (
                <motion.span
                  layoutId={`subnav-${id}`}
                  className="absolute inset-0 rounded-xl bg-surface-3"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-9 items-center rounded-xl px-3.5 text-[13px] font-semibold transition-colors",
                  active ? "text-fg" : "text-muted hover:text-fg",
                )}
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
