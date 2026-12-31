import type { Metadata } from "next";
import QRCode from "qrcode";
import Link from "@/components/ui/link";
import { requireAdmin } from "@/lib/admin/auth";
import { startTotpSetup, TOTP_PENDING_MINUTES } from "@/lib/admin/mfa";
import { formatSecret, otpauthUri } from "@/lib/auth/totp";
import { APP_NAME, FORMER_NAME } from "@/lib/brand";
import { MfaSetupForm } from "../../_components/mfa-forms";
import { VerifyShell } from "../../_components/verify-shell";

export const metadata: Metadata = { title: "Aplicativo autenticador", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Configura ou renova a chave do aplicativo autenticador. A chave só aparece para quem se verificou
 * há poucos minutos, vence logo se não for confirmada e nunca mais é mostrada depois disso.
 */
export default async function AdminAuthenticatorPage() {
  const admin = await requireAdmin({ mfa: "verificada", recente: true, voltar: "/admin/seguranca/autenticador" });
  const renewing = admin.security.totp !== "nenhum";
  const secret = await startTotpSetup(admin.id);
  const svg = await QRCode.toString(otpauthUri(secret, admin.email), { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return (
    <VerifyShell title={renewing ? "Renovar o autenticador" : "Configurar o autenticador"}>
      <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted" role="note">
        <strong className="text-fg">Não fotografe nem compartilhe esta tela.</strong> Quem tiver o QR code ou a chave gera os seus códigos. Se não for confirmada, ela vence em {TOTP_PENDING_MINUTES} minutos.
      </p>
      <ol className="space-y-4 text-sm leading-relaxed text-muted">
        <li>
          <strong className="text-fg">1.</strong> {renewing ? `No aplicativo autenticador, apague a conta antiga do ${APP_NAME} (pode aparecer como ${FORMER_NAME}).` : "Abra o seu aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy, 1Password ou Senhas da Apple)."}
        </li>
        <li>
          <strong className="text-fg">2.</strong> Leia o QR code com o aplicativo.
          {/* SVG gerado no servidor a partir do endereço otpauth (sem dados de terceiros). */}
          {/* eslint-disable-next-line @next/next/no-img-element -- QR code em data URI, sem otimização de imagem */}
          <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} alt="QR code para o aplicativo autenticador" width={220} height={220} className="mx-auto mt-3 rounded-xl bg-white p-2" />
          <details className="mt-3 text-center">
            <summary className="cursor-pointer list-none text-sm font-bold text-go underline-offset-4 hover:underline marker:content-none">Não consigo ler: mostrar a chave</summary>
            <code className="mt-2 block select-all break-all font-mono text-[15px] text-fg" id="mfa-secret">
              {formatSecret(secret)}
            </code>
          </details>
        </li>
        <li>
          <strong className="text-fg">3.</strong> Digite o código de 6 dígitos que aparece no aplicativo.{renewing ? " A chave anterior deixa de valer." : ""}
        </li>
      </ol>
      <MfaSetupForm />
      <Link href="/admin/seguranca" className="block text-center text-sm font-bold text-go underline-offset-4 hover:underline">
        Voltar
      </Link>
    </VerifyShell>
  );
}
