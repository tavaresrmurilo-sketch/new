import "server-only";
import { eq } from "drizzle-orm";
import { anonymize, isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { issueEmailToken } from "@/lib/auth/email-tokens";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { sendEmail, type SendResult } from "@/lib/email/send";
import { existingAccountEmail, guardianEmail, passwordChangedEmail, passwordResetEmail, verificationEmail } from "@/lib/email/templates";
import { appUrl } from "@/lib/env";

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

export async function sendVerification(user: { id: string; email: string; name: string }): Promise<SendResult | { ok: false; reason: "rate_limited" }> {
  if (!(await allowSendTo(user.email))) return { ok: false, reason: "rate_limited" };
  const token = await issueEmailToken(user.id, "verificar", user.email);
  const mail = verificationEmail(user.name, publicUrl(`/verificar-email?token=${token}`));
  return sendEmail({ kind: "verificacao", to: user.email, ...mail });
}

/** Cadastro com e-mail já existente: avisa o dono do e-mail (sem revelar nada na tela do cadastro). */
export async function sendExistingAccountNotice(email: string): Promise<void> {
  if (!(await allowSendTo(email))) return;
  const mail = existingAccountEmail(publicUrl("/entrar"), publicUrl("/recuperar-senha"));
  await sendEmail({ kind: "conta_existente", to: email, ...mail });
}

/** Pedido de nova senha. A resposta na tela é sempre a mesma, exista ou não a conta. */
export async function requestPasswordReset(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const [user] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.email, normalized)).limit(1);
  if (!user) return;
  if (!(await allowSendTo(user.email))) return;
  const token = await issueEmailToken(user.id, "senha", user.email);
  const mail = passwordResetEmail(user.name, publicUrl(`/redefinir-senha?token=${token}`));
  await sendEmail({ kind: "nova_senha", to: user.email, ...mail });
}

export async function sendPasswordChangedNotice(user: { email: string; name: string }, timezone = "America/Sao_Paulo"): Promise<void> {
  const when = new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, dateStyle: "short", timeStyle: "short" }).format(new Date());
  const mail = passwordChangedEmail(user.name, when, publicUrl("/recuperar-senha"));
  await sendEmail({ kind: "senha_alterada", to: user.email, ...mail });
}

export async function sendGuardianRequest(user: { id: string; name: string }, guardian: string): Promise<SendResult | { ok: false; reason: "rate_limited" }> {
  if (!(await allowSendTo(guardian))) return { ok: false, reason: "rate_limited" };
  const token = await issueEmailToken(user.id, "responsavel", guardian);
  const mail = guardianEmail(user.name, publicUrl(`/responsavel?token=${token}`));
  return sendEmail({ kind: "responsavel", to: guardian, ...mail });
}
