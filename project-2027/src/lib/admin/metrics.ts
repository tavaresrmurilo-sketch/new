import "server-only";
import { and, count, countDistinct, desc, eq, gte, isNotNull, lte, sql, sum } from "drizzle-orm";
import { FEATURES, utcDay, type FeatureKey } from "@/lib/activity";
import { db } from "@/lib/db";
import { dailyActivity, featureUsage, landingDaily, sessions, users } from "@/lib/db/schema";
import { sourceLabel } from "@/lib/landing/source";

/**
 * Métricas do painel administrativo. Só contagens agregadas: nenhuma consulta aqui lê dados
 * de saúde, conversas, refeições ou anotações das pessoas. Contas de teste (users.is_test)
 * ficam de fora de todas as métricas.
 */
const realUser = eq(users.isTest, false);

export function addUtcDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return utcDay(d);
}

export type Overview = {
  totalUsers: number;
  activeNow: number;
  dau: number;
  wau: number;
  mau: number;
  newLast7: number;
  newLast30: number;
  verified: number;
  minors: number;
  suspended: number;
  admins: number;
  premium: number;
};

/** Pessoas reais (sem contas de teste) com atividade entre as duas datas (UTC). */
function activeSince(from: string, to: string) {
  return db
    .select({ n: countDistinct(dailyActivity.userId) })
    .from(dailyActivity)
    .innerJoin(users, eq(users.id, dailyActivity.userId))
    .where(and(realUser, gte(dailyActivity.date, from), lte(dailyActivity.date, to)));
}

export async function overview(now = new Date()): Promise<Overview> {
  const today = utcDay(now);
  const [[total], [activeNow], [dau], [wau], [mau], [n7], [n30], [verified], [minors], [suspended], [admins], [premium]] = await Promise.all([
    db.select({ n: count() }).from(users).where(realUser),
    // "Agora": sessões vistas nos últimos 10 minutos (o "visto por último" é atualizado a cada 5).
    db
      .select({ n: countDistinct(sessions.userId) })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(realUser, gte(sessions.lastSeenAt, new Date(now.getTime() - 10 * 60_000)))),
    activeSince(today, today),
    activeSince(addUtcDays(today, -6), today),
    activeSince(addUtcDays(today, -29), today),
    db.select({ n: count() }).from(users).where(and(realUser, gte(users.createdAt, new Date(now.getTime() - 7 * 86_400_000)))),
    db.select({ n: count() }).from(users).where(and(realUser, gte(users.createdAt, new Date(now.getTime() - 30 * 86_400_000)))),
    db.select({ n: count() }).from(users).where(and(realUser, isNotNull(users.emailVerifiedAt))),
    db.select({ n: count() }).from(users).where(and(realUser, sql`${users.birthDate} > (current_date - interval '18 years')`)),
    db.select({ n: count() }).from(users).where(and(realUser, isNotNull(users.suspendedAt))),
    db.select({ n: count() }).from(users).where(eq(users.role, "admin")),
    db.select({ n: count() }).from(users).where(and(realUser, eq(users.plan, "premium"))),
  ]);
  return {
    totalUsers: total?.n ?? 0,
    activeNow: activeNow?.n ?? 0,
    dau: dau?.n ?? 0,
    wau: wau?.n ?? 0,
    mau: mau?.n ?? 0,
    newLast7: n7?.n ?? 0,
    newLast30: n30?.n ?? 0,
    verified: verified?.n ?? 0,
    minors: minors?.n ?? 0,
    suspended: suspended?.n ?? 0,
    admins: admins?.n ?? 0,
    premium: premium?.n ?? 0,
  };
}

/** Série diária dos últimos `days` dias, com zeros nos dias sem dados. */
function fillDays(days: number, today: string, values: Map<string, number>): Array<{ date: string; value: number }> {
  return Array.from({ length: days }, (_, i) => {
    const date = addUtcDays(today, i - days + 1);
    return { date, value: values.get(date) ?? 0 };
  });
}

export async function signupsByDay(days = 30, now = new Date()): Promise<Array<{ date: string; value: number }>> {
  const today = utcDay(now);
  const day = sql<string>`to_char(${users.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const rows = await db
    .select({ date: day, n: count() })
    .from(users)
    .where(and(realUser, gte(users.createdAt, new Date(`${addUtcDays(today, -days + 1)}T00:00:00Z`))))
    .groupBy(day);
  return fillDays(days, today, new Map(rows.map((r) => [r.date, r.n])));
}

export async function activeByDay(days = 30, now = new Date()): Promise<Array<{ date: string; value: number }>> {
  const today = utcDay(now);
  const rows = await db
    .select({ date: dailyActivity.date, n: countDistinct(dailyActivity.userId) })
    .from(dailyActivity)
    .innerJoin(users, eq(users.id, dailyActivity.userId))
    .where(and(realUser, gte(dailyActivity.date, addUtcDays(today, -days + 1))))
    .groupBy(dailyActivity.date);
  return fillDays(days, today, new Map(rows.map((r) => [r.date, r.n])));
}

export type Cohort = { week: string; size: number; retention: Array<number | null> };

/**
 * Retenção por semana de cadastro: de quem se cadastrou na semana S, quantos % usaram o app em
 * cada uma das semanas seguintes (semana 1 a `weeksAfter`). Semanas que ainda não terminaram: null.
 */
export async function retentionCohorts(cohorts = 6, weeksAfter = 4, now = new Date()): Promise<Cohort[]> {
  const today = utcDay(now);
  const monday = (() => {
    const d = new Date(`${today}T00:00:00Z`);
    const wd = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - wd);
    return utcDay(d);
  })();
  const firstWeek = addUtcDays(monday, -7 * (cohorts - 1));
  const signupWeek = sql<string>`to_char(date_trunc('week', ${users.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`;
  const activeWeek = sql<string>`to_char(date_trunc('week', ${dailyActivity.date}::timestamp), 'YYYY-MM-DD')`;
  const [sizes, actives] = await Promise.all([
    db
      .select({ week: signupWeek, n: count() })
      .from(users)
      .where(and(realUser, gte(users.createdAt, new Date(`${firstWeek}T00:00:00Z`))))
      .groupBy(signupWeek),
    db
      .select({ week: signupWeek, active: activeWeek, n: countDistinct(dailyActivity.userId) })
      .from(dailyActivity)
      .innerJoin(users, eq(users.id, dailyActivity.userId))
      .where(and(realUser, gte(users.createdAt, new Date(`${firstWeek}T00:00:00Z`)), gte(dailyActivity.date, firstWeek)))
      .groupBy(signupWeek, activeWeek),
  ]);
  const sizeBy = new Map(sizes.map((s) => [s.week, s.n]));
  const activeBy = new Map(actives.map((a) => [`${a.week}|${a.active}`, a.n]));
  return Array.from({ length: cohorts }, (_, i) => {
    const week = addUtcDays(firstWeek, 7 * i);
    const size = sizeBy.get(week) ?? 0;
    const retention = Array.from({ length: weeksAfter }, (_, k) => {
      const target = addUtcDays(week, 7 * (k + 1));
      if (addUtcDays(target, 6) > today) return null; // semana ainda não terminou
      if (size === 0) return null;
      return (activeBy.get(`${week}|${target}`) ?? 0) / size;
    });
    return { week, size, retention };
  });
}

export type FeatureStat = { feature: FeatureKey; label: string; uses: number; people: number };

export async function topFeatures(days = 30, now = new Date()): Promise<FeatureStat[]> {
  const since = addUtcDays(utcDay(now), -days + 1);
  const rows = await db
    .select({ feature: featureUsage.feature, uses: sum(featureUsage.count).mapWith(Number), people: countDistinct(featureUsage.userId) })
    .from(featureUsage)
    .innerJoin(users, eq(users.id, featureUsage.userId))
    .where(and(realUser, gte(featureUsage.date, since)))
    .groupBy(featureUsage.feature)
    .orderBy(desc(sum(featureUsage.count)));
  return rows
    .filter((r): r is typeof r & { feature: FeatureKey } => r.feature in FEATURES)
    .map((r) => ({ feature: r.feature, label: FEATURES[r.feature], uses: r.uses ?? 0, people: r.people }));
}

export async function planCounts(): Promise<Record<string, number>> {
  const rows = await db.select({ plan: users.plan, n: count() }).from(users).where(realUser).groupBy(users.plan);
  return Object.fromEntries(rows.map((r) => [r.plan, r.n]));
}

/** Últimos dias com atividade de uma conta (para a ficha do usuário no painel; só datas). */
export async function activityDays(userId: string, days = 30, now = new Date()): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(dailyActivity)
    .where(and(eq(dailyActivity.userId, userId), gte(dailyActivity.date, addUtcDays(utcDay(now), -days + 1)), lte(dailyActivity.date, utcDay(now))));
  return row?.n ?? 0;
}

export type LandingSummary = {
  /** Visitas à página inicial (uma por aba do navegador). */
  views: number;
  /** Cliques nos botões "Criar conta" da página inicial. */
  ctaClicks: number;
  /** Contas reais criadas no período (de qualquer origem). */
  signups: number;
  /** Cadastros ÷ visitas (aproximação: nem todo cadastro passa pela página inicial). */
  conversion: number | null;
  /** Cliques em "Criar conta" ÷ visitas. */
  clickRate: number | null;
  /** Por origem (categoria): visitas e cadastros. */
  sources: Array<{ source: string | null; label: string; views: number; signups: number }>;
};

/** Página inicial e origem dos cadastros nos últimos `days` dias (só contagens). */
export async function landingSummary(days = 30, now = new Date()): Promise<LandingSummary> {
  const since = addUtcDays(utcDay(now), -days + 1);
  const [visits, accounts] = await Promise.all([
    db
      .select({ source: landingDaily.source, views: sum(landingDaily.views).mapWith(Number), cta: sum(landingDaily.ctaClicks).mapWith(Number) })
      .from(landingDaily)
      .where(gte(landingDaily.day, since))
      .groupBy(landingDaily.source),
    db
      .select({ source: users.signupSource, n: count() })
      .from(users)
      .where(and(realUser, gte(users.createdAt, new Date(`${since}T00:00:00Z`))))
      .groupBy(users.signupSource),
  ]);
  const views = visits.reduce((t, v) => t + v.views, 0);
  const ctaClicks = visits.reduce((t, v) => t + v.cta, 0);
  const signups = accounts.reduce((t, a) => t + a.n, 0);
  const bySource = new Map<string | null, { views: number; signups: number }>();
  for (const v of visits) bySource.set(v.source, { views: v.views, signups: 0 });
  for (const a of accounts) bySource.set(a.source, { views: bySource.get(a.source)?.views ?? 0, signups: a.n });
  const sources = [...bySource.entries()]
    .map(([source, v]) => ({ source, label: sourceLabel(source), ...v }))
    .sort((a, b) => b.signups - a.signups || b.views - a.views || a.label.localeCompare(b.label, "pt-BR"));
  return {
    views,
    ctaClicks,
    signups,
    conversion: views > 0 ? signups / views : null,
    clickRate: views > 0 ? ctaClicks / views : null,
    sources,
  };
}
