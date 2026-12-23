"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
  return (
    <nav aria-label="Administração" className="no-scrollbar mx-auto flex max-w-[1240px] gap-1 overflow-x-auto px-3 pb-2 sm:px-5">
      {ITEMS.map((item) => {
        const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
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
