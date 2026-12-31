import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { anonymize, takeSlot } from "@/lib/auth/rate-limit";
import { discardEmailToken, issueEmailToken, retireOtherTokens, type TokenPurpose } from "@/lib/auth/email-tokens";
import { APP_NAME } from "@/lib/brand";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { sendEmail, type EmailKind, type SendResult } from "@/lib/email/send";
import { accessNoticeEmail, familyInviteEmail, guardianEmail, passwordChangedEmail, passwordResetEmail, testEmail, type RenderedEmail, verificationEmail } from "@/lib/email/templates";
import { appUrl } from "@/lib/env";
import { describeDevice } from "@/lib/support-options";
import { maskEmail } from "./pending-email";

export type AccountSendResult = SendResult | { ok: false; reason: "rate_limited" };

/** Endereço público do app para os links dos e-mails. */
export function publicUrl(path: string): string {
  return `${appUrl() ?? "http://localhost:3000"}${path}`;
}

/** No máximo 3 e-mails por hora para o mesmo endereço (evita usar o app para lotar caixas alheias). */
function allowSendTo(email: string): Promise<boolean> {
  return takeSlot(`email-to:${anonymize(`email:${email.toLowerCase()}`)}`, 3, 60);
}

/**
 * Envia um e-mail com link de uso único. Se o envio falhar, o link novo é apagado e os anteriores
 * continuam valendo; se der certo, os anteriores do mesmo tipo deixam de valer (`retireOthers`).
 * Na confirmação do e-mail eles seguem válidos até vencer: todos confirmam o mesmo endereço, e quem
 * abre o primeiro e-mail recebido não esbarra num link "já usado".
 */
async function sendWithLink(opts: {
  userId: string;
  purpose: TokenPurpose;
  kind: EmailKind;
  to: string;
  retireOthers: boolean;
  build: (token: string) => RenderedEmail;
}): Promise<SendResult> {
  const issued = await issueEmailToken(opts.userId, opts.purpose, opts.to);
  const result = await sendEmail({ kind: opts.kind, to: opts.to, ...opts.build(issued.token) });
  if (!result.ok) await discardEmailToken(issued.id);
  else if (opts.retireOthers) await retireOtherTokens(opts.userId, opts.purpose, issued.id);
  return result;
}

export async function sendVerification(user: { id: string; email: string; name: string }): Promise<AccountSendResult> {
  if (!(await allowSendTo(user.email))) return { ok: false, reason: "rate_limited" };
  return sendWithLink({
    userId: user.id,
    purpose: "verificar",
    kind: "verificacao",
    to: user.email,
    retireOthers: false,
    build: (token) => verificationEmail(user.name, publicUrl(`/verificar-email?token=${token}`)),
  });
}

/** Pedido de nova senha. A resposta na tela é sempre a mesma, exista ou não a conta. */
export async function requestPasswordReset(email: string): Promise<AccountSendResult | null> {
  const normalized = email.trim().toLowerCase();
  const [user] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.email, normalized)).limit(1);
  if (!user) return null;
  if (!(await allowSendTo(user.email))) return { ok: false, reason: "rate_limited" };
  return sendWithLink({
    userId: user.id,
    purpose: "senha",
    kind: "nova_senha",
    to: user.email,
    retireOthers: true,
    build: (token) => passwordResetEmail(user.name, publicUrl(`/redefinir-senha?token=${token}`)),
  });
}

/** "22/12/2026, 14:05", no horário de Brasília, para os avisos por e-mail. */
export function noticeTime(at = new Date()): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(at);
}

/** Aparelho e navegador de quem fez o pedido, como a pessoa reconhece: "iPhone (iOS 26.1) · Safari". */
export async function requestDevice(): Promise<string> {
  return describeDevice((await headers()).get("user-agent")) ?? "navegador desconhecido";
}

export async function sendPasswordChangedNotice(user: { email: string; name: string }): Promise<SendResult> {
  return sendEmail({ kind: "senha_alterada", to: user.email, ...passwordChangedEmail(user.name, noticeTime(), publicUrl("/recuperar-senha")) });
}

/** Um Google de outro endereço passou a abrir a conta: a dona da conta precisa saber. */
export async function sendGoogleLinkedNotice(user: { email: string }, googleEmail: string, device: string): Promise<SendResult> {
  const mail = accessNoticeEmail({
    subject: "Uma conta Google foi vinculada à sua conta",
    did: `A conta Google ${maskEmail(googleEmail)} passou a entrar na sua conta do ${APP_NAME}`,
    when: noticeTime(),
    device,
    button: { label: "Não fui eu: criar nova senha", url: publicUrl("/recuperar-senha") },
    ifNot: "Se não foi você, crie uma nova senha pelo botão: isso desvincula esse Google e desconecta todos os aparelhos.",
  });
  return sendEmail({ kind: "seguranca", to: user.email, ...mail });
}

export async function sendGuardianRequest(user: { id: string; name: string }, guardian: string): Promise<AccountSendResult> {
  if (!(await allowSendTo(guardian))) return { ok: false, reason: "rate_limited" };
  return sendWithLink({
    userId: user.id,
    purpose: "responsavel",
    kind: "responsavel",
    to: guardian,
    retireOthers: true,
    build: (token) => guardianEmail(user.name, publicUrl(`/responsavel?token=${token}`)),
  });
}

/** Convite para o painel da família, para o e-mail de responsável que o adolescente informou. */
export async function sendFamilyInvite(teen: { id: string; name: string }, guardian: string): Promise<AccountSendResult> {
  if (!(await allowSendTo(guardian))) return { ok: false, reason: "rate_limited" };
  return sendWithLink({
    userId: teen.id,
    purpose: "familia",
    kind: "familia",
    to: guardian,
    retireOthers: true,
    build: (token) => familyInviteEmail(teen.name, publicUrl(`/responsavel/vincular?token=${token}`)),
  });
}

/** Convite de um responsável já vinculado para o segundo responsável do mesmo adolescente. */
export async function sendCoGuardianInvite(teen: { id: string; name: string }, inviterName: string, to: string): Promise<AccountSendResult> {
  if (!(await allowSendTo(to))) return { ok: false, reason: "rate_limited" };
  return sendWithLink({
    userId: teen.id,
    purpose: "familia_co",
    kind: "familia",
    to,
    retireOthers: true,
    build: (token) => familyInviteEmail(teen.name, publicUrl(`/responsavel/vincular?token=${token}`), inviterName),
  });
}

/** E-mail de teste do painel administrativo, sempre para o próprio administrador. */
export async function sendTestEmail(admin: { email: string; name: string }): Promise<AccountSendResult> {
  if (!(await allowSendTo(admin.email))) return { ok: false, reason: "rate_limited" };
  return sendEmail({ kind: "teste", to: admin.email, ...testEmail(admin.name, publicUrl("/admin/sistema#emails")) });
}

/** Frase para a pessoa quando o e-mail não saiu. */
export function sendFailureMessage(result: Extract<AccountSendResult, { ok: false }>): string {
  switch (result.reason) {
    case "rate_limited":
      return "Já enviamos vários e-mails para este endereço na última hora. Use o link do e-mail mais recente ou aguarde uma hora.";
    case "daily_limit":
      return "O limite diário de e-mails do app foi atingido. Tente de novo amanhã.";
    case "not_configured":
      return "O envio de e-mails não está disponível no momento.";
    default:
      return "Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.";
  }
}
