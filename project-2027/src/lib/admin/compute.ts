import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { apiUsage, cronRuns } from "@/lib/db/schema";
import { databaseComputeHours } from "@/lib/env";
import { recordApiUsage } from "@/lib/usage";

/**
 * Tempo de uso do banco. O plano gratuito da Neon dá 100 CU-horas por mês; se elas acabam, o app para até
 * o mês virar. O banco suspende depois de 5 minutos sem uso e está fixo em 0,25 CU: ligado sem parar,
 * gastaria 180 CU-horas no mês.
 *
 * A Neon não conta esse uso ao app, então cada execução dos lembretes (a cada 15 minutos) olha há quanto
 * tempo o banco está ligado. É uma estimativa mínima: períodos curtos entre duas execuções escapam. O valor
 * exato está no painel da Neon.
 */
const COMPUTE_UNITS = 0.25;
const SUSPEND_AFTER_SECONDS = 300;

export type Sighting = { at: Date; upSince: Date };

/** Segundos ligados desde a última observação (regra pura, para testar sem banco). */
export function activeSeconds(previous: Sighting | null, current: Sighting): number {
  const seconds = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));
  if (!previous || current.at <= previous.at) return 0;
  // Não reiniciou: ficou ligado o intervalo todo.
  if (current.upSince <= previous.at) return seconds(previous.at, current.at);
  // Suspendeu e voltou: a espera antes de suspender e o tempo desde que voltou.
  return Math.min(SUSPEND_AFTER_SECONDS, seconds(previous.at, current.upSince)) + seconds(current.upSince, current.at);
}

/** Soma o tempo de uso desde a execução anterior dos lembretes. Devolve desde quando o banco está ligado. */
export async function recordComputeTime(now = new Date()): Promise<string> {
  const [[last], up] = await Promise.all([
    db
      .select({ at: cronRuns.startedAt, details: cronRuns.details })
      .from(cronRuns)
      .where(and(eq(cronRuns.job, "lembretes"), eq(cronRuns.status, "ok")))
      .orderBy(desc(cronRuns.startedAt))
      .limit(1),
    db.execute<{ since: string }>(sql`select pg_postmaster_start_time()::text as since`),
  ]);
  const upSince = new Date(up.rows[0]!.since);
  const before = typeof last?.details.bancoDesde === "string" ? { at: last.at, upSince: new Date(last.details.bancoDesde) } : null;
  await recordApiUsage("banco", "segundos_ativos", activeSeconds(before, { at: now, upSince }), now);
  return upSince.toISOString();
}

export type ComputeUsage = {
  hours: number;
  limit: number;
  /** Parte do limite do mês já usada. */
  share: number;
  /** Parte que terá sido usada até o fim do mês, no ritmo atual. */
  projected: number;
};

export function computeUsageFrom(activeSecondsInMonth: number, now: Date): ComputeUsage {
  const hours = (activeSecondsInMonth / 3600) * COMPUTE_UNITS;
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const limit = databaseComputeHours();
  const share = hours / limit;
  // Nos primeiros dias o ritmo ainda diz pouco: conta como se já tivessem passado três.
  const elapsed = Math.max(now.getTime() - start, 3 * 86_400_000) / (end - start);
  return { hours, limit, share, projected: share / elapsed };
}

/** Uso do banco neste mês (o mês da Neon começa no dia 1º, UTC). */
export async function computeUsage(now = new Date()): Promise<ComputeUsage> {
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${apiUsage.value}), 0)` })
    .from(apiUsage)
    .where(and(eq(apiUsage.service, "banco"), eq(apiUsage.metric, "segundos_ativos"), gte(apiUsage.date, `${utcDay(now).slice(0, 8)}01`)));
  return computeUsageFrom(Number(row?.total ?? 0), now);
}
