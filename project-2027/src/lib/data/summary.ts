import "server-only";
import { and, eq, gte, lte } from "drizzle-orm";
import { addDays, diffDays, eachDay, startOfWeek, zonedToUtc } from "@/lib/dates";
import { db } from "@/lib/db";
import { tasks, type Profile } from "@/lib/db/schema";
import { computeReadiness } from "@/lib/recovery/readiness";
import { getRestDaysBetween, isGymDay } from "./agenda";
import { batchedByRange } from "./batch";
import { getHabitsWithLogs, habitCompletion } from "./habits";
import { getCheckinsBetween, getHydrationByDay, getMobilityLogs, getSleepLogs } from "./recovery";
import { getJournalBetween } from "./sports";
import { getSessionsBetween } from "./training";

export type WeeklySummary = {
  weekStart: string;
  weekEnd: string;
  elapsedDays: number;
  complete: boolean;
  sessionsDone: number;
  sessionsPlanned: number;
  /** Dos planejados, os que já deviam ter acontecido (num período em andamento, sem contar os dias que ainda vêm). */
  sessionsDue: number;
  setsDone: number;
  volumeKg: number;
  trainingMinutes: number;
  avgEffort: number | null;
  sleepAvgMin: number | null;
  nightsLogged: number;
  nightsInRange: number;
  hydrationAvgMl: number | null;
  hydrationDaysLogged: number;
  hydrationDaysOnGoal: number;
  readinessAvg: number | null;
  checkins: number;
  painDays: number;
  habitsDone: number;
  habitsTarget: number;
  tasksCompleted: number;
  journalEntries: number;
  mobilityMinutes: number;
  restDays: number;
};

function avg(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

/** Conclusões de tarefas entre dois instantes (ISO, UTC): a semana atual e a anterior saem na mesma consulta. */
const completionsByInstant = batchedByRange(
  async (userId: string, start: string, end: string) => {
    const rows = await db
      .select({ at: tasks.completedAt })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), gte(tasks.completedAt, new Date(start)), lte(tasks.completedAt, new Date(end))));
    return rows.map((r) => r.at!.toISOString());
  },
  (at) => at,
);

/** Resumo de qualquer período (semana ou mês): os mesmos números, de `weekStart` a `weekEnd`. */
export type PeriodSummary = WeeklySummary;

/**
 * Resumo de uma semana (segunda a domingo) calculado só com os registros da pessoa.
 * `cutoff` limita os dados considerados (ex.: hoje, ou o mesmo dia da semana passada para comparar).
 * `sleepRef` é a faixa de sono recomendada para a idade (horas).
 */
export async function getWeeklySummary(
  userId: string,
  profile: Profile,
  anyDayInWeek: string,
  cutoff: string,
  sleepRef: { min: number; max: number } = { min: 7, max: 9 },
): Promise<WeeklySummary> {
  const weekStart = startOfWeek(anyDayInWeek);
  return getPeriodSummary(userId, profile, weekStart, addDays(weekStart, 6), cutoff, sleepRef);
}

/**
 * Resumo de um período qualquer (relatório mensal usa o mês inteiro), com as mesmas regras da semana.
 * `since`: primeiro dia de uso do app; dias anteriores não contam como treino planejado.
 */
export async function getPeriodSummary(
  userId: string,
  profile: Profile,
  weekStart: string,
  weekEnd: string,
  cutoff: string,
  sleepRef: { min: number; max: number } = { min: 7, max: 9 },
  since?: string,
): Promise<PeriodSummary> {
  const lastDay = cutoff < weekEnd ? cutoff : weekEnd;
  const elapsed = lastDay < weekStart ? [] : eachDay(weekStart, lastDay);
  const dataEnd = lastDay < weekStart ? addDays(weekStart, -1) : lastDay;

  const [sessions, rests, sleeps, hydration, checkins, habitList, journal, mobility, completions] = await Promise.all([
    getSessionsBetween(userId, weekStart, dataEnd),
    getRestDaysBetween(userId, weekStart, weekEnd),
    getSleepLogs(userId, weekStart, dataEnd),
    getHydrationByDay(userId, weekStart, dataEnd),
    getCheckinsBetween(userId, weekStart, dataEnd),
    getHabitsWithLogs(userId, weekStart, dataEnd),
    getJournalBetween(userId, weekStart, dataEnd),
    getMobilityLogs(userId, weekStart, dataEnd),
    completionsByInstant(userId, zonedToUtc(weekStart, "00:00", profile.timezone).toISOString(), zonedToUtc(addDays(dataEnd, 1), "00:00", profile.timezone).toISOString()),
  ]);

  const restDates = new Set(rests.map((r) => r.date));
  const weekDays = eachDay(weekStart, weekEnd);
  const planned = weekDays.filter((d) => (!since || d >= since) && isGymDay(profile, d, restDates));

  const trainingMinutes = sessions.reduce((a, s) => {
    if (!s.finishedAt) return a;
    const min = Math.round((s.finishedAt.getTime() - s.startedAt.getTime()) / 60000);
    return a + (min > 0 && min < 360 ? min : 0);
  }, 0);

  const sleepMinutes = sleeps.map((s) => s.durationMin);
  const hydrationValues = [...hydration.values()];
  const sleepByDate = new Map(sleeps.map((s) => [s.date, s]));
  const readinessScores = checkins
    .map((c) => {
      const sleep = sleepByDate.get(c.date);
      return computeReadiness({ ...c, sleepMinutes: sleep?.durationMin, sleepQuality: sleep?.quality, sleepMinHours: sleepRef.min }).score;
    })
    .filter((s): s is number => s !== null);
  const habits = habitCompletion(habitList, elapsed, profile.timezone);
  const efforts = sessions.map((s) => s.perceivedEffort).filter((e): e is number => e !== null);

  return {
    weekStart,
    weekEnd,
    elapsedDays: elapsed.length,
    complete: cutoff > weekEnd,
    sessionsDone: sessions.length,
    sessionsPlanned: planned.length,
    sessionsDue: planned.filter((d) => d <= lastDay).length,
    setsDone: sessions.reduce((a, s) => a + s.summary.completedSets, 0),
    volumeKg: sessions.reduce((a, s) => a + s.summary.volumeKg, 0),
    trainingMinutes,
    avgEffort: avg(efforts),
    sleepAvgMin: avg(sleepMinutes),
    nightsLogged: sleeps.length,
    nightsInRange: sleepMinutes.filter((m) => m >= sleepRef.min * 60 && m <= sleepRef.max * 60).length,
    hydrationAvgMl: avg(hydrationValues),
    hydrationDaysLogged: hydrationValues.length,
    hydrationDaysOnGoal: hydrationValues.filter((v) => v >= profile.hydrationGoalMl).length,
    readinessAvg: avg(readinessScores),
    checkins: checkins.length,
    painDays: checkins.filter((c) => c.pain).length,
    habitsDone: habits.done,
    habitsTarget: habits.target,
    tasksCompleted: completions.length,
    journalEntries: journal.length,
    mobilityMinutes: mobility.reduce((a, m) => a + m.durationMin, 0),
    restDays: rests.length,
  };
}

export function prepDayInfo(profile: Profile, today: string): { dayNumber: number | null; daysToStart: number | null; daysToReturn: number | null; progress: number | null } {
  const sinceStart = diffDays(profile.prepStartDate, today);
  const daysToReturn = profile.returnDate ? diffDays(today, profile.returnDate) : null;
  const total = profile.returnDate ? diffDays(profile.prepStartDate, profile.returnDate) : null;
  return {
    dayNumber: sinceStart >= 0 ? sinceStart + 1 : null,
    daysToStart: sinceStart < 0 ? -sinceStart : null,
    daysToReturn,
    progress: total && total > 0 ? Math.max(0, Math.min(1, sinceStart / total)) : null,
  };
}
