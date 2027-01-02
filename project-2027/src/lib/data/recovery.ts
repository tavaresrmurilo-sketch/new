import "server-only";
import { and, asc, desc, eq, gte, lte, sum } from "drizzle-orm";
import { openRows } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { CHECKIN_COLUMNS, openCheckin, openSleep, SLEEP_COLUMNS } from "@/lib/health-numbers";
import { batchedByRange } from "./batch";
import { hydrationLogs, mobilityLogs, restDays, sleepLogs, wellnessCheckins } from "@/lib/db/schema";
import { computeReadiness, type Readiness } from "@/lib/recovery/readiness";

// Consultas por período do mesmo instante da renderização viram uma só (ver ./batch), só com o que as telas usam.
const sleepByRange = batchedByRange(
  async (userId: string, start: string, end: string) => {
    const rows = await db
      .select(SLEEP_COLUMNS)
      .from(sleepLogs)
      .where(and(eq(sleepLogs.userId, userId), gte(sleepLogs.date, start), lte(sleepLogs.date, end)))
      .orderBy(asc(sleepLogs.date));
    return rows.map((row) => openSleep(userId, row));
  },
  (row) => row.date,
);

const hydrationByRange = batchedByRange(
  (userId: string, start: string, end: string) =>
    db
      .select({ date: hydrationLogs.date, total: sum(hydrationLogs.amountMl) })
      .from(hydrationLogs)
      .where(and(eq(hydrationLogs.userId, userId), gte(hydrationLogs.date, start), lte(hydrationLogs.date, end)))
      .groupBy(hydrationLogs.date),
  (row) => row.date,
);

const checkinsByRange = batchedByRange(
  async (userId: string, start: string, end: string) => {
    const rows = await db
      .select(CHECKIN_COLUMNS)
      .from(wellnessCheckins)
      .where(and(eq(wellnessCheckins.userId, userId), gte(wellnessCheckins.date, start), lte(wellnessCheckins.date, end)))
      .orderBy(asc(wellnessCheckins.date));
    return rows.map((row) => openCheckin(userId, row));
  },
  (row) => row.date,
);

const mobilityByRange = batchedByRange(
  (userId: string, start: string, end: string) =>
    db
      .select()
      .from(mobilityLogs)
      .where(and(eq(mobilityLogs.userId, userId), gte(mobilityLogs.date, start), lte(mobilityLogs.date, end)))
      .orderBy(desc(mobilityLogs.date), desc(mobilityLogs.createdAt)),
  (row) => row.date,
);

export async function getSleepLogs(userId: string, start: string, end: string) {
  return sleepByRange(userId, start, end);
}

/** Sono da noite que terminou na manhã da data informada. */
export async function getSleepFor(userId: string, date: string) {
  const [row] = await sleepByRange(userId, date, date);
  return row ?? null;
}

export async function getHydrationTotal(userId: string, date: string): Promise<number> {
  const [row] = await hydrationByRange(userId, date, date);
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
  const rows = await hydrationByRange(userId, start, end);
  return new Map(rows.map((r) => [r.date, Number(r.total ?? 0)]));
}

export async function getCheckin(userId: string, date: string) {
  const [row] = await checkinsByRange(userId, date, date);
  return row ?? null;
}

export async function getCheckinsBetween(userId: string, start: string, end: string) {
  return checkinsByRange(userId, start, end);
}

export async function getReadiness(userId: string, date: string, sleepMinHours?: number): Promise<{ readiness: Readiness; hasCheckin: boolean; hasSleep: boolean }> {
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
      sleepMinHours,
    }),
    hasCheckin: Boolean(checkin),
    hasSleep: Boolean(sleep),
  };
}

export async function getUpcomingRestDays(userId: string, from: string, to: string) {
  const rows = await db
    .select()
    .from(restDays)
    .where(and(eq(restDays.userId, userId), gte(restDays.date, from), lte(restDays.date, to)))
    .orderBy(asc(restDays.date));
  return openRows(userId, rows);
}

export async function getMobilityLogs(userId: string, start: string, end: string) {
  return mobilityByRange(userId, start, end);
}

/** Prontidão de cada dia com check-in ou sono registrado (para a tendência). */
export async function getReadinessSeries(userId: string, start: string, end: string, sleepMinHours?: number): Promise<Array<{ date: string; score: number | null; pain: boolean }>> {
  const [checkins, sleeps] = await Promise.all([getCheckinsBetween(userId, start, end), getSleepLogs(userId, start, end)]);
  const checkinByDate = new Map(checkins.map((c) => [c.date, c]));
  const sleepByDate = new Map(sleeps.map((s) => [s.date, s]));
  const dates = [...new Set([...checkinByDate.keys(), ...sleepByDate.keys()])].sort();
  return dates.map((date) => {
    const c = checkinByDate.get(date);
    const s = sleepByDate.get(date);
    const r = computeReadiness({ energy: c?.energy, soreness: c?.soreness, mood: c?.mood, stress: c?.stress, pain: c?.pain, sleepMinutes: s?.durationMin, sleepQuality: s?.quality, sleepMinHours });
    return { date, score: r.score, pain: Boolean(c?.pain) };
  });
}
