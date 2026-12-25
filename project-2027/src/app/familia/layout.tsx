import type { Metadata } from "next";
import Link from "next/link";
import { logoutAction } from "@/app/(auth)/actions";
import { PanelTop, panelAction } from "@/components/shell/panel-top";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: { template: "%s · Painel da família", default: "Painel da família" }, robots: { index: false, follow: false } };

/** Painel da família: área do responsável (conta própria ou conta comum de um adulto). */
export default async function FamilyLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="bg-bg min-h-dvh">
      <PanelTop
        id="familia"
        href="/familia"
        home="PROJECT 2027, painel da família"
        label="Família"
        width="max-w-[880px]"
        note={user.name}
        actions={
          <>
            {user.kind === "pessoa" && (
              <Link href="/hoje" className={panelAction}>
                Voltar ao app
              </Link>
            )}
            <form action={logoutAction}>
              <button type="submit" className={panelAction}>
                Sair
              </button>
            </form>
          </>
        }
      />
      <main className="mx-auto w-full max-w-[880px] px-4 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-6 sm:px-6">{children}</main>
    </div>
  );
}
