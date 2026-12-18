import type { Metadata } from "next";
import Link from "next/link";
import { logoutAction } from "@/app/(auth)/actions";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: { template: "%s · Painel da família", default: "Painel da família" }, robots: { index: false, follow: false } };

/** Painel da família: área do responsável (conta própria ou conta comum de um adulto). */
export default async function FamilyLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="app-backdrop min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex max-w-[880px] items-center gap-2 px-4 py-3 sm:gap-3 sm:px-6">
          <Link href="/familia" className="flex items-center gap-2.5" aria-label="Painel da família">
            <LogoMark id="logo-familia" className="size-8" />
            <Wordmark className="hidden text-[17px] sm:inline" />
          </Link>
          <span className="rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-accent-bright">Família</span>
          <span className="ml-auto hidden max-w-[180px] truncate text-xs text-dim sm:inline">{user.name}</span>
          {user.kind === "pessoa" && (
            <Link href="/hoje" className="ml-auto rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:text-fg sm:ml-0">
              Voltar ao app
            </Link>
          )}
          <form action={logoutAction} className={user.kind === "pessoa" ? undefined : "ml-auto sm:ml-0"}>
            <button type="submit" className="rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:text-fg">
              Sair
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[880px] px-4 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-6 sm:px-6">{children}</main>
    </div>
  );
}
