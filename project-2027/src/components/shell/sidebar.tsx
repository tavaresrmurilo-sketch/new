"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { LogoutForm } from "./logout-form";
import { LogoMark, Wordmark } from "./logo";
import { isActive, NAV_ITEMS, unreadLabel } from "./nav-items";

export function Sidebar({ userName, logout, unread = 0 }: { userName: string; logout: () => Promise<void>; unread?: number }) {
  const pathname = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-line bg-bg/80 px-4 py-6 backdrop-blur-xl lg:flex">
      <Link href="/hoje" className="mb-8 flex items-center gap-3 px-2">
        <LogoMark />
        <Wordmark />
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
                    "group flex h-11 items-center gap-3 rounded-2xl px-3 text-[15px] font-medium transition-colors",
                    active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface hover:text-fg",
                  )}
                >
                  <Icon className={cn("size-[19px]", active ? "text-accent" : "text-dim group-hover:text-muted")} />
                  {label}
                  {href === "/notificacoes" && unread > 0 ? (
                    <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-bg">
                      {unreadLabel(unread)}
                      <span className="sr-only"> não lidas</span>
                    </span>
                  ) : (
                    active && <span className="ml-auto size-1.5 rounded-full bg-accent" />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-3">
        <div className="flex size-9 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent-bright">
          {userName.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-fg">{userName}</p>
          <p className="text-xs text-dim">Rumo a 2027</p>
        </div>
        <LogoutForm action={logout}>
          <button
            type="submit"
            className="flex size-9 items-center justify-center rounded-xl text-dim hover:bg-surface-3 hover:text-fg"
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
