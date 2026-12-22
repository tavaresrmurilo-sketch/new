import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { codeProblem, confirmationKey, verifyCode } from "./login-code";
import { verifyPassword } from "./password";
import { clientIp, startAttempt } from "./rate-limit";
import type { Session } from "./session";

/** Entrar na conta há poucos minutos já prova quem está usando o aparelho. */
export const RECENT_LOGIN_MINUTES = 15;

export function signedInRecently(session: Pick<Session, "signedInAt">, now = Date.now()): boolean {
  return now - session.signedInAt.getTime() < RECENT_LOGIN_MINUTES * 60_000;
}

/** Conta sem senha e login antigo: a mudança pede o código enviado ao e-mail. */
export function needsEmailCode(session: Session): boolean {
  return !session.user.passwordSet && !signedInRecently(session);
}

export type IdentityProof = { ok: true } | { ok: false; error: string };

/**
 * Antes de criar ou trocar a senha e de excluir a conta: quem pede é a dona da conta, e não só alguém
 * com o aparelho desbloqueado ou com um cookie copiado? Conta com senha: a senha atual. Conta sem
 * senha: um login recente ou o código enviado ao e-mail da conta.
 */
export async function confirmIdentity(session: Session, proof: { password?: unknown; code?: unknown }, now = new Date()): Promise<IdentityProof> {
  const [account] = await db.select({ passwordHash: users.passwordHash, passwordSet: users.passwordSet }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!account) return { ok: false, error: "Entre de novo na sua conta." };
  if (account.passwordSet) {
    if (typeof proof.password !== "string" || !proof.password) return { ok: false, error: "Informe a sua senha atual." };
    const attempt = await startAttempt([{ key: `password:${session.user.id}`, limit: 5, minutes: 15 }]);
    if (!attempt) return { ok: false, error: "Muitas tentativas. Aguarde 15 minutos." };
    if (!(await verifyPassword(proof.password.slice(0, 128), account.passwordHash))) return { ok: false, error: "Senha atual incorreta." };
    await attempt.succeeded();
    return { ok: true };
  }
  if (signedInRecently(session, now.getTime())) return { ok: true };
  if (!emailAvailable()) return { ok: false, error: `Para confirmar que é você, saia, entre de novo e volte aqui em até ${RECENT_LOGIN_MINUTES} minutos.` };
  if (typeof proof.code !== "string" || !proof.code.trim()) return { ok: false, error: "Toque em “Enviar código” e digite o código que chegou no seu e-mail." };
  const checked = await verifyCode(confirmationKey(session.user.id), proof.code, await clientIp(), now);
  return checked.ok ? { ok: true } : { ok: false, error: codeProblem(checked) };
}
