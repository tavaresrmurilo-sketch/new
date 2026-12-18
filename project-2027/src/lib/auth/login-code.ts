import "server-only";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { anonymize, isRateLimited, recordAttempt } from "@/lib/auth/rate-limit";
import { hashToken, safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { loginCodes } from "@/lib/db/schema";
import { CODE_MAX_ATTEMPTS, CODE_RESEND_GAP_MS, CODE_TTL_MS, generateCode, normalizeCode } from "./code-rules";

export { CODE_MAX_ATTEMPTS, CODE_RESEND_GAP_MS, CODE_TTL_MS, generateCode, normalizeCode } from "./code-rules";

/**
 * Código de acesso por e-mail (entrar ou criar conta sem senha).
 *
 * - 6 dígitos sorteados com gerador criptográfico; vale 10 minutos e uma única vez.
 * - Cada código aceita no máximo 5 tentativas; a contagem sobe antes da comparação, numa única
 *   operação no banco, então tentativas em paralelo não passam do limite.
 * - Pedir um código novo invalida os anteriores do mesmo e-mail.
 * - Limites por e-mail (pedidos e erros por hora e por dia) e por rede, guardados como HMAC: o
 *   banco não guarda o e-mail nem o código em claro.
 */


export const CODE_LIMITS = {
  /** Códigos pedidos por e-mail. */
  sendsPerHour: 6,
  sendsPerDay: 15,
  /** Erros de código por e-mail, somando todos os códigos. */
  failuresPerHour: 10,
  failuresPerDay: 25,
  /** Pedidos e erros por rede (IP anonimizado). */
  sendsPerIpHour: 20,
  failuresPerIp15Min: 30,
} as const;

export function emailKey(email: string): string {
  return anonymize(`email:${email.trim().toLowerCase()}`);
}

function codeHash(emailHash: string, code: string): string {
  return hashToken(`login-code:${emailHash}:${code}`);
}

export type SendCheck = { ok: true } | { ok: false; reason: "aguarde" | "limite_email" | "limite_rede"; waitSeconds?: number };

/** Pode pedir um código agora? (limites por e-mail e por rede, iguais exista ou não a conta). */
export async function canSendCode(email: string, ip: string, now = new Date()): Promise<SendCheck> {
  const key = emailKey(email);
  const [last] = await db.select({ createdAt: loginCodes.createdAt }).from(loginCodes).where(eq(loginCodes.emailHash, key)).orderBy(desc(loginCodes.createdAt)).limit(1);
  if (last && now.getTime() - last.createdAt.getTime() < CODE_RESEND_GAP_MS) {
    return { ok: false, reason: "aguarde", waitSeconds: Math.ceil((CODE_RESEND_GAP_MS - (now.getTime() - last.createdAt.getTime())) / 1000) };
  }
  if ((await isRateLimited(`code-ip:${ip}`, CODE_LIMITS.sendsPerIpHour, 60, { success: true }))) return { ok: false, reason: "limite_rede" };
  if (
    (await isRateLimited(`code-send:${key}`, CODE_LIMITS.sendsPerHour, 60, { success: true })) ||
    (await isRateLimited(`code-send:${key}`, CODE_LIMITS.sendsPerDay, 24 * 60, { success: true }))
  ) {
    return { ok: false, reason: "limite_email" };
  }
  return { ok: true };
}

/** Cria um código novo (os anteriores deixam de valer) e devolve o código em claro para o e-mail. */
export async function issueLoginCode(email: string, ip: string, now = new Date()): Promise<{ code: string; id: string }> {
  const key = emailKey(email);
  const code = generateCode();
  await db.update(loginCodes).set({ usedAt: now }).where(and(eq(loginCodes.emailHash, key), isNull(loginCodes.usedAt)));
  const [row] = await db
    .insert(loginCodes)
    .values({ emailHash: key, codeHash: codeHash(key, code), expiresAt: new Date(now.getTime() + CODE_TTL_MS), createdAt: now })
    .returning({ id: loginCodes.id });
  await recordAttempt(`code-send:${key}`, true);
  await recordAttempt(`code-ip:${ip}`, true);
  return { code, id: row!.id };
}

/** O e-mail não saiu: o código é descartado (nunca chegou a ninguém). */
export async function discardLoginCode(id: string): Promise<void> {
  await db.delete(loginCodes).where(eq(loginCodes.id, id));
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "invalido"; remaining: number }
  | { ok: false; reason: "expirado" | "bloqueado" | "limite" };

/** Confere o código do e-mail. Erros contam para os limites; o código certo é consumido. */
export async function verifyLoginCode(email: string, rawCode: unknown, ip: string, now = new Date()): Promise<VerifyResult> {
  const key = emailKey(email);
  if (
    (await isRateLimited(`code-fail:${key}`, CODE_LIMITS.failuresPerHour, 60)) ||
    (await isRateLimited(`code-fail:${key}`, CODE_LIMITS.failuresPerDay, 24 * 60)) ||
    (await isRateLimited(`code-fail-ip:${ip}`, CODE_LIMITS.failuresPerIp15Min, 15))
  ) {
    return { ok: false, reason: "limite" };
  }
  const code = normalizeCode(rawCode);
  const [row] = await db
    .select({ id: loginCodes.id, codeHash: loginCodes.codeHash, expiresAt: loginCodes.expiresAt, attempts: loginCodes.attempts })
    .from(loginCodes)
    .where(and(eq(loginCodes.emailHash, key), isNull(loginCodes.usedAt)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (!row || row.expiresAt <= now) return { ok: false, reason: "expirado" };
  // Conta a tentativa antes de comparar (atômico): em paralelo, ninguém passa das 5.
  const [counted] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.usedAt), lt(loginCodes.attempts, CODE_MAX_ATTEMPTS)))
    .returning({ attempts: loginCodes.attempts });
  if (!counted) return { ok: false, reason: "bloqueado" };
  if (!code || !safeEqual(codeHash(key, code), row.codeHash)) {
    await recordAttempt(`code-fail:${key}`, false);
    await recordAttempt(`code-fail-ip:${ip}`, false);
    const remaining = CODE_MAX_ATTEMPTS - counted.attempts;
    return remaining > 0 ? { ok: false, reason: "invalido", remaining } : { ok: false, reason: "bloqueado" };
  }
  const [used] = await db
    .update(loginCodes)
    .set({ usedAt: now })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  return used ? { ok: true } : { ok: false, reason: "expirado" };
}

/** Limpeza diária: códigos com mais de 1 dia. */
export async function purgeLoginCodes(now = new Date()): Promise<void> {
  await db.delete(loginCodes).where(lt(loginCodes.createdAt, new Date(now.getTime() - 86_400_000)));
}
