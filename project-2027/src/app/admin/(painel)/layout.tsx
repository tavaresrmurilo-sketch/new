import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { requireAdmin } from "@/lib/admin/auth";
import { AdminNav } from "../_components/admin-nav";

export const metadata: Metadata = { title: { template: "%s · Administração", default: "Administração" }, robots: { index: false, follow: false } };

/** Área administrativa: o papel é conferido no servidor (quem não é admin recebe 404). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="app-backdrop min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-[#06090a]/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex max-w-[1240px] items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/admin" className="flex items-center gap-2.5">
            <LogoMark id="logo-admin" className="size-8" />
            <Wordmark className="text-[17px]" />
          </Link>
          <span className="rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-accent-bright">Admin</span>
          <span className="ml-auto hidden text-xs text-dim sm:inline">{admin.email}</span>
          <Link href="/hoje" className="rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:text-fg">
            Voltar ao app
          </Link>
        </div>
        <AdminNav />
      </header>
      <main className="mx-auto w-full max-w-[1240px] px-4 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-6 sm:px-6">{children}</main>
    </div>
  );
}
