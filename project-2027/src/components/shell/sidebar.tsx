"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { LogoutForm } from "./logout-form";
import { BrandLockup } from "./logo";
import { isActive, NAV_ITEMS, unreadLabel } from "./nav-items";

export function Sidebar({ userName, logout, unread = 0 }: { userName: string; logout: () => Promise<void>; unread?: number }) {
  const pathname = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-line bg-bg px-4 py-6 lg:flex">
      <Link href="/hoje" className="mb-7 rounded-xl px-1" aria-label="PROJECT 2027, ir para Hoje">
        <BrandLockup className="[--u:0.45px]" />
      </Link>
      <nav className="flex-1" aria-label="Principal">
        <ul className="space-y-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "num flex h-11 items-center gap-3 rounded-xl px-3 text-[18px] transition-colors",
                    active ? "bg-accent-soft font-bold text-accent-bright" : "text-fg hover:bg-surface-2",
                  )}
                >
                  <Icon className={cn("size-6", !active && "text-nav")} />
                  {label}
                  {href === "/notificacoes" && unread > 0 && (
                    <span className="ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-go-solid px-1.5 text-sm font-bold text-white">
                      {unreadLabel(unread)}
                      <span className="sr-only"> não lidas</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mt-6 flex items-center gap-2 rounded-card border border-card-line bg-surface px-2.5 py-3">
        <div className="num flex size-10 shrink-0 items-center justify-center rounded-full border-[1.5px] border-leaf bg-tile-green text-xl font-bold text-fg">
          {userName.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="num line-clamp-2 break-words text-base font-bold leading-tight text-fg">{userName}</p>
          <p className="text-xs text-dim">Rumo a 2027</p>
        </div>
        <LogoutForm action={logout}>
          <button
            type="submit"
            className="flex size-9 items-center justify-center rounded-xl text-accent hover:bg-surface-3"
            aria-label="Sair"
            title="Sair"
          >
            <LogOut className="size-4" />
          </button>
        </LogoutForm>
      </div>
    </aside>
  );
}
