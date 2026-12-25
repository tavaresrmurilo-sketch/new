import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminCount } from "@/lib/admin/auth";
import { serverTokenConfigured } from "@/lib/admin/mfa";
import { getSession } from "@/lib/auth/session";
import { ClaimAdminForm } from "../_components/forms";
import { VerifyShell } from "../_components/verify-shell";

export const metadata: Metadata = { title: "Ativar administração", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Ativação do primeiro administrador (só enquanto não existe nenhum). */
export default async function ClaimAdminPage() {
  const session = await getSession();
  if (!session) redirect("/entrar?next=/admin/ativar");
  const exists = (await adminCount()) > 0;
  const configured = serverTokenConfigured();
  return (
    <VerifyShell title="Ativar administração">
      {exists ? (
        <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
          A administração já foi ativada. Peça a um administrador para conceder o acesso à sua conta.
        </p>
      ) : !configured ? (
        <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
          A ativação não está configurada no servidor (variável ADMIN_SETUP_TOKEN).
        </p>
      ) : (
        <>
          <p className="text-base leading-relaxed text-muted">
            Esta conta (<strong className="text-fg">{session.user.email}</strong>) vai se tornar a primeira administradora. Informe o token de ativação guardado nas variáveis do servidor.
          </p>
          <ClaimAdminForm />
        </>
      )}
      <p className="pt-3 text-center text-sm">
        <Link href="/hoje" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
          Voltar ao app
        </Link>
      </p>
    </VerifyShell>
  );
}
