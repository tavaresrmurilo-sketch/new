import "server-only";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { anonymize, countUse, oneAtATime, overLimit, startAttempt } from "@/lib/auth/rate-limit";
import { hashToken, safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { loginCodes } from "@/lib/db/schema";
import { CODE_MAX_ATTEMPTS, CODE_RESEND_GAP_MS, CODE_TTL_MS, generateCode, normalizeCode } from "./code-rules";

export { CODE_MAX_ATTEMPTS, CODE_RESEND_GAP_MS, CODE_TTL_MS, generateCode, normalizeCode } from "./code-rules";

/**
 * Código por e-mail: para entrar ou criar conta sem senha e para confirmar uma mudança delicada na
 * conta (ver identity.ts). O código de um uso não serve para o outro.
 *
 * - 6 dígitos sorteados com gerador criptográfico; vale 10 minutos e uma única vez.
 * - Cada código aceita no máximo 5 tentativas; a contagem sobe antes da comparação, numa única
 *   operação no banco, então tentativas em paralelo não passam do limite.
 * - Pedir um código novo invalida os anteriores do mesmo e-mail.
 * - Limites por e-mail (pedidos e erros por hora e por dia) e por rede, guardados como HMAC: o
 *   banco não guarda o e-mail nem o código em claro. Pedidos simultâneos entram numa fila por
 *   e-mail e por rede: uma rajada não passa dos limites.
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

/** Para quem (e para quê) é o código: o e-mail, para entrar, ou a conta, para confirmar uma mudança. */
export function emailKey(email: string): string {
  return anonymize(`email:${email.trim().toLowerCase()}`);
}
export function confirmationKey(userId: string): string {
  return anonymize(`confirmar:${userId}`);
}

function codeHash(subject: string, code: string): string {
  return hashToken(`login-code:${subject}:${code}`);
}

export type IssuedCode = { ok: true; code: string; id: string } | { ok: false; reason: "aguarde" | "limite_email" | "limite_rede"; waitSeconds?: number };

/**
 * Cria um código novo (os anteriores deixam de valer) e devolve o código em claro para o e-mail.
 * Os limites são iguais exista ou não a conta, e são conferidos junto com a criação.
 */
export async function issueCode(subject: string, ip: string, now = new Date()): Promise<IssuedCode> {
  const sends = `code-send:${subject}`;
  const network = `code-ip:${ip}`;
  return oneAtATime([sends, network], async (tx) => {
    const [last] = await tx.select({ createdAt: loginCodes.createdAt }).from(loginCodes).where(eq(loginCodes.emailHash, subject)).orderBy(desc(loginCodes.createdAt)).limit(1);
    const wait = last ? CODE_RESEND_GAP_MS - (now.getTime() - last.createdAt.getTime()) : 0;
    if (wait > 0) return { ok: false, reason: "aguarde", waitSeconds: Math.ceil(wait / 1000) };
    if (await overLimit(tx, [{ key: network, limit: CODE_LIMITS.sendsPerIpHour, minutes: 60 }], true)) return { ok: false, reason: "limite_rede" };
    const perAddress = [
      { key: sends, limit: CODE_LIMITS.sendsPerHour, minutes: 60 },
      { key: sends, limit: CODE_LIMITS.sendsPerDay, minutes: 24 * 60 },
    ];
    if (await overLimit(tx, perAddress, true)) return { ok: false, reason: "limite_email" };
    const code = generateCode();
    await tx.update(loginCodes).set({ usedAt: now }).where(and(eq(loginCodes.emailHash, subject), isNull(loginCodes.usedAt)));
    const [row] = await tx
      .insert(loginCodes)
      .values({ emailHash: subject, codeHash: codeHash(subject, code), expiresAt: new Date(now.getTime() + CODE_TTL_MS), createdAt: now })
      .returning({ id: loginCodes.id });
    await countUse(tx, [sends, network], true);
    return { ok: true, code, id: row!.id };
  });
}

/** Por que o código não foi enviado, na frase mostrada à pessoa. */
export function sendProblem(refused: Extract<IssuedCode, { ok: false }>): string {
  if (refused.reason === "aguarde") return `Aguarde ${refused.waitSeconds ?? 45} segundos para pedir outro código.`;
  if (refused.reason === "limite_rede") return "Muitos pedidos a partir desta rede. Tente novamente mais tarde.";
  return "Muitos códigos pedidos para este e-mail. Use o último que chegou ou tente de novo mais tarde.";
}

/** O e-mail não saiu: o código é descartado (nunca chegou a ninguém). */
export async function discardCode(id: string): Promise<void> {
  await db.delete(loginCodes).where(eq(loginCodes.id, id));
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "invalido"; remaining: number }
  | { ok: false; reason: "expirado" | "bloqueado" | "limite" };

/** Por que o código não foi aceito, na frase mostrada à pessoa. */
export function codeProblem(refused: Extract<VerifyResult, { ok: false }>): string {
  if (refused.reason === "invalido") return `Código incorreto. ${refused.remaining === 1 ? "Resta 1 tentativa" : `Restam ${refused.remaining} tentativas`} com este código.`;
  if (refused.reason === "bloqueado") return "Este código foi bloqueado depois de várias tentativas. Peça um novo.";
  if (refused.reason === "limite") return "Muitas tentativas erradas. Aguarde um pouco e peça um novo código.";
  return "Este código expirou ou já foi usado. Peça um novo.";
}

/** Confere o código. Erros contam para os limites; o código certo é consumido. */
export async function verifyCode(subject: string, rawCode: unknown, ip: string, now = new Date()): Promise<VerifyResult> {
  const attempt = await startAttempt([
    { key: `code-fail:${subject}`, limit: CODE_LIMITS.failuresPerHour, minutes: 60 },
    { key: `code-fail:${subject}`, limit: CODE_LIMITS.failuresPerDay, minutes: 24 * 60 },
    { key: `code-fail-ip:${ip}`, limit: CODE_LIMITS.failuresPerIp15Min, minutes: 15 },
  ]);
  if (!attempt) return { ok: false, reason: "limite" };
  /** Nenhum código foi comparado: não conta como erro. */
  const notCompared = async (reason: "expirado" | "bloqueado"): Promise<VerifyResult> => (await attempt.cancel(), { ok: false, reason });

  const code = normalizeCode(rawCode);
  const [row] = await db
    .select({ id: loginCodes.id, codeHash: loginCodes.codeHash, expiresAt: loginCodes.expiresAt, attempts: loginCodes.attempts })
    .from(loginCodes)
    .where(and(eq(loginCodes.emailHash, subject), isNull(loginCodes.usedAt)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (!row || row.expiresAt <= now) return notCompared("expirado");
  // Conta a tentativa antes de comparar (atômico): em paralelo, ninguém passa das 5.
  const [counted] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.usedAt), lt(loginCodes.attempts, CODE_MAX_ATTEMPTS)))
    .returning({ attempts: loginCodes.attempts });
  if (!counted) return notCompared("bloqueado");
  if (!code || !safeEqual(codeHash(subject, code), row.codeHash)) {
    const remaining = CODE_MAX_ATTEMPTS - counted.attempts;
    return remaining > 0 ? { ok: false, reason: "invalido", remaining } : { ok: false, reason: "bloqueado" };
  }
  const [used] = await db
    .update(loginCodes)
    .set({ usedAt: now })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (!used) return notCompared("expirado");
  await attempt.succeeded();
  return { ok: true };
}

/** Limpeza diária: códigos com mais de 1 dia. */
export async function purgeLoginCodes(now = new Date()): Promise<void> {
  await db.delete(loginCodes).where(lt(loginCodes.createdAt, new Date(now.getTime() - 86_400_000)));
}
