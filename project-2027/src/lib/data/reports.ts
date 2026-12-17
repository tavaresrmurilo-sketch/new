import "server-only";
import { and, count, eq, gte, lte } from "drizzle-orm";
import { addDays, eachDay, startOfWeek, zonedToUtc } from "@/lib/dates";
import { db } from "@/lib/db";
import { exercises, referrals, workoutSessions, workoutSets, type Profile } from "@/lib/db/schema";
import { getDayFacts } from "@/lib/data/gamification";
import { getSleepLogs } from "@/lib/data/recovery";
import { getPeriodSummary, type PeriodSummary } from "@/lib/data/summary";
import { isActiveDay } from "@/lib/gamification/engine";
import { reportShareText, reportSuggestions, type ReportPeriod, type Suggestion } from "@/lib/reports";
import { estimatedOneRepMax } from "@/lib/training/progress";
import { parseStoredRecords, type WorkoutRecord } from "@/lib/training/records";

export type ExerciseEvolution = {
  exerciseId: string;
  name: string;
  sets: number;
  /** Maior carga numa série concluída (kg) e a força estimada (1RM) no período. */
  bestLoad: number | null;
  bestE1rm: number | null;
  prevBestLoad: number | null;
  prevBestE1rm: number | null;
};

export type PeriodReport = {
  period: ReportPeriod;
  current: PeriodSummary;
  previous: PeriodSummary;
  activeDays: number;
  prevActiveDays: number;
  exercises: ExerciseEvolution[];
  records: Array<WorkoutRecord & { date: string }>;
  invitesValidated: number;
  /** Treinos por semana (relatório mensal) e horas de sono por noite (semanal). */
  weekly: Array<{ weekStart: string; sessions: number }>;
  sleepByDay: Array<{ date: string; hours: number | null }>;
  suggestions: Suggestion[];
  shareText: string;
};

type SetRow = { exerciseId: string; name: string; reps: number | null; loadKg: number | null };

async function setsBetween(userId: string, start: string, end: string): Promise<SetRow[]> {
  return db
    .select({ exerciseId: workoutSets.exerciseId, name: exercises.name, reps: workoutSets.reps, loadKg: workoutSets.loadKg })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"), gte(workoutSessions.date, start), lte(workoutSessions.date, end), eq(workoutSets.completed, true)));
}

/** Evolução por exercício: os mais treinados no período, com a melhor marca e a do período anterior. */
export function exerciseEvolution(current: SetRow[], previous: SetRow[], limit = 8): ExerciseEvolution[] {
  const best = (rows: SetRow[]) => {
    const map = new Map<string, { name: string; sets: number; load: number | null; e1rm: number | null }>();
    for (const r of rows) {
      const entry = map.get(r.exerciseId) ?? { name: r.name, sets: 0, load: null, e1rm: null };
      entry.sets += 1;
      if (r.loadKg !== null && r.loadKg > 0) {
        entry.load = Math.max(entry.load ?? 0, r.loadKg);
        if (r.reps && r.reps > 0) entry.e1rm = Math.max(entry.e1rm ?? 0, estimatedOneRepMax(r.loadKg, r.reps));
      }
      map.set(r.exerciseId, entry);
    }
    return map;
  };
  const now = best(current);
  const before = best(previous);
  return [...now.entries()]
    .sort((a, b) => b[1].sets - a[1].sets || a[1].name.localeCompare(b[1].name, "pt-BR"))
    .slice(0, limit)
    .map(([exerciseId, e]) => ({
      exerciseId,
      name: e.name,
      sets: e.sets,
      bestLoad: e.load,
      bestE1rm: e.e1rm,
      prevBestLoad: before.get(exerciseId)?.load ?? null,
      prevBestE1rm: before.get(exerciseId)?.e1rm ?? null,
    }));
}

/** Relatório completo de uma semana ou de um mês (a mesma função serve a tela e o PDF). */
export async function getPeriodReport(userId: string, profile: Profile, period: ReportPeriod, sleepRef: { min: number; max: number }): Promise<PeriodReport> {
  const [current, previous, facts, prevFacts, curSets, prevSets, sessions, invites, sleeps] = await Promise.all([
    getPeriodSummary(userId, profile, period.start, period.end, period.cutoff, sleepRef),
    getPeriodSummary(userId, profile, period.prevStart, period.prevEnd, period.prevCutoff, sleepRef),
    getDayFacts(userId, profile, period.start, period.cutoff, sleepRef),
    getDayFacts(userId, profile, period.prevStart, period.prevCutoff, sleepRef),
    setsBetween(userId, period.start, period.cutoff),
    setsBetween(userId, period.prevStart, period.prevCutoff),
    db
      .select({ id: workoutSessions.id, date: workoutSessions.date, records: workoutSessions.records })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"), gte(workoutSessions.date, period.start), lte(workoutSessions.date, period.cutoff))),
    db
      .select({ n: count() })
      .from(referrals)
      .where(
        and(
          eq(referrals.referrerId, userId),
          eq(referrals.status, "valida"),
          gte(referrals.decidedAt, zonedToUtc(period.start, "00:00", profile.timezone)),
          lte(referrals.decidedAt, zonedToUtc(addDays(period.cutoff, 1), "00:00", profile.timezone)),
        ),
      ),
    period.kind === "semana" ? getSleepLogs(userId, period.start, period.end) : Promise.resolve([]),
  ]);

  const days = eachDay(period.start, period.cutoff);
  const activeDays = days.filter((d) => isActiveDay(facts.get(d))).length;
  const prevActiveDays = eachDay(period.prevStart, period.prevCutoff).filter((d) => isActiveDay(prevFacts.get(d))).length;
  const records = sessions
    .flatMap((s) => parseStoredRecords(s.records).map((r) => ({ ...r, date: s.date })))
    .sort((a, b) => a.date.localeCompare(b.date));

  const weekly: PeriodReport["weekly"] = [];
  if (period.kind === "mes") {
    const byWeek = new Map<string, number>();
    for (const s of sessions) byWeek.set(startOfWeek(s.date), (byWeek.get(startOfWeek(s.date)) ?? 0) + 1);
    for (let w = startOfWeek(period.start); w <= period.end; w = addDays(w, 7)) weekly.push({ weekStart: w, sessions: byWeek.get(w) ?? 0 });
  }
  const sleepMap = new Map(sleeps.map((s) => [s.date, s.durationMin]));
  const sleepByDay = period.kind === "semana" ? eachDay(period.start, period.end).map((d) => ({ date: d, hours: d <= period.cutoff && sleepMap.has(d) ? Math.round((sleepMap.get(d)! / 60) * 10) / 10 : null })) : [];

  return {
    period,
    current,
    previous,
    activeDays,
    prevActiveDays,
    exercises: exerciseEvolution(curSets, prevSets),
    records,
    invitesValidated: invites[0]?.n ?? 0,
    weekly,
    sleepByDay,
    suggestions: reportSuggestions({ kind: period.kind, ...current }),
    shareText: reportShareText({ kind: period.kind, label: period.label, sessionsDone: current.sessionsDone, records: records.length, activeDays }),
  };
}

export type { SetRow };
