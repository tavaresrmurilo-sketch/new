import type { Metadata } from "next";
import Link from "next/link";
import { PanelTop, panelAction } from "@/components/shell/panel-top";
import { requireAdmin } from "@/lib/admin/auth";
import { AdminNav } from "../_components/admin-nav";

export const metadata: Metadata = { title: { template: "%s · Administração", default: "Administração" }, robots: { index: false, follow: false } };

/** Área administrativa: o papel é conferido no servidor (quem não é admin recebe 404). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="bg-bg min-h-dvh">
      <PanelTop
        id="admin"
        href="/admin"
        home="PROJECT 2027, visão geral da administração"
        label="Admin"
        width="max-w-[1240px]"
        note={admin.email}
        actions={
          <Link href="/hoje" className={panelAction}>
            Voltar ao app
          </Link>
        }
      >
        <AdminNav />
      </PanelTop>
      <main className="mx-auto w-full max-w-[1240px] px-4 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-6 sm:px-6">{children}</main>
    </div>
  );
}
