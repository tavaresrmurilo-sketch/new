import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { MFA_RECENT_MINUTES, MFA_SESSION_HOURS, recoveryCodesLeft, serverTokenConfigured } from "@/lib/admin/mfa";
import { safeAdminPath } from "@/lib/admin/paths";
import { MfaVerifyForm, ServerTokenForm } from "../_components/mfa-forms";
import { VerifyIdentity } from "../_components/passkey-client";
import { VerifyShell } from "../_components/verify-shell";

export const metadata: Metadata = { title: "Verificação em duas etapas", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const summaryClass = "cursor-pointer list-none text-sm font-semibold text-accent-bright underline underline-offset-2 marker:content-none";

/** Prova de identidade antes de abrir o painel (ou antes de mudar aparelhos, chaves e códigos). */
export default async function AdminVerifyPage({ searchParams }: PageProps<"/admin/verificar">) {
  const admin = await requireAdmin({ mfa: "pendente" });
  const sp = await searchParams;
  const next = safeAdminPath(typeof sp.next === "string" ? sp.next : "/admin");
  const confirming = sp.confirmar === "1";
  const { verified, recent, passkeys, totp } = admin.security;
  if (verified && !(confirming && !recent)) redirect(next);

  const codes = await recoveryCodesLeft(admin.id);
  const hasPasskey = passkeys > 0;
  const hasCode = totp === "ativo" || codes > 0;
  const intro = verified
    ? `Para mudar aparelhos, chaves ou códigos, confirme de novo que é você. A confirmação vale por ${MFA_RECENT_MINUTES} minutos.`
    : hasPasskey
      ? "Para abrir o painel administrativo, confirme que é você com o Face ID, a digital ou o bloqueio de tela do seu aparelho."
      : totp === "ativo"
        ? "Para abrir o painel administrativo, digite o código que aparece agora no seu aplicativo autenticador."
        : codes > 0
          ? "Para abrir o painel administrativo, digite um dos seus códigos de recuperação ou o código de ativação que você recebeu."
          : "Primeira configuração: para ninguém cadastrar um aparelho só com acesso ao seu e-mail, confirme que você controla o servidor. Depois, é só usar o Face ID, a digital ou o bloqueio de tela.";
  return (
    <VerifyShell title="Verificação em duas etapas">
      <p className="text-base leading-relaxed text-muted">{intro}</p>
      {hasPasskey && <VerifyIdentity next={next} />}
      {totp === "invalidado" && (
        <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
          A chave anterior do aplicativo autenticador foi invalidada por segurança e não é mais aceita.{codes > 0 ? " Use um código de recuperação." : ""}
        </p>
      )}

      {hasPasskey && hasCode ? (
        <details>
          <summary className={summaryClass}>Usar outra forma de verificação</summary>
          <div className="mt-4">
            <MfaVerifyForm next={next} primary={false} app={totp === "ativo"} />
          </div>
        </details>
      ) : (
        hasCode && <MfaVerifyForm next={next} primary app={totp === "ativo"} />
      )}

      {hasPasskey || hasCode ? (
        <details>
          <summary className={summaryClass}>Perdi os aparelhos e os códigos</summary>
          <div className="mt-4">
            <ServerToken next={next} primary={false} />
          </div>
        </details>
      ) : (
        <ServerToken next={next} primary />
      )}

      <p className="text-[13px] leading-relaxed text-dim">A verificação vale por {MFA_SESSION_HOURS} horas neste aparelho. Depois de várias tentativas erradas, ela fica bloqueada por 15 minutos.</p>
      <Link href="/hoje" className="block text-center text-sm font-semibold text-accent-bright underline underline-offset-2">
        Voltar ao app
      </Link>
    </VerifyShell>
  );
}

function ServerToken({ next, primary }: { next: string; primary: boolean }) {
  if (serverTokenConfigured()) return <ServerTokenForm next={next} primary={primary} />;
  return (
    <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted">
      Na Vercel, abra Settings › Environment Variables, crie <code className="text-fg">ADMIN_SETUP_TOKEN</code> com 24 caracteres ou mais, publique de novo e volte a esta tela. Só quem controla o servidor consegue fazer isso.
    </p>
  );
}
