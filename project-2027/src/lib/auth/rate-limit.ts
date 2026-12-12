import "server-only";
import { createHmac } from "node:crypto";
import { and, count, eq, gte, lt } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { authAttempts } from "@/lib/db/schema";
import { appSecret } from "@/lib/env";

/**
 * Limite de tentativas guardado no banco (funciona em ambiente serverless). Conta as falhas
 * por padrão; com `{ success: true }`, conta os sucessos (ex.: contas criadas por IP).
 */
export async function isRateLimited(key: string, limit: number, windowMinutes: number, options: { success?: boolean } = {}): Promise<boolean> {
  const since = new Date(Date.now() - windowMinutes * 60_000);
  const [row] = await db
    .select({ total: count() })
    .from(authAttempts)
    .where(and(eq(authAttempts.key, key), eq(authAttempts.success, options.success ?? false), gte(authAttempts.createdAt, since)));
  return (row?.total ?? 0) >= limit;
}

export async function recordAttempt(key: string, success: boolean): Promise<void> {
  await db.insert(authAttempts).values({ key, success });
  // Limpeza oportunista dos registros antigos.
  if (Math.random() < 0.05) {
    await db.delete(authAttempts).where(lt(authAttempts.createdAt, new Date(Date.now() - 2 * 86_400_000)));
  }
}

/**
 * Identificador do cliente para os limites de tentativas. O IP nunca é gravado: guardamos só um
 * HMAC dele (com o segredo do app), suficiente para contar tentativas e impossível de reverter.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  const raw = forwarded ? forwarded.split(",")[0]!.trim() : (h.get("x-real-ip") ?? "local");
  return anonymizeIp(raw);
}

export function anonymizeIp(ip: string): string {
  return anonymize(`ip:${ip}`);
}

/** HMAC curto e irreversível de um valor pessoal (IP, e-mail) usado só como chave de limite. */
export function anonymize(value: string): string {
  return createHmac("sha256", appSecret()).update(value).digest("base64url").slice(0, 22);
}
