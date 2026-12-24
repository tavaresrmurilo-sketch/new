import "server-only";
import { and, count, eq, gte, lte, min } from "drizzle-orm";
import { getRestDaysBetween, isGymDay } from "@/lib/data/agenda";
import { getExerciseDays } from "@/lib/data/evolution";
import { getDayFacts } from "@/lib/data/gamification";
import { getSleepLogs } from "@/lib/data/recovery";
import { getPeriodSummary, type PeriodSummary } from "@/lib/data/summary";
import { addDays, eachDay, zonedNow, zonedToUtc } from "@/lib/dates";
import { db } from "@/lib/db";
import { referrals, users, workoutSessions, type Profile } from "@/lib/db/schema";
import { isActiveDay } from "@/lib/gamification/engine";
import { reportShareText, reportSuggestions, type ReportPeriod, type Suggestion } from "@/lib/reports";
import {
  bucketsOf,
  byWeekday,
  changesBetween,
  changesWithin,
  completionRate,
  performanceIndex,
  trainingByBucket,
  trendsOf,
  type Change,
  type ExerciseTrend,
  type TrainingBucket,
} from "@/lib/training/evolution";
import { parseStoredRecords, type WorkoutRecord } from "@/lib/training/records";

export type ExerciseEvolution = {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  /** Maior carga numa série concluída (kg) e a força estimada (1RM) no período. */
  bestLoad: number | null;
  bestE1rm: number | null;
  prevBestLoad: number | null;
  prevBestE1rm: number | null;
};

export type PeriodReport = {
  period: ReportPeriod;
  /** Primeiro dia de uso do app: nada antes dele conta como falta. */
  since: string;
  /** Dias do período já vividos no app (denominador das médias). */
  daysUsed: number;
  /** O período anterior já existia para esta pessoa? Sem isso, não há com o que comparar. */
  comparable: boolean;
  current: PeriodSummary;
  previous: PeriodSummary;
  repsDone: number;
  prevRepsDone: number;
  /** Séries feitas do total previsto nos treinos concluídos (%). */
  completion: number | null;
  activeDays: number;
  prevActiveDays: number;
  exercises: ExerciseEvolution[];
  /** Treinos, repetições e volume por dia, semana ou mês (os que ainda não chegaram vêm com `sessions` null). */
  training: Array<Omit<TrainingBucket, "sessions"> & { sessions: number | null }>;
  /** Na semana: cada dia, com o treino previsto e o feito. */
  days: Array<{ date: string; planned: boolean; done: boolean; rest: boolean }>;
  weekdays: number[];
  trends: ExerciseTrend[];
  /** Desempenho médio em cada pedaço do período (100 = começo) e a mudança de cada exercício. */
  performance: Array<number | null>;
  changes: Change[];
  changesFrom: "periodo-anterior" | "comeco-do-periodo";
  records: Array<WorkoutRecord & { date: string }>;
  invitesValidated: number;
  sleepByDay: Array<{ date: string; hours: number | null }>;
  suggestions: Suggestion[];
  shareText: string;
};

const most = (values: number[]) => (values.length ? Math.max(...values) : null);

/** Os exercícios mais treinados no período, com a melhor marca e a do período anterior. */
export function exerciseEvolution(current: ExerciseTrend[], previous: ExerciseTrend[], limit = 8): ExerciseEvolution[] {
  const before = new Map(previous.map((t) => [t.exerciseId, t]));
  const loadOf = (t?: ExerciseTrend) => most(t?.loads.map((l) => l.value) ?? []);
  const forceOf = (t?: ExerciseTrend) => (t?.kind === "forca" ? most(t.marks.map((m) => m.value)) : null);
  return current.slice(0, limit).map((t) => ({
    exerciseId: t.exerciseId,
    name: t.name,
    sets: t.sets,
    reps: t.reps,
    bestLoad: loadOf(t),
    bestE1rm: forceOf(t),
    prevBestLoad: loadOf(before.get(t.exerciseId)),
    prevBestE1rm: forceOf(before.get(t.exerciseId)),
  }));
}

/** Dia em que a pessoa começou no app: o cadastro ou, se houver, um treino registrado antes dele. */
export async function firstDay(userId: string, timezone: string, today: string): Promise<string> {
  const [[user], [first]] = await Promise.all([
    db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, userId)).limit(1),
    db.select({ date: min(workoutSessions.date) }).from(workoutSessions).where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"))),
  ]);
  const joined = user ? zonedNow(timezone, user.createdAt).date : today;
  return first?.date && first.date < joined ? first.date : joined;
}

/** Relatório completo de um período (a mesma função serve a tela e o PDF). */
export async function getPeriodReport(userId: string, profile: Profile, period: ReportPeriod, sleepRef: { min: number; max: number }): Promise<PeriodReport> {
  const since = await firstDay(userId, profile.timezone, period.cutoff);
  const [current, previous, facts, prevFacts, rows, prevRows, sessions, invites, sleeps, rests] = await Promise.all([
    getPeriodSummary(userId, profile, period.start, period.end, period.cutoff, sleepRef, since),
    getPeriodSummary(userId, profile, period.prevStart, period.prevEnd, period.prevCutoff, sleepRef, since),
    getDayFacts(userId, profile, period.start, period.cutoff, sleepRef),
    getDayFacts(userId, profile, period.prevStart, period.prevCutoff, sleepRef),
    getExerciseDays(userId, period.start, period.cutoff),
    getExerciseDays(userId, period.prevStart, period.prevEnd),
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
    getRestDaysBetween(userId, period.start, period.end),
  ]);

  const activeIn = (from: string, to: string, list: typeof facts) => eachDay(from, to).filter((d) => isActiveDay(list.get(d))).length;
  const activeDays = activeIn(period.start, period.cutoff, facts);
  const records = sessions
    .flatMap((s) => parseStoredRecords(s.records).map((r) => ({ ...r, date: s.date })))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Nos períodos longos, os gráficos começam no começo da pessoa no app (meses vazios de antes dele não
  // dizem nada), com pelo menos os 6 últimos pedaços.
  const frame = bucketsOf(period.start, period.end, period.bucket);
  const joinedAt = frame.findIndex((b) => b.end >= since);
  const buckets = period.bucket === "dia" || period.kind === "mes" ? frame : frame.slice(Math.min(joinedAt < 0 ? 0 : joinedAt, frame.length - 6));
  const training = trainingByBucket(rows, sessions, buckets).map((b) => (b.start > period.cutoff ? { ...b, sessions: null } : b));
  // Quantidades (treinos, repetições) comparam os mesmos dias; a melhor marca compara com o período anterior inteiro.
  const [trends, before] = [trendsOf(rows), trendsOf(prevRows)];

  const restDates = new Set(rests.map((r) => r.date));
  const trained = new Set(sessions.map((s) => s.date));
  const sleepMap = new Map(sleeps.map((s) => [s.date, s.durationMin]));
  const week = period.kind === "semana" ? eachDay(period.start, period.end) : [];

  return {
    period,
    since,
    daysUsed: since > period.cutoff ? 0 : eachDay(since > period.start ? since : period.start, period.cutoff).length,
    comparable: since <= period.prevCutoff,
    current,
    previous,
    repsDone: rows.reduce((a, r) => a + r.reps, 0),
    prevRepsDone: prevRows.reduce((a, r) => a + (r.date <= period.prevCutoff ? r.reps : 0), 0),
    completion: completionRate(rows),
    activeDays,
    prevActiveDays: activeIn(period.prevStart, period.prevCutoff, prevFacts),
    exercises: exerciseEvolution(trends, before),
    training,
    days: week.map((date) => ({ date, planned: date >= since && isGymDay(profile, date, restDates), done: trained.has(date), rest: restDates.has(date) })),
    weekdays: byWeekday(sessions),
    trends,
    performance: performanceIndex(trends, buckets),
    changes: period.kind === "semana" ? changesBetween(trends, before) : changesWithin(trends),
    changesFrom: period.kind === "semana" ? "periodo-anterior" : "comeco-do-periodo",
    records,
    invitesValidated: invites[0]?.n ?? 0,
    sleepByDay: week.map((date) => ({ date, hours: date <= period.cutoff && sleepMap.has(date) ? Math.round((sleepMap.get(date)! / 60) * 10) / 10 : null })),
    suggestions: reportSuggestions({ kind: period.kind, ...current }),
    shareText: reportShareText({ kind: period.kind, label: period.label, sessionsDone: current.sessionsDone, records: records.length, activeDays }),
  };
}
