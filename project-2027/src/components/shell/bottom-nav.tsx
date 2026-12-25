"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { IconTile } from "@/components/ui/card";
import { NavMoreIcon } from "@/components/ui/symbols";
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

const item = "u-pt-12 relative flex h-full flex-col items-center transition-transform duration-150 active:scale-95 motion-reduce:active:scale-100";
const itemLabel = "u-text-34 -mt-0.5 leading-tight";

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
        {/* Altura da referência; nos celulares estreitos, nunca menor do que o dedo precisa. */}
        <ul className="mx-auto grid h-(--nav-h) max-w-lg grid-cols-5">
          {primary.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(item, active ? "text-accent-bright" : "text-nav")}
                >
                  <Icon className="u-size-64" />
                  <span className={cn(itemLabel, active ? "font-bold" : "text-fg")}>{label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setOpenedAt(pathname)}
              className={cn(item, "w-full", moreActive ? "text-accent-bright" : "text-nav")}
              aria-haspopup="dialog"
            >
              <span className="relative">
                <NavMoreIcon className="u-size-64" />
                {unread > 0 && <span className="absolute right-0 top-[calc(3*var(--u))] size-2 rounded-full bg-go-fill" aria-hidden />}
              </span>
              <span className={cn(itemLabel, moreActive ? "font-bold" : "text-fg")}>
                Mais
                {unread > 0 && <span className="sr-only"> ({unread === 1 ? "1 notificação não lida" : `${unread} notificações não lidas`})</span>}
              </span>
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onClose={() => setOpenedAt(null)} title="Mais">
        <div className="grid grid-cols-2 gap-2.5">
          {others.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "relative flex min-w-0 items-center gap-2.5 rounded-card border p-2.5 transition-colors",
                isActive(pathname, href) ? "border-accent-line bg-accent-soft" : "border-card-line bg-surface hover:bg-surface-2",
              )}
            >
              <IconTile className="size-10">
                <Icon />
              </IconTile>
              <span className="num min-w-0 text-[17px] font-bold leading-tight text-fg">{label}</span>
              {href === "/notificacoes" && unread > 0 && (
                <span className="num absolute -right-1.5 -top-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-go-solid px-1.5 text-sm font-bold text-white">
                  {unreadLabel(unread)}
                  <span className="sr-only"> não lidas</span>
                </span>
              )}
            </Link>
          ))}
        </div>
        <p className="group-title mb-2 mt-6">Atalhos</p>
        <ul className="divide-y divide-line rounded-card border border-card-line bg-surface">
          {EXTRA_LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="num flex h-12 items-center px-4 text-[17px] text-fg">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <LogoutForm action={logout} className="mt-6">
          <button type="submit" className="num flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[17px] font-bold text-fg hover:bg-surface-2">
            <LogOut className="size-4" /> Sair da conta
          </button>
        </LogoutForm>
      </Sheet>
    </>
  );
}
