"use client";

import { Ellipsis, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { LogoutForm } from "./logout-form";
import { Sheet } from "@/components/ui/sheet";
import { BOTTOM_ITEMS, isActive, NAV_ITEMS, unreadLabel } from "./nav-items";

const EXTRA_LINKS = [
  { href: "/treino/importar", label: "Importar ficha (PDF ou foto)" },
  { href: "/treino/evolucao", label: "Evolução dos treinos" },
  { href: "/evolucao/ranking", label: "Pontos e ranking" },
  { href: "/evolucao/diario", label: "Diário de treino" },
  { href: "/evolucao/relatorio", label: "Relatórios (semana e mês)" },
  { href: "/nutricao/compras", label: "Lista de compras" },
  { href: "/nutricao/geladeira", label: "Minha geladeira" },
  { href: "/agenda/tarefas", label: "Tarefas" },
  { href: "/recuperacao/mobilidade", label: "Mobilidade" },
  { href: "/ajustes/lembretes", label: "Lembretes de hoje" },
];

export function BottomNav({ logout, unread = 0 }: { logout: () => Promise<void>; unread?: number }) {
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
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg lg:hidden"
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
                  className="relative flex h-full flex-col items-center justify-center gap-1 transition-transform duration-150 active:scale-95 motion-reduce:active:scale-100"
                >
                  <span className={cn("flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200", active && "bg-accent-soft")}>
                    <Icon className={cn("size-[22px] transition-colors", active ? "text-accent-bright" : "text-dim")} strokeWidth={active ? 2.2 : 1.8} />
                  </span>
                  <span className={cn("text-[11px] font-semibold", active ? "text-fg" : "text-dim")}>{label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setOpenedAt(pathname)}
              className="relative flex h-full w-full flex-col items-center justify-center gap-1 transition-transform duration-150 active:scale-95 motion-reduce:active:scale-100"
              aria-haspopup="dialog"
            >
              <span className={cn("relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200", moreActive && "bg-accent-soft")}>
                <Ellipsis className={cn("size-[22px]", moreActive ? "text-accent-bright" : "text-dim")} />
                {unread > 0 && <span className="absolute right-2.5 top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-bg" aria-hidden />}
              </span>
              <span className={cn("text-[11px] font-semibold", moreActive ? "text-fg" : "text-dim")}>
                Mais
                {unread > 0 && <span className="sr-only"> ({unread === 1 ? "1 notificação não lida" : `${unread} notificações não lidas`})</span>}
              </span>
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
              <span className="flex items-start justify-between gap-2">
                <Icon className="size-6 text-accent" />
                {href === "/notificacoes" && unread > 0 && (
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold text-white">
                    {unreadLabel(unread)}
                    <span className="sr-only"> não lidas</span>
                  </span>
                )}
              </span>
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
        <LogoutForm action={logout} className="mt-6">
          <button type="submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-muted hover:bg-surface-2">
            <LogOut className="size-4" /> Sair da conta
          </button>
        </LogoutForm>
      </Sheet>
    </>
  );
}
