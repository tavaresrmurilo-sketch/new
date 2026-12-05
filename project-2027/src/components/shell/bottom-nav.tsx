"use client";

import { Ellipsis, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { Sheet } from "@/components/ui/sheet";
import { BOTTOM_ITEMS, isActive, NAV_ITEMS } from "./nav-items";

const EXTRA_LINKS = [
  { href: "/evolucao/diario", label: "Diário de treino" },
  { href: "/evolucao/relatorio", label: "Relatório semanal" },
  { href: "/nutricao/compras", label: "Lista de compras" },
  { href: "/nutricao/geladeira", label: "Minha geladeira" },
  { href: "/agenda/tarefas", label: "Tarefas" },
  { href: "/recuperacao/mobilidade", label: "Mobilidade" },
];

export function BottomNav({ logout }: { logout: () => Promise<void> }) {
  const pathname = usePathname();
  // Guarda em qual página o painel foi aberto: ao navegar, ele fecha sem precisar de efeito.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const moreOpen = openedAt === pathname;
  const primary = NAV_ITEMS.filter((i) => BOTTOM_ITEMS.includes(i.href));
  const others = NAV_ITEMS.filter((i) => !BOTTOM_ITEMS.includes(i.href));
  const moreActive = others.some((i) => isActive(pathname, i.href));

  return (
    <>
      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-black/85 backdrop-blur-xl lg:hidden"
        aria-label="Principal"
      >
        <ul className="mx-auto grid h-16 max-w-lg grid-cols-5">
          {primary.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className="relative flex h-full flex-col items-center justify-center gap-1"
                >
                  {active && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-accent" />}
                  <Icon className={cn("size-[22px] transition-colors", active ? "text-fg" : "text-dim")} strokeWidth={active ? 2.2 : 1.8} />
                  <span className={cn("text-[10.5px] font-semibold tracking-wide", active ? "text-fg" : "text-dim")}>{label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setOpenedAt(pathname)}
              className="relative flex h-full w-full flex-col items-center justify-center gap-1"
              aria-haspopup="dialog"
            >
              {moreActive && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-accent" />}
              <Ellipsis className={cn("size-[22px]", moreActive ? "text-fg" : "text-dim")} />
              <span className={cn("text-[10.5px] font-semibold tracking-wide", moreActive ? "text-fg" : "text-dim")}>Mais</span>
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onClose={() => setOpenedAt(null)} title="Mais">
        <div className="grid grid-cols-2 gap-3">
          {others.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-col gap-6 rounded-3xl border p-4 transition-colors",
                isActive(pathname, href) ? "border-accent-line bg-accent-soft" : "border-line bg-surface-2 hover:border-line-strong",
              )}
            >
              <Icon className="size-6 text-accent" />
              <span className="text-[15px] font-semibold text-fg">{label}</span>
            </Link>
          ))}
        </div>
        <p className="label-caps mb-2 mt-6">Atalhos</p>
        <ul className="divide-y divide-line rounded-3xl border border-line bg-surface-2">
          {EXTRA_LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex h-12 items-center px-4 text-[15px] text-fg">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <form action={logout} className="mt-6">
          <button type="submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-muted hover:bg-surface-2">
            <LogOut className="size-4" /> Sair da conta
          </button>
        </form>
      </Sheet>
    </>
  );
}
