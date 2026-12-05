import "server-only";
import { and, asc, desc, eq, gte, lte, sum } from "drizzle-orm";
import { db } from "@/lib/db";
import { hydrationLogs, mobilityLogs, restDays, sleepLogs, wellnessCheckins } from "@/lib/db/schema";
import { computeReadiness, type Readiness } from "@/lib/recovery/readiness";

export async function getSleepLogs(userId: string, start: string, end: string) {
  return db
    .select()
    .from(sleepLogs)
    .where(and(eq(sleepLogs.userId, userId), gte(sleepLogs.date, start), lte(sleepLogs.date, end)))
    .orderBy(asc(sleepLogs.date));
}

/** Sono da noite que terminou na manhã da data informada. */
export async function getSleepFor(userId: string, date: string) {
  const [row] = await db.select().from(sleepLogs).where(and(eq(sleepLogs.userId, userId), eq(sleepLogs.date, date))).limit(1);
  return row ?? null;
}

export async function getHydrationTotal(userId: string, date: string): Promise<number> {
  const [row] = await db
    .select({ total: sum(hydrationLogs.amountMl) })
    .from(hydrationLogs)
    .where(and(eq(hydrationLogs.userId, userId), eq(hydrationLogs.date, date)));
  return Number(row?.total ?? 0);
}

export async function getHydrationLogs(userId: string, date: string) {
  return db
    .select()
    .from(hydrationLogs)
    .where(and(eq(hydrationLogs.userId, userId), eq(hydrationLogs.date, date)))
    .orderBy(desc(hydrationLogs.createdAt));
}

export async function getHydrationByDay(userId: string, start: string, end: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ date: hydrationLogs.date, total: sum(hydrationLogs.amountMl) })
    .from(hydrationLogs)
    .where(and(eq(hydrationLogs.userId, userId), gte(hydrationLogs.date, start), lte(hydrationLogs.date, end)))
    .groupBy(hydrationLogs.date);
  return new Map(rows.map((r) => [r.date, Number(r.total ?? 0)]));
}

export async function getCheckin(userId: string, date: string) {
  const [row] = await db
    .select()
    .from(wellnessCheckins)
    .where(and(eq(wellnessCheckins.userId, userId), eq(wellnessCheckins.date, date)))
    .limit(1);
  return row ?? null;
}

export async function getCheckinsBetween(userId: string, start: string, end: string) {
  return db
    .select()
    .from(wellnessCheckins)
    .where(and(eq(wellnessCheckins.userId, userId), gte(wellnessCheckins.date, start), lte(wellnessCheckins.date, end)))
    .orderBy(asc(wellnessCheckins.date));
}

export async function getReadiness(userId: string, date: string): Promise<{ readiness: Readiness; hasCheckin: boolean; hasSleep: boolean }> {
  const [checkin, sleep] = await Promise.all([getCheckin(userId, date), getSleepFor(userId, date)]);
  return {
    readiness: computeReadiness({
      energy: checkin?.energy,
      soreness: checkin?.soreness,
      mood: checkin?.mood,
      stress: checkin?.stress,
      pain: checkin?.pain,
      sleepMinutes: sleep?.durationMin,
      sleepQuality: sleep?.quality,
    }),
    hasCheckin: Boolean(checkin),
    hasSleep: Boolean(sleep),
  };
}

export async function getUpcomingRestDays(userId: string, from: string, to: string) {
  return db
    .select()
    .from(restDays)
    .where(and(eq(restDays.userId, userId), gte(restDays.date, from), lte(restDays.date, to)))
    .orderBy(asc(restDays.date));
}

export async function getMobilityLogs(userId: string, start: string, end: string) {
  return db
    .select()
    .from(mobilityLogs)
    .where(and(eq(mobilityLogs.userId, userId), gte(mobilityLogs.date, start), lte(mobilityLogs.date, end)))
    .orderBy(desc(mobilityLogs.date), desc(mobilityLogs.createdAt));
}
