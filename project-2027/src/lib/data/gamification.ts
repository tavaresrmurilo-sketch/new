import "server-only";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { addDays, eachDay, weekdayOf, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { foodEntries, mobilityLogs, wellnessCheckins, workoutSessions, type Profile } from "@/lib/db/schema";
import {
  achievements,
  consistencyStreak,
  dailyMissions,
  EMPTY_DAY,
  levelFor,
  weeklyChallenges,
  xpFrom,
  type Achievement,
  type Challenge,
  type DayFacts,
  type Level,
  type Mission,
  type Totals,
} from "@/lib/gamification/engine";
import { getRestDaysBetween, isGymDay } from "./agenda";
import { getHabitsWithLogs } from "./habits";
import { getHydrationByDay, getSleepLogs } from "./recovery";

/** Janela dos fatos por dia: 12 semanas (sequência, calendário, desafios e algumas conquistas). */
export const GAMIFICATION_DAYS = 84;

/** Totais de todo o histórico numa única consulta (subconsultas indexadas por pessoa). */
/** Totais da pessoa até a data informada (inclusive): base do nível, das conquistas e das recentes. */
export async function getActivityTotals(userId: string, waterGoalMl: number, today: string): Promise<Totals> {
  const result = await db.execute<Record<keyof Totals, string | number | null>>(sql`
    select
      (select count(distinct date) from workout_sessions where user_id = ${userId} and status = 'concluida' and date <= ${today}) as "workoutDays",
      (select count(distinct date) from mobility_logs where user_id = ${userId} and date <= ${today}) as "mobilityDays",
      (select count(*) from rest_days where user_id = ${userId} and date <= ${today}) as "restDays",
      (select count(*) from (select date from hydration_logs where user_id = ${userId} and date <= ${today} group by date having sum(amount_ml) >= ${waterGoalMl}) t) as "waterDays",
      (select count(*) from habit_logs where user_id = ${userId} and date <= ${today}) as "habitChecks",
      (select count(*) from wellness_checkins where user_id = ${userId} and date <= ${today}) as "checkins",
      (select count(*) from sleep_logs where user_id = ${userId} and date <= ${today}) as "sleepLogs",
      (select count(distinct date) from food_entries where user_id = ${userId} and date <= ${today}) as "diaryDays",
      (select coalesce(sum(jsonb_array_length(records)), 0) from workout_sessions where user_id = ${userId} and status = 'concluida' and date <= ${today}) as "records",
      (select count(*) from referrals where referrer_id = ${userId} and status = 'valida' and decided_at < (${today}::date + 1)) as "validReferrals"
  `);
  const row = result.rows[0] ?? ({} as Record<keyof Totals, string | number | null>);
  const n = (k: keyof Totals) => Number(row[k] ?? 0);
  return {
    workoutDays: n("workoutDays"),
    mobilityDays: n("mobilityDays"),
    restDays: n("restDays"),
    waterDays: n("waterDays"),
    habitChecks: n("habitChecks"),
    checkins: n("checkins"),
    sleepLogs: n("sleepLogs"),
    diaryDays: n("diaryDays"),
    records: n("records"),
    validReferrals: n("validReferrals"),
  };
}

/** Fatos de cada dia do período (o que foi registrado), a partir das tabelas de cada área. */
export async function getDayFacts(userId: string, profile: Profile, start: string, end: string, sleepRange: { min: number; max: number }): Promise<Map<string, DayFacts>> {
  const [workouts, mobility, rests, water, habitList, checkins, sleeps, diary] = await Promise.all([
    db
      .selectDistinct({ date: workoutSessions.date })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"), gte(workoutSessions.date, start), lte(workoutSessions.date, end))),
    db
      .selectDistinct({ date: mobilityLogs.date })
      .from(mobilityLogs)
      .where(and(eq(mobilityLogs.userId, userId), gte(mobilityLogs.date, start), lte(mobilityLogs.date, end))),
    getRestDaysBetween(userId, start, end),
    getHydrationByDay(userId, start, end),
    getHabitsWithLogs(userId, start, end),
    db
      .select({ date: wellnessCheckins.date })
      .from(wellnessCheckins)
      .where(and(eq(wellnessCheckins.userId, userId), gte(wellnessCheckins.date, start), lte(wellnessCheckins.date, end))),
    getSleepLogs(userId, start, end),
    db
      .selectDistinct({ date: foodEntries.date })
      .from(foodEntries)
      .where(and(eq(foodEntries.userId, userId), gte(foodEntries.date, start), lte(foodEntries.date, end))),
  ]);
  const days = new Map<string, DayFacts>();
  const get = (d: string) => {
    let f = days.get(d);
    if (!f) {
      f = { ...EMPTY_DAY };
      days.set(d, f);
    }
    return f;
  };
  for (const w of workouts) get(w.date).workout = true;
  for (const m of mobility) get(m.date).mobility = true;
  for (const r of rests) get(r.date).rest = true;
  for (const [d, ml] of water) if (ml >= profile.hydrationGoalMl) get(d).water = true;
  for (const c of checkins) get(c.date).checkin = true;
  for (const s of sleeps) {
    const f = get(s.date);
    f.sleepLogged = true;
    f.sleepOk = s.durationMin >= sleepRange.min * 60 && s.durationMin <= sleepRange.max * 60;
  }
  for (const e of diary) get(e.date).diary = true;
  const habits = habitList.map((h) => ({ targetDays: h.targetDays, since: zonedNow(profile.timezone, h.createdAt).date, done: new Set(h.doneDates) }));
  if (habits.length > 0) {
    for (const d of eachDay(start, end)) {
      const wd = weekdayOf(d);
      let target = 0;
      let done = 0;
      for (const h of habits) {
        if (d < h.since || !h.targetDays.includes(wd)) continue;
        target++;
        if (h.done.has(d)) done++;
      }
      if (target > 0 || done > 0) {
        const f = get(d);
        f.habitsTarget = target;
        f.habits = done;
      }
    }
  }
  return days;
}

export type Gamification = {
  totals: Totals;
  level: Level;
  streak: number;
  days: Map<string, DayFacts>;
  start: string;
  achievements: Achievement[];
  challenges: Challenge[];
  missions: Mission[];
};

/** Tudo da gamificação para a pessoa, calculado na hora a partir dos registros. */
export async function getGamification(userId: string, profile: Profile, today: string, sleepRange: { min: number; max: number }): Promise<Gamification> {
  const start = addDays(today, -(GAMIFICATION_DAYS - 1));
  const [totals, days, rests] = await Promise.all([
    getActivityTotals(userId, profile.hydrationGoalMl, today),
    getDayFacts(userId, profile, start, today, sleepRange),
    getRestDaysBetween(userId, today, today),
  ]);
  const restDates = new Set(rests.map((r) => r.date));
  const level = levelFor(xpFrom(totals));
  return {
    totals,
    level,
    streak: consistencyStreak(days, today),
    days,
    start,
    achievements: achievements(totals, days, start, today),
    challenges: weeklyChallenges(days, today),
    missions: dailyMissions(days.get(today) ?? EMPTY_DAY, { gymDay: isGymDay(profile, today, restDates), restDay: restDates.has(today) }),
  };
}
