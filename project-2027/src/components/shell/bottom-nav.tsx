"use client";

import { LogOut } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { IconTile } from "@/components/ui/card";
import Link from "@/components/ui/link";
import { Sheet } from "@/components/ui/sheet";
import { NavMoreIcon } from "@/components/ui/symbols";
import { LogoutForm } from "./logout-form";
import { BOTTOM_ITEMS, isActive, NAV_ITEMS, unreadLabel } from "./nav-items";
import { useDestination } from "./navigation";
import { usePreloadOnTouch } from "./smart-preload";
import { Unread } from "./unread";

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

export function BottomNav({ logout, unread }: { logout: () => Promise<void>; unread: Promise<number> }) {
  const pathname = usePathname();
  const destination = useDestination();
  const preload = usePreloadOnTouch();
  // O destaque vai para a aba tocada já no toque, antes de a tela chegar.
  const shown = destination ?? pathname;
  // Guarda em qual página o painel foi aberto: ao navegar, ele fecha sem precisar de efeito.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const moreOpen = openedAt === pathname;
  // Ao tocar num item, o painel fecha já, sem esperar a tela nova.
  const closeMore = () => setOpenedAt(null);
  const primary = NAV_ITEMS.filter((i) => BOTTOM_ITEMS.includes(i.href));
  const others = NAV_ITEMS.filter((i) => !BOTTOM_ITEMS.includes(i.href));
  const moreActive = others.some((i) => isActive(shown, i.href));

  return (
    <>
      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg lg:hidden"
        aria-label="Principal"
      >
        {/* Altura da referência; nos celulares estreitos, nunca menor do que o dedo precisa. */}
        <ul className="mx-auto grid h-(--nav-h) max-w-lg grid-cols-5">
          {primary.map(({ href, label, icon: Icon }) => {
            const active = isActive(shown, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  onPointerDown={() => preload(href)}
                  aria-current={isActive(pathname, href) ? "page" : undefined}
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
                <Unread unread={unread}>{() => <span className="absolute right-0 top-[calc(3*var(--u))] size-2 rounded-full bg-go-fill" aria-hidden />}</Unread>
              </span>
              <span className={cn(itemLabel, moreActive ? "font-bold" : "text-fg")}>
                Mais
                <Unread unread={unread}>{(n) => <span className="sr-only"> ({n === 1 ? "1 notificação não lida" : `${n} notificações não lidas`})</span>}</Unread>
              </span>
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onClose={closeMore} title="Mais">
        <div className="grid grid-cols-2 gap-2.5">
          {others.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onPointerDown={() => preload(href)}
              onClick={closeMore}
              className={cn(
                "relative flex min-w-0 items-center gap-2.5 rounded-card border p-2.5 transition-colors",
                isActive(pathname, href) ? "border-accent-line bg-accent-soft" : "border-card-line bg-surface hover:bg-surface-2",
              )}
            >
              <IconTile className="size-10">
                <Icon />
              </IconTile>
              <span className="num min-w-0 text-[17px] font-bold leading-tight text-fg">{label}</span>
              {href === "/notificacoes" && (
                <Unread unread={unread}>
                  {(n) => (
                    <span className="num absolute -right-1.5 -top-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-go-solid px-1.5 text-sm font-bold text-white">
                      {unreadLabel(n)}
                      <span className="sr-only"> não lidas</span>
                    </span>
                  )}
                </Unread>
              )}
            </Link>
          ))}
        </div>
        <p className="group-title mb-2 mt-6">Atalhos</p>
        <ul className="divide-y divide-line rounded-card border border-card-line bg-surface">
          {EXTRA_LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} onClick={closeMore} className="num flex h-12 items-center px-4 text-[17px] text-fg">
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
