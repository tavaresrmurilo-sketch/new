"use client";

import { LogOut } from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";
import Link from "@/components/ui/link";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { LogoutForm } from "./logout-form";
import { BrandLockup } from "./logo";
import { isActive, NAV_ITEMS, unreadLabel } from "./nav-items";
import { useDestination } from "./navigation";
import { usePreloadOnTouch } from "./smart-preload";
import { Unread } from "./unread";

const initial = "num flex size-10 shrink-0 items-center justify-center rounded-full border-[1.5px] border-leaf bg-tile-green text-xl font-bold text-fg";

function Person({ name }: { name: Promise<string> }) {
  const userName = use(name);
  return (
    <>
      <div className={initial}>{userName.slice(0, 1).toUpperCase()}</div>
      <div className="min-w-0 flex-1">
        <p className="num line-clamp-2 break-words text-base font-bold leading-tight text-fg">{userName}</p>
        <p className="text-xs text-dim">No seu ritmo</p>
      </div>
    </>
  );
}

/** Barra lateral do computador. O nome e o número de não lidas vêm do banco e chegam depois, sem segurar a tela. */
export function Sidebar({ name, logout, unread }: { name: Promise<string>; logout: () => Promise<void>; unread: Promise<number> }) {
  const pathname = usePathname();
  const shown = useDestination() ?? pathname;
  const preload = usePreloadOnTouch();
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-line bg-bg px-4 py-6 lg:flex">
      <Link href="/hoje" className="mb-7 rounded-xl px-1" aria-label={`${APP_NAME}, ir para Hoje`}>
        <BrandLockup className="[--u:0.45px]" />
      </Link>
      <nav className="flex-1" aria-label="Principal">
        <ul className="space-y-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(shown, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  onPointerDown={() => preload(href)}
                  aria-current={isActive(pathname, href) ? "page" : undefined}
                  className={cn(
                    "num flex h-11 items-center gap-3 rounded-xl px-3 text-[18px] transition-colors",
                    active ? "bg-accent-soft font-bold text-accent-bright" : "text-fg hover:bg-surface-2",
                  )}
                >
                  <Icon className={cn("size-6", !active && "text-nav")} />
                  {label}
                  {href === "/notificacoes" && (
                    <Unread unread={unread}>
                      {(n) => (
                        <span className="ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-go-solid px-1.5 text-sm font-bold text-white">
                          {unreadLabel(n)}
                          <span className="sr-only"> não lidas</span>
                        </span>
                      )}
                    </Unread>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mt-6 flex items-center gap-2 rounded-card border border-card-line bg-surface px-2.5 py-3">
        <Suspense
          fallback={
            <>
              <div className={initial} />
              <div className="flex-1">
                <div className="skeleton h-4 w-24" />
              </div>
            </>
          }
        >
          <Person name={name} />
        </Suspense>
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
