import "server-only";
import { and, count, eq, gte, lt } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { authAttempts } from "@/lib/db/schema";

/** Limite de tentativas guardado no banco (funciona em ambiente serverless). */
export async function isRateLimited(key: string, limit: number, windowMinutes: number): Promise<boolean> {
  const since = new Date(Date.now() - windowMinutes * 60_000);
  const [row] = await db
    .select({ total: count() })
    .from(authAttempts)
    .where(and(eq(authAttempts.key, key), eq(authAttempts.success, false), gte(authAttempts.createdAt, since)));
  return (row?.total ?? 0) >= limit;
}

export async function recordAttempt(key: string, success: boolean): Promise<void> {
  await db.insert(authAttempts).values({ key, success });
  // Limpeza oportunista dos registros antigos.
  if (Math.random() < 0.05) {
    await db.delete(authAttempts).where(lt(authAttempts.createdAt, new Date(Date.now() - 2 * 86_400_000)));
  }
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "local";
}
