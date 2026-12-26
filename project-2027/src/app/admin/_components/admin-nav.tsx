"use client";

import { usePathname } from "next/navigation";
import Link from "@/components/ui/link";
import { useTabScroller } from "@/components/ui/use-tab-scroller";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/admin", label: "Visão geral" },
  { href: "/admin/usuarios", label: "Usuários" },
  { href: "/admin/indicacoes", label: "Indicações" },
  { href: "/admin/suporte", label: "Suporte" },
  { href: "/admin/comunicados", label: "Comunicados" },
  { href: "/admin/planos", label: "Planos" },
  { href: "/admin/sistema", label: "Sistema" },
  { href: "/admin/versoes", label: "Versões" },
  { href: "/admin/auditoria", label: "Auditoria" },
  { href: "/admin/dispositivos", label: "Dispositivos" },
  { href: "/admin/seguranca", label: "Segurança" },
  { href: "/admin/copias", label: "Cópias" },
];

export function AdminNav() {
  const pathname = usePathname();
  const row = useTabScroller(pathname);
  return (
    <nav {...row} aria-label="Administração" className="edge-fade no-scrollbar mx-auto flex max-w-[1240px] gap-1 overflow-x-auto px-3 pb-2 sm:px-5">
      {ITEMS.map((item) => {
        const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-colors lg:py-1.5",
              active ? "bg-accent-soft text-accent-bright" : "text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
