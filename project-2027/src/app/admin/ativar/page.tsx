import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandRow } from "@/components/shell/brand-row";
import { adminCount } from "@/lib/admin/auth";
import { serverTokenConfigured } from "@/lib/admin/mfa";
import { getSession } from "@/lib/auth/session";
import { ClaimAdminForm } from "../_components/forms";

export const metadata: Metadata = { title: "Ativar administração", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Ativação do primeiro administrador (só enquanto não existe nenhum). */
export default async function ClaimAdminPage() {
  const session = await getSession();
  if (!session) redirect("/entrar?next=/admin/ativar");
  const exists = (await adminCount()) > 0;
  const configured = serverTokenConfigured();
  return (
    <div className="bg-bg flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-md">
        <BrandRow id="ativar" className="mb-8" />
        <h1 className="title text-[31px] leading-[1.08]">Ativar administração</h1>
        {exists ? (
          <p className="mt-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
            A administração já foi ativada. Peça a um administrador para conceder o acesso à sua conta.
          </p>
        ) : !configured ? (
          <p className="mt-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
            A ativação não está configurada no servidor (variável ADMIN_SETUP_TOKEN).
          </p>
        ) : (
          <>
            <p className="mt-3 text-base leading-relaxed text-muted">
              Esta conta (<strong className="text-fg">{session.user.email}</strong>) vai se tornar a primeira administradora. Informe o token de ativação guardado nas variáveis do servidor.
            </p>
            <div className="mt-6">
              <ClaimAdminForm />
            </div>
          </>
        )}
        <p className="mt-8 text-center text-sm">
          <Link href="/hoje" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Voltar ao app
          </Link>
        </p>
      </div>
    </div>
  );
}
