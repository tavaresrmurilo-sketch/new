import "server-only";
import { and, count, countDistinct, eq, gte, inArray, sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { quotaToday } from "@/lib/ai/quota";
import { addUtcDays } from "@/lib/admin/metrics";
import { db } from "@/lib/db";
import { apiUsage, dailyActivity, emailLog, users } from "@/lib/db/schema";
import type { EconomyLevel } from "@/lib/economy";
import { aiConfig, databaseComputeHours, databaseStorageBytes, databaseTransferBytes, emailConfig, emailDailyLimit, hostingLimits } from "@/lib/env";

/**
 * Cotas dos planos gratuitos: quanto já foi, quanto terá ido no fim do período e em que dia acaba.
 *
 * O que vem da hospedagem e do banco é contado pelo próprio app (lib/meter.ts) e fica um pouco abaixo do real. As cotas
 * da Vercel são da conta inteira: outros projetos da mesma conta gastam delas e não aparecem aqui.
 */

export const QUOTA_KEYS = ["chamadas", "processador", "memoria", "banco_horas", "banco_transferencia", "banco_espaco", "emails", "ia"] as const;
export type QuotaKey = (typeof QUOTA_KEYS)[number];
/** A Vercel soma os últimos 30 dias; a Neon, o mês (UTC); e-mails e IA, o dia; o espaço só cresce. */
export type QuotaPeriod = "30 dias" | "mês" | "dia" | "total";

export type Quota = {
  key: QuotaKey;
  service: string;
  label: string;
  period: QuotaPeriod;
  used: number;
  limit: number;
  unit: string;
  /** Parte do limite já usada. */
  share: number;
  /** Parte que terá sido usada no fim do período, no ritmo dos últimos dias. */
  projected: number;
  /** Quando acaba, nesse ritmo. */
  endsAt: Date | null;
};

const DAY_MS = 86_400_000;
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

/**
 * Gasto de um dia, no ritmo atual: a média dos três últimos dias completos ou, se já for mais, o que hoje gastou até
 * agora. Assim um dia de divulgação aparece na hora, sem esperar o dia seguinte. `days` vai do mais antigo até hoje.
 */
export function dailyPace(days: number[]): number {
  const today = days.at(-1) ?? 0;
  const complete = days.slice(0, -1);
  const since = complete.findIndex((v) => v > 0);
  const recent = since < 0 ? [] : complete.slice(Math.max(since, complete.length - 3));
  return Math.max(today, recent.length > 0 ? sum(recent) / recent.length : 0);
}

/** Cota do mês (UTC): o que já foi mais o ritmo atual até o dia 1º. */
export function projectMonth(days: number[], limit: number, now: Date): Pick<Quota, "used" | "share" | "projected" | "endsAt"> {
  const used = sum(days.slice(-now.getUTCDate()));
  const left = (Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - now.getTime()) / DAY_MS;
  const pace = dailyPace(days);
  const total = used + pace * left;
  const endsAt = used >= limit ? now : total > limit ? new Date(now.getTime() + ((limit - used) / pace) * DAY_MS) : null;
  return { used, share: used / limit, projected: total / limit, endsAt };
}

/** Cota dos últimos 30 dias: a cada dia entra um no ritmo atual e sai o mais antigo. */
export function projectWindow(days: number[], limit: number, now: Date): Pick<Quota, "used" | "share" | "projected" | "endsAt"> {
  const window = days.slice(-30);
  const pace = dailyPace(days);
  const used = sum(window);
  let peak = used;
  let endsAt = used >= limit ? now : null;
  for (let ahead = 1, total = used; ahead <= 30; ahead++) {
    total += pace - (window[ahead - 1 - (30 - window.length)] ?? 0);
    if (endsAt === null && total >= limit) endsAt = new Date(now.getTime() + ahead * DAY_MS);
    peak = Math.max(peak, total);
  }
  return { used, share: used / limit, projected: peak / limit, endsAt };
}

/** Cota que não depende do ritmo: a do dia (volta à meia-noite, UTC) e a de espaço. */
const simple = (used: number, limit: number, now: Date) => ({ used, share: used / limit, projected: used / limit, endsAt: used >= limit ? now : null });

/** Consumo de cada dia, dos últimos 31 até hoje. */
async function usageByDay(now: Date): Promise<(service: string, metric: string) => number[]> {
  const today = utcDay(now);
  const since = addUtcDays(today, -30);
  const rows = await db
    .select({ date: apiUsage.date, key: sql<string>`${apiUsage.service} || '/' || ${apiUsage.metric}`, value: apiUsage.value })
    .from(apiUsage)
    .where(and(inArray(apiUsage.service, ["vercel", "banco"]), gte(apiUsage.date, since)));
  const values = new Map(rows.map((r) => [`${r.key} ${r.date}`, r.value]));
  return (service, metric) => Array.from({ length: 31 }, (_, i) => values.get(`${service}/${metric} ${addUtcDays(since, i)}`) ?? 0);
}

/** Memória de cada servidor da Vercel e processador do banco da Neon, nos planos gratuitos. */
const SERVER_GB = 2;
const COMPUTE_UNITS = 0.25;
const HOUR_MS = 3_600_000;
const GB = 1024 ** 3;

export async function quotas(now = new Date()): Promise<Quota[]> {
  const [usage, size, [mail], ai] = await Promise.all([
    usageByDay(now),
    db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`),
    db
      .select({ n: count() })
      .from(emailLog)
      .where(and(gte(emailLog.createdAt, new Date(`${utcDay(now)}T00:00:00Z`)), eq(emailLog.status, "enviado"))),
    aiConfig()?.provider === "cloudflare" ? quotaToday(undefined, now) : null,
  ]);
  const scaled = (service: string, metric: string, by: number) => usage(service, metric).map((v) => v / by);
  const hosting = hostingLimits();
  const mailService = emailConfig()?.provider === "resend" ? "Resend" : "Brevo";
  return [
    { key: "chamadas", service: "Vercel", label: "Chamadas ao servidor", period: "30 dias", unit: "", limit: hosting.calls, ...projectWindow(usage("vercel", "chamadas"), hosting.calls, now) },
    { key: "processador", service: "Vercel", label: "Processador", period: "30 dias", unit: "h", limit: hosting.cpuHours, ...projectWindow(scaled("vercel", "cpu_ms", HOUR_MS), hosting.cpuHours, now) },
    { key: "memoria", service: "Vercel", label: "Memória", period: "30 dias", unit: "GB-h", limit: hosting.memoryGbHours, ...projectWindow(scaled("vercel", "ligado_ms", HOUR_MS / SERVER_GB), hosting.memoryGbHours, now) },
    { key: "banco_horas", service: "Neon", label: "Horas do banco", period: "mês", unit: "CU-h", limit: databaseComputeHours(), ...projectMonth(scaled("banco", "segundos_ativos", 3600 / COMPUTE_UNITS), databaseComputeHours(), now) },
    { key: "banco_transferencia", service: "Neon", label: "Dados enviados pelo banco", period: "mês", unit: "GB", limit: databaseTransferBytes() / GB, ...projectMonth(scaled("banco", "bytes", GB), databaseTransferBytes() / GB, now) },
    { key: "banco_espaco", service: "Neon", label: "Espaço do banco", period: "total", unit: "MB", limit: databaseStorageBytes() / 1024 ** 2, ...simple(Number(size.rows[0]?.bytes ?? 0) / 1024 ** 2, databaseStorageBytes() / 1024 ** 2, now) },
    ...(emailConfig() ? [{ key: "emails" as const, service: mailService, label: "E-mails", period: "dia" as const, unit: "", limit: emailDailyLimit(), ...simple(mail?.n ?? 0, emailDailyLimit(), now) }] : []),
    ...(ai ? [{ key: "ia" as const, service: "Cloudflare", label: "IA (neurônios)", period: "dia" as const, unit: "", limit: ai.global.limit, ...simple(ai.global.used, ai.global.limit, now) }] : []),
  ];
}

/* --------------------------------- Proteções -------------------------------- */

/** Deixar telas prontas antes do toque gasta destas; das outras, não. */
const PRELOAD_COSTS: QuotaKey[] = ["chamadas", "processador", "memoria", "banco_transferencia"];

/**
 * Nível de economia. Sobe quando o ritmo passa de 80% do que cabe no período (atenção) ou quando a cota vai acabar
 * antes dele (economia), e só desce com 10 pontos de folga, para não ficar indo e voltando.
 */
export function economyFor(list: Quota[], current: EconomyLevel): EconomyLevel {
  const worst = Math.max(0, ...list.filter((q) => PRELOAD_COSTS.includes(q.key)).map((q) => Math.max(q.projected, q.share)));
  const slack = (level: EconomyLevel) => (current === level || (level === "atencao" && current === "economia") ? 0.1 : 0);
  if (worst >= 1 - slack("economia")) return "economia";
  return worst >= 0.8 - slack("atencao") ? "atencao" : "normal";
}

/**
 * Freio: segura contas novas e baixa o teto diário de alterações de cada conta, para sobrar a quem já usa o app. Liga com
 * 90% do espaço do banco ou com 90% de uma cota do mês que vai acabar antes da hora; solta 5 pontos abaixo.
 */
export function brakeFor(list: Quota[], on: boolean): boolean {
  const limit = on ? 0.85 : 0.9;
  return list.some((q) => q.share >= limit && (q.key === "banco_espaco" || ((q.period === "mês" || q.period === "30 dias") && q.endsAt !== null)));
}

/* --------------------------------- Capacidade ------------------------------- */

export type Capacity = { people: number; limitedBy: QuotaKey; activePerDay: number };

/** Com menos gente que isto, o gasto fixo (agendador, publicações, testes) esconde o gasto por pessoa. */
const ENOUGH_PEOPLE = 10;

/**
 * Quantas pessoas ativas por dia cabem nas cotas que crescem junto com elas, pelo gasto médio dos últimos 7 dias
 * completos. As horas do banco ficam de fora: não crescem na mesma proporção (o banco acordado atende uma pessoa ou cem).
 */
export async function capacity(now = new Date()): Promise<Capacity | null> {
  const today = utcDay(now);
  const since = addUtcDays(today, -7);
  const [usage, actives] = await Promise.all([
    usageByDay(now),
    db
      .select({ n: countDistinct(dailyActivity.userId) })
      .from(dailyActivity)
      .innerJoin(users, eq(users.id, dailyActivity.userId))
      .where(and(gte(dailyActivity.date, since), sql`${dailyActivity.date} < ${today}`))
      .groupBy(dailyActivity.date),
  ]);
  return capacityFrom(
    sum(actives.map((a) => a.n)) / 7,
    { chamadas: usage("vercel", "chamadas"), processador: usage("vercel", "cpu_ms"), banco_transferencia: usage("banco", "bytes") },
  );
}

/** Regra pura. Um dia sem medida nenhuma no período (app recém-publicado) deixa a conta para depois. */
export function capacityFrom(activePerDay: number, days: Record<"chamadas" | "processador" | "banco_transferencia", number[]>): Capacity | null {
  const week = Object.fromEntries(Object.entries(days).map(([key, values]) => [key, values.slice(-8, -1)])) as typeof days;
  if (activePerDay < ENOUGH_PEOPLE || week.chamadas.some((v) => v === 0)) return null;
  const hosting = hostingLimits();
  const perDay = { chamadas: hosting.calls / 30, processador: (hosting.cpuHours * HOUR_MS) / 30, banco_transferencia: databaseTransferBytes() / 31 };
  const fits = (Object.keys(perDay) as Array<keyof typeof perDay>).map((key) => ({ key, people: Math.floor(perDay[key] / (sum(week[key]) / 7 / activePerDay)) }));
  const tightest = fits.reduce((a, b) => (b.people < a.people ? b : a));
  return { people: tightest.people, limitedBy: tightest.key, activePerDay: Math.round(activePerDay) };
}
