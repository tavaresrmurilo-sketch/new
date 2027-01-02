import "server-only";
import { sql } from "drizzle-orm";
import { addDays, eachDay, weekdayOf, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import type { Profile } from "@/lib/db/schema";
import {
  achievements,
  consistencyStreak,
  dailyMissions,
  EMPTY_DAY,
  weeklyChallenges,
  type Achievement,
  type Challenge,
  type DayFacts,
  type Level,
  type Mission,
  type Totals,
} from "@/lib/gamification/engine";
import { getRestDaysBetween, isGymDay } from "./agenda";
import { getHabitsWithLogs } from "./habits";
import { getPoints, type PointsSummary } from "./points";
import { getHydrationByDay, getSleepLogs } from "./recovery";
import { getActivityTotals } from "./totals";

export { getActivityTotals } from "./totals";

/** Janela dos fatos por dia: 12 semanas (sequência, calendário, desafios e algumas conquistas). */
export const GAMIFICATION_DAYS = 84;

/** Fatos de cada dia do período (o que foi registrado), a partir das tabelas de cada área. */
export async function getDayFacts(userId: string, profile: Profile, start: string, end: string, sleepRange: { min: number; max: number }): Promise<Map<string, DayFacts>> {
  const [marks, rests, water, habitList, sleeps] = await Promise.all([
    // Só os dias com algum registro de cada tipo, numa consulta e numa linha por tipo.
    db.execute<{ fact: "workout" | "mobility" | "checkin" | "diary"; dates: string }>(sql`
      select fact, string_agg(to_char(date, 'YYYY-MM-DD'), ',') as dates from (
        select 'workout' as fact, date from workout_sessions where user_id = ${userId} and status = 'concluida' and date between ${start}::date and ${end}::date
        union select 'mobility', date from mobility_logs where user_id = ${userId} and date between ${start}::date and ${end}::date
        union select 'checkin', date from wellness_checkins where user_id = ${userId} and date between ${start}::date and ${end}::date
        union select 'diary', date from food_entries where user_id = ${userId} and date between ${start}::date and ${end}::date
      ) registros group by fact
    `),
    getRestDaysBetween(userId, start, end),
    getHydrationByDay(userId, start, end),
    getHabitsWithLogs(userId, start, end),
    getSleepLogs(userId, start, end),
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
  for (const { fact, dates } of marks.rows) for (const date of dates.split(",")) get(date)[fact] = true;
  for (const r of rests) get(r.date).rest = true;
  for (const [d, ml] of water) if (ml >= profile.hydrationGoalMl) get(d).water = true;
  for (const s of sleeps) {
    const f = get(s.date);
    f.sleepLogged = true;
    f.sleepOk = s.durationMin >= sleepRange.min * 60 && s.durationMin <= sleepRange.max * 60;
  }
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
  points: PointsSummary;
  level: Level;
  streak: number;
  days: Map<string, DayFacts>;
  start: string;
  achievements: Achievement[];
  challenges: Challenge[];
  missions: Mission[];
};

/** Tudo da gamificação para a pessoa, calculado na hora a partir dos registros (o nível vem dos pontos). */
export async function getGamification(userId: string, profile: Profile, today: string, sleepRange: { min: number; max: number }): Promise<Gamification> {
  const start = addDays(today, -(GAMIFICATION_DAYS - 1));
  const [totals, points, days, rests] = await Promise.all([
    getActivityTotals(userId, profile.hydrationGoalMl, today),
    getPoints(userId, profile, today),
    getDayFacts(userId, profile, start, today, sleepRange),
    getRestDaysBetween(userId, today, today),
  ]);
  const restDates = new Set(rests.map((r) => r.date));
  return {
    totals,
    points,
    level: points.level,
    streak: consistencyStreak(days, today),
    days,
    start,
    achievements: achievements(totals, days, start, today),
    challenges: weeklyChallenges(days, today),
    missions: dailyMissions(days.get(today) ?? EMPTY_DAY, { gymDay: isGymDay(profile, today, restDates), restDay: restDates.has(today) }),
  };
}
