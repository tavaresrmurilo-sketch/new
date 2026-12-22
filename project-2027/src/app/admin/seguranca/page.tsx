import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { requireAdmin } from "@/lib/admin/auth";
import { adminMfaGate, mfaFactor, pendingSecret, recoveryCodesLeft } from "@/lib/admin/mfa";
import { formatSecret, otpauthUri } from "@/lib/auth/totp";
import { MfaSetupForm, RegenerateRecoveryCodesForm, ResetMfaForm } from "../_components/mfa-forms";

export const metadata: Metadata = { title: "Verificação em duas etapas", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" });

/** Configuração da verificação em duas etapas (obrigatória para usar o painel administrativo). */
export default async function AdminSecurityPage() {
  const admin = await requireAdmin({ mfa: "pendente" });
  const factor = await mfaFactor(admin.id);
  const gate = await adminMfaGate(admin.id, admin.sessionId);

  if (factor?.confirmedAt && gate !== "configurar") {
    if (gate !== "ok") redirect("/admin/verificar?next=/admin/seguranca");
    const left = await recoveryCodesLeft(admin.id);
    return (
      <Shell title="Verificação em duas etapas">
        <p className="rounded-2xl border border-accent-line bg-accent-soft px-4 py-3 text-sm text-fg" role="status">
          Ativa desde {dateFmt.format(factor.confirmedAt)}. Restam <strong>{left}</strong> códigos de recuperação.
        </p>
        <p className="text-sm leading-relaxed text-muted">O painel pede o código do aplicativo autenticador a cada 12 horas e em cada aparelho novo.</p>
        <RegenerateRecoveryCodesForm />
        <ResetMfaForm />
        <Link href="/admin" className="block text-center text-sm font-semibold text-accent-bright underline underline-offset-2">
          Voltar ao painel
        </Link>
      </Shell>
    );
  }

  const secret = (await pendingSecret(admin.id))!;
  const svg = await QRCode.toString(otpauthUri(secret, admin.email), { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return (
    <Shell title="Ative a verificação em duas etapas">
      <p className="text-base leading-relaxed text-muted">
        Para proteger os dados de todas as pessoas, o painel administrativo exige um código do seu celular além do login. É gratuito e leva um minuto.
      </p>
      <ol className="space-y-4 text-sm leading-relaxed text-muted">
        <li>
          <strong className="text-fg">1.</strong> Instale um aplicativo autenticador gratuito (Google Authenticator, Microsoft Authenticator, Authy, 1Password…).
        </li>
        <li>
          <strong className="text-fg">2.</strong> No aplicativo, leia o QR code abaixo ou digite a chave.
          {/* SVG gerado no servidor a partir do endereço otpauth (sem dados de terceiros). */}
          {/* eslint-disable-next-line @next/next/no-img-element -- QR code em data URI, sem otimização de imagem */}
          <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} alt="QR code para o aplicativo autenticador" width={220} height={220} className="mx-auto mt-3 rounded-xl bg-white p-2" />
          <span className="mt-3 block text-center">
            Chave: <code className="select-all break-all font-mono text-[15px] text-fg" id="mfa-secret">{formatSecret(secret)}</code>
          </span>
        </li>
        <li>
          <strong className="text-fg">3.</strong> Digite o código de 6 dígitos que aparece no aplicativo.
        </li>
      </ol>
      <MfaSetupForm />
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="app-backdrop flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center gap-3">
          <LogoMark id="logo-2fa" className="size-10" />
          <Wordmark className="text-[22px]" />
        </div>
        <h1 className="num text-[30px] font-bold uppercase leading-none tracking-tight">{title}</h1>
        {children}
      </div>
    </main>
  );
}
