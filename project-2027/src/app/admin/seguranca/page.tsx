import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin/auth";
import { MFA_SESSION_HOURS, recoveryCodesLeft } from "@/lib/admin/mfa";
import { RegenerateRecoveryCodesForm } from "../_components/mfa-forms";
import { AddPasskey } from "../_components/passkey-client";
import { VerifyShell } from "../_components/verify-shell";

export const metadata: Metadata = { title: "Verificação em duas etapas", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" });
const boxClass = "space-y-3 rounded-2xl border border-line bg-surface px-4 py-4";

/** Formas de verificação do painel: primeira configuração, autenticador e códigos de recuperação. */
export default async function AdminSecurityPage() {
  // Só depois de se verificar: o login no app não basta para cadastrar uma forma de verificação.
  const probe = await requireAdmin({ mfa: "verificada", voltar: "/admin/seguranca" });

  if (probe.security.gate === "configurar") {
    // Cadastrar a primeira forma pede uma verificação feita agora há pouco.
    const admin = await requireAdmin({ mfa: "verificada", recente: true, voltar: "/admin/seguranca" });
    return (
      <VerifyShell title="Proteja o painel">
        {admin.security.totp === "invalidado" && (
          <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">
            A chave anterior do aplicativo autenticador foi invalidada por segurança. Cadastre uma forma nova para continuar.
          </p>
        )}
        <p className="text-base leading-relaxed text-muted">
          Cadastre este aparelho para abrir o painel com o Face ID, a digital, o Windows Hello ou o bloqueio de tela. Não precisa instalar nada, e a sua biometria nunca sai do aparelho.
        </p>
        <AddPasskey first />
        <Link href="/admin/seguranca/autenticador" className="block text-center text-sm font-semibold text-accent-bright underline underline-offset-2">
          Prefiro usar um aplicativo autenticador
        </Link>
      </VerifyShell>
    );
  }

  const { totp, totpSince, passkeys } = probe.security;
  const left = await recoveryCodesLeft(probe.id);
  return (
    <VerifyShell title="Verificação em duas etapas">
      <p className="text-sm leading-relaxed text-muted">O painel pede a verificação a cada {MFA_SESSION_HOURS} horas e em cada aparelho novo. Tenha pelo menos duas formas ativas.</p>
      <section className={boxClass} aria-labelledby="sec-passkeys">
        <h2 id="sec-passkeys" className="text-sm font-semibold text-fg">
          Aparelhos com passkey
        </h2>
        <p className="text-sm text-muted">
          {passkeys === 0 ? "Nenhum aparelho autorizado ainda. É a forma mais prática: Face ID, digital ou bloqueio de tela." : passkeys === 1 ? "1 aparelho autorizado." : `${passkeys} aparelhos autorizados.`}
        </p>
        <Link href="/admin/dispositivos" className={buttonClasses(passkeys === 0 ? "primary" : "secondary", "md")}>
          {passkeys === 0 ? "Cadastrar este aparelho" : "Ver e revogar aparelhos"}
        </Link>
      </section>
      <section className={boxClass} aria-labelledby="sec-totp">
        <h2 id="sec-totp" className="text-sm font-semibold text-fg">
          Aplicativo autenticador
        </h2>
        <p className="text-sm text-muted" role="status">
          {totp === "ativo" && totpSince ? `Ativo desde ${dateFmt.format(totpSince)}.` : totp === "invalidado" ? "A chave anterior foi invalidada por segurança e não é mais aceita." : "Não configurado. Serve de alternativa quando você não estiver com o aparelho."}
        </p>
        <Link href="/admin/seguranca/autenticador" className={buttonClasses("secondary", "md")}>
          {totp === "nenhum" ? "Configurar autenticador" : "Renovar a chave"}
        </Link>
      </section>
      <section className={boxClass} aria-labelledby="sec-codes">
        <h2 id="sec-codes" className="text-sm font-semibold text-fg">
          Códigos de recuperação
        </h2>
        <p className="text-sm text-muted">{left === 1 ? "Resta 1 código de recuperação." : `Restam ${left} códigos de recuperação.`}</p>
        <RegenerateRecoveryCodesForm />
      </section>
      <section className={boxClass} aria-labelledby="sec-copies">
        <h2 id="sec-copies" className="text-sm font-semibold text-fg">
          Cópias de segurança
        </h2>
        <p className="text-sm text-muted">As chaves do servidor e o banco, cifrados, para guardar com você.</p>
        <Link href="/admin/copias" className={buttonClasses("secondary", "md")}>
          Abrir cópias
        </Link>
      </section>
      <Link href="/admin" className="block text-center text-sm font-semibold text-accent-bright underline underline-offset-2">
        Voltar ao painel
      </Link>
    </VerifyShell>
  );
}
