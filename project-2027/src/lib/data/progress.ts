import "server-only";
import { addDays, eachDay, formatDayMonth, startOfWeek, weekdayOf, zonedNow } from "@/lib/dates";
import type { Profile } from "@/lib/db/schema";
import { getRestDaysBetween, isGymDay } from "./agenda";
import { getHabitsWithLogs } from "./habits";
import { getHydrationByDay, getSleepLogs } from "./recovery";
import { getSessionsBetween } from "./training";

/**
 * Evolução individual: constância semana a semana, calculada só com os registros da própria
 * pessoa (treinos, hábitos, hidratação e sono). Cinco consultas para o período inteiro.
 */

export type WeekProgress = {
  weekStart: string;
  label: string;
  elapsedDays: number;
  sessionsDone: number;
  sessionsPlanned: number;
  trainingMinutes: number;
  /** % de hábitos cumpridos nos dias-alvo (null sem hábitos no período). */
  habitsRate: number | null;
  /** % dos dias da semana (até hoje) em que a meta de água foi atingida. */
  hydrationRate: number | null;
  sleepAvgMin: number | null;
};

export type ProgressOverview = {
  weeks: WeekProgress[];
  /** Semanas do período com pelo menos um treino concluído. */
  activeWeeks: number;
  /** Semanas seguidas com treino, contando da atual (ou da anterior, se a atual ainda não teve). */
  weekStreak: number;
  totals: { sessions: number; minutes: number };
};

const round = (v: number) => Math.round(v);

export async function getProgressOverview(userId: string, profile: Profile, today: string, weekCount = 8): Promise<ProgressOverview> {
  const currentWeek = startOfWeek(today);
  const start = addDays(currentWeek, -7 * (weekCount - 1));
  const [sessions, rests, habitList, hydration, sleeps] = await Promise.all([
    getSessionsBetween(userId, start, today),
    getRestDaysBetween(userId, start, addDays(currentWeek, 6)),
    getHabitsWithLogs(userId, start, today),
    getHydrationByDay(userId, start, today),
    getSleepLogs(userId, start, today),
  ]);
  const restDates = new Set(rests.map((r) => r.date));
  const habits = habitList.map((h) => ({
    targetDays: h.targetDays,
    since: zonedNow(profile.timezone, h.createdAt).date,
    done: new Set(h.doneDates),
  }));

  const weeks: WeekProgress[] = [];
  for (let i = 0; i < weekCount; i++) {
    const weekStart = addDays(start, i * 7);
    const weekEnd = addDays(weekStart, 6);
    const lastDay = weekEnd < today ? weekEnd : today;
    const elapsed = eachDay(weekStart, lastDay);
    const inWeek = (date: string) => date >= weekStart && date <= weekEnd;

    const weekSessions = sessions.filter((s) => inWeek(s.date));
    const trainingMinutes = weekSessions.reduce((acc, s) => {
      if (!s.finishedAt) return acc;
      const min = Math.round((s.finishedAt.getTime() - s.startedAt.getTime()) / 60_000);
      return acc + (min > 0 && min < 360 ? min : 0);
    }, 0);

    let habitsDone = 0;
    let habitsTarget = 0;
    for (const h of habits) {
      for (const d of elapsed) {
        if (d < h.since || !h.targetDays.includes(weekdayOf(d))) continue;
        habitsTarget++;
        if (h.done.has(d)) habitsDone++;
      }
    }

    const daysOnGoal = elapsed.filter((d) => (hydration.get(d) ?? 0) >= profile.hydrationGoalMl).length;
    const weekSleeps = sleeps.filter((s) => inWeek(s.date)).map((s) => s.durationMin);

    weeks.push({
      weekStart,
      label: formatDayMonth(weekStart),
      elapsedDays: elapsed.length,
      sessionsDone: weekSessions.length,
      sessionsPlanned: eachDay(weekStart, weekEnd).filter((d) => isGymDay(profile, d, restDates)).length,
      trainingMinutes,
      habitsRate: habitsTarget > 0 ? round((habitsDone / habitsTarget) * 100) : null,
      hydrationRate: elapsed.length > 0 ? round((daysOnGoal / elapsed.length) * 100) : null,
      sleepAvgMin: weekSleeps.length > 0 ? round(weekSleeps.reduce((a, b) => a + b, 0) / weekSleeps.length) : null,
    });
  }

  let weekStreak = 0;
  const reversed = [...weeks].reverse();
  const from = reversed[0] && reversed[0].sessionsDone === 0 ? 1 : 0;
  for (let i = from; i < reversed.length && reversed[i]!.sessionsDone > 0; i++) weekStreak++;

  return {
    weeks,
    activeWeeks: weeks.filter((w) => w.sessionsDone > 0).length,
    weekStreak,
    totals: { sessions: sessions.length, minutes: weeks.reduce((a, w) => a + w.trainingMinutes, 0) },
  };
}
