import "server-only";
import { eq } from "drizzle-orm";
import { anonymize, isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { discardEmailToken, issueEmailToken, retireOtherTokens, type TokenPurpose } from "@/lib/auth/email-tokens";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { sendEmail, type EmailKind, type SendResult } from "@/lib/email/send";
import { existingAccountEmail, familyInviteEmail, guardianEmail, passwordChangedEmail, passwordResetEmail, testEmail, type RenderedEmail, verificationEmail } from "@/lib/email/templates";
import { appUrl } from "@/lib/env";

export type AccountSendResult = SendResult | { ok: false; reason: "rate_limited" };

/** Endereço público do app para os links dos e-mails. */
export function publicUrl(path: string): string {
  return `${appUrl() ?? "http://localhost:3000"}${path}`;
}

/** No máximo 3 e-mails por hora para o mesmo endereço (evita usar o app para lotar caixas alheias). */
async function allowSendTo(email: string): Promise<boolean> {
  const key = `email-to:${anonymize(`email:${email.toLowerCase()}`)}`;
  if (await isRateLimited(key, 3, 60, { success: true })) return false;
  await recordAttempt(key, true);
  return true;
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

/** Cadastro com e-mail já existente: avisa o dono do e-mail (sem revelar nada na tela do cadastro). */
export async function sendExistingAccountNotice(email: string): Promise<AccountSendResult> {
  if (!(await allowSendTo(email))) return { ok: false, reason: "rate_limited" };
  const mail = existingAccountEmail(publicUrl("/entrar"), publicUrl("/recuperar-senha"));
  return sendEmail({ kind: "conta_existente", to: email, ...mail });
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

export async function sendPasswordChangedNotice(user: { email: string; name: string }, timezone = "America/Sao_Paulo"): Promise<SendResult> {
  const when = new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, dateStyle: "short", timeStyle: "short" }).format(new Date());
  const mail = passwordChangedEmail(user.name, when, publicUrl("/recuperar-senha"));
  return sendEmail({ kind: "senha_alterada", to: user.email, ...mail });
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
