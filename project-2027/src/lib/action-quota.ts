import "server-only";
import { sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { requireUser, type SessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { actionQuota } from "@/lib/db/schema";
import { logError } from "@/lib/errors";
import { storageBrake } from "@/lib/flags";
import { DAILY_LIMIT_DIGEST, LIMITS } from "@/lib/limits";

export class DailyLimitError extends Error {
  readonly digest = DAILY_LIMIT_DIGEST;
  constructor() {
    super("Limite diário de alterações atingido.");
    this.name = "DailyLimitError";
  }
}

/**
 * Conta uma alteração no teto diário da conta (uma única operação no banco: pedidos simultâneos não
 * passam do limite). false = teto atingido, e nada deve ser gravado.
 */
export async function takeAction(userId: string, weight = 1): Promise<boolean> {
  const [row] = await db
    .insert(actionQuota)
    .values({ userId, date: utcDay(), count: weight })
    .onConflictDoUpdate({
      target: actionQuota.userId,
      set: { date: sql`excluded.date`, count: sql`case when ${actionQuota.date} = excluded.date then ${actionQuota.count} + excluded.count else excluded.count end` },
    })
    .returning({ count: actionQuota.count });
  const total = row?.count ?? 0;
  const limit = (await storageBrake()) ? LIMITS.actionsPerDayOnBrake : LIMITS.actionsPerDay;
  if (total <= limit) return true;
  // Um aviso no painel por conta e por dia, sem dizer qual conta.
  if (total - weight <= limit) await logError("limite", new Error("Uma conta passou do limite diário de alterações."));
  return false;
}

export async function countAction(userId: string, weight = 1): Promise<void> {
  if (!(await takeAction(userId, weight))) throw new DailyLimitError();
}

/** Quanto um texto gasta do teto diário além da própria ação: 1 a cada 1.000 bytes. */
export function textWeight(...texts: Array<string | null | undefined>): number {
  return Math.floor(texts.reduce((bytes, text) => bytes + Buffer.byteLength(text ?? ""), 0) / 1000);
}

/** Textos longos gastam mais do teto diário: sem isso, uma única conta encheria o banco com eles. */
export async function countText(userId: string, ...texts: Array<string | null | undefined>): Promise<void> {
  const weight = textWeight(...texts);
  if (weight > 0) await countAction(userId, weight);
}

/** Quem está logado, nas ações fora do app principal (configuração inicial e painel da família). */
export async function requireActionUser(): Promise<SessionUser> {
  const user = await requireUser();
  await countAction(user.id);
  return user;
}
