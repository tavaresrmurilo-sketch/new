import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { batchedByRange } from "./batch";
import {
  exercises,
  workoutPlanExercises,
  workoutPlans,
  workoutSessions,
  workoutSets,
  type Exercise,
  type WorkoutPlan,
  type WorkoutPlanExercise,
  type WorkoutSession,
  type WorkoutSet,
} from "@/lib/db/schema";
import { bestSet, estimatedOneRepMax, summarizeSets, type SessionSummary } from "@/lib/training/progress";
import type { HistorySession as ProgressionSession } from "@/lib/training/progression";
import type { PreviousBest } from "@/lib/training/records";

export type PlanItemView = WorkoutPlanExercise & { exercise: Pick<Exercise, "id" | "name" | "muscleGroup" | "equipment" | "measure"> };
export type PlanView = WorkoutPlan & { items: PlanItemView[] };

const exerciseCols = {
  id: exercises.id,
  name: exercises.name,
  muscleGroup: exercises.muscleGroup,
  equipment: exercises.equipment,
  measure: exercises.measure,
};

export async function getPlansWithItems(userId: string, onlyActive = false): Promise<PlanView[]> {
  const plans = await db
    .select()
    .from(workoutPlans)
    .where(onlyActive ? and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)) : eq(workoutPlans.userId, userId))
    .orderBy(asc(workoutPlans.sortOrder), asc(workoutPlans.createdAt));
  if (plans.length === 0) return [];
  const items = await db
    .select({ item: workoutPlanExercises, exercise: exerciseCols })
    .from(workoutPlanExercises)
    .innerJoin(exercises, eq(exercises.id, workoutPlanExercises.exerciseId))
    .where(inArray(workoutPlanExercises.planId, plans.map((p) => p.id)))
    .orderBy(asc(workoutPlanExercises.position));
  return plans.map((p) => ({
    ...p,
    items: items.filter((i) => i.item.planId === p.id).map((i) => ({ ...i.item, exercise: i.exercise })),
  }));
}

export async function getPlan(userId: string, planId: string): Promise<PlanView | null> {
  const [plan] = await db
    .select()
    .from(workoutPlans)
    .where(and(eq(workoutPlans.id, planId), eq(workoutPlans.userId, userId)))
    .limit(1);
  if (!plan) return null;
  const items = await db
    .select({ item: workoutPlanExercises, exercise: exerciseCols })
    .from(workoutPlanExercises)
    .innerJoin(exercises, eq(exercises.id, workoutPlanExercises.exerciseId))
    .where(eq(workoutPlanExercises.planId, plan.id))
    .orderBy(asc(workoutPlanExercises.position));
  return { ...plan, items: items.map((i) => ({ ...i.item, exercise: i.exercise })) };
}

export async function getExerciseOptions(userId: string): Promise<Exercise[]> {
  return db
    .select()
    .from(exercises)
    .where(and(or(isNull(exercises.userId), eq(exercises.userId, userId)), isNull(exercises.archivedAt)))
    .orderBy(asc(exercises.muscleGroup), asc(exercises.name));
}

export async function getExercise(userId: string, id: string): Promise<Exercise | null> {
  const [row] = await db
    .select()
    .from(exercises)
    .where(and(eq(exercises.id, id), or(isNull(exercises.userId), eq(exercises.userId, userId))))
    .limit(1);
  return row ?? null;
}

export async function getActiveSession(userId: string): Promise<WorkoutSession | null> {
  const [row] = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "em_andamento")))
    .orderBy(desc(workoutSessions.startedAt))
    .limit(1);
  return row ?? null;
}

export type SetView = WorkoutSet & { exercise: Pick<Exercise, "id" | "name" | "muscleGroup" | "equipment" | "measure"> };
export type SessionDetail = WorkoutSession & { sets: SetView[]; summary: SessionSummary };

export async function getSessionDetail(userId: string, sessionId: string): Promise<SessionDetail | null> {
  const [session] = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.userId, userId)))
    .limit(1);
  if (!session) return null;
  const rows = await db
    .select({ set: workoutSets, exercise: exerciseCols })
    .from(workoutSets)
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(eq(workoutSets.sessionId, session.id))
    .orderBy(asc(workoutSets.position), asc(workoutSets.setNumber));
  const sets = rows.map((r) => ({ ...r.set, exercise: r.exercise }));
  return { ...session, sets, summary: summarizeSets(sets) };
}

/** Treino concluído anterior da mesma ficha (para comparar no resumo). */
export async function getPreviousPlanSession(userId: string, planId: string, before: Date): Promise<{ id: string; date: string; durationSec: number | null; summary: SessionSummary } | null> {
  const [prev] = await db
    .select({ id: workoutSessions.id, date: workoutSessions.date, durationSec: workoutSessions.durationSec })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.planId, planId), eq(workoutSessions.status, "concluida"), lt(workoutSessions.startedAt, before)))
    .orderBy(desc(workoutSessions.startedAt))
    .limit(1);
  if (!prev) return null;
  const sets = await db
    .select({ exerciseId: workoutSets.exerciseId, reps: workoutSets.reps, loadKg: workoutSets.loadKg, durationSec: workoutSets.durationSec, completed: workoutSets.completed })
    .from(workoutSets)
    .where(eq(workoutSets.sessionId, prev.id));
  return { ...prev, summary: summarizeSets(sets) };
}

export type SessionListItem = WorkoutSession & { summary: SessionSummary };

// Treinos concluídos por período: consultas do mesmo instante da renderização viram uma só.
const doneSessionsByRange = batchedByRange((userId: string, start: string, end: string) => loadSessionsBetween(userId, start, end, true), (row) => row.date);

export async function getSessionsBetween(userId: string, start: string, end: string, onlyDone = true): Promise<SessionListItem[]> {
  return onlyDone ? doneSessionsByRange(userId, start, end) : loadSessionsBetween(userId, start, end, false);
}

async function loadSessionsBetween(userId: string, start: string, end: string, onlyDone: boolean): Promise<SessionListItem[]> {
  const sessions = await db
    .select()
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, userId),
        gte(workoutSessions.date, start),
        lte(workoutSessions.date, end),
        onlyDone ? eq(workoutSessions.status, "concluida") : undefined,
      ),
    )
    .orderBy(desc(workoutSessions.date), desc(workoutSessions.startedAt));
  if (sessions.length === 0) return [];
  const sets = await db
    .select()
    .from(workoutSets)
    .where(inArray(workoutSets.sessionId, sessions.map((s) => s.id)));
  return sessions.map((s) => ({ ...s, summary: summarizeSets(sets.filter((x) => x.sessionId === s.id)) }));
}

export async function getRecentSessions(userId: string, limit = 20): Promise<SessionListItem[]> {
  const sessions = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida")))
    .orderBy(desc(workoutSessions.date), desc(workoutSessions.startedAt))
    .limit(limit);
  if (sessions.length === 0) return [];
  const sets = await db.select().from(workoutSets).where(inArray(workoutSets.sessionId, sessions.map((s) => s.id)));
  return sessions.map((s) => ({ ...s, summary: summarizeSets(sets.filter((x) => x.sessionId === s.id)) }));
}

/** Última carga e repetições usadas em cada exercício (para sugerir a mesma carga na próxima vez). */
export async function getLastPerformance(userId: string, exerciseIds: string[]): Promise<Map<string, { loadKg: number | null; reps: number | null; date: string }>> {
  const out = new Map<string, { loadKg: number | null; reps: number | null; date: string }>();
  if (exerciseIds.length === 0) return out;
  const rows = await db
    .select({ exerciseId: workoutSets.exerciseId, loadKg: workoutSets.loadKg, reps: workoutSets.reps, date: workoutSessions.date, completedAt: workoutSets.completedAt })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, "concluida"),
        eq(workoutSets.completed, true),
        inArray(workoutSets.exerciseId, exerciseIds),
      ),
    )
    .orderBy(desc(workoutSessions.date), desc(workoutSets.completedAt));
  for (const r of rows) if (!out.has(r.exerciseId)) out.set(r.exerciseId, { loadKg: r.loadKg, reps: r.reps, date: r.date });
  return out;
}

export type ExerciseHistoryPoint = { date: string; sessionId: string; bestLoad: number; bestReps: number; e1rm: number; volume: number; sets: number };

export async function getExerciseHistory(userId: string, exerciseId: string): Promise<ExerciseHistoryPoint[]> {
  const rows = await db
    .select({ sessionId: workoutSessions.id, date: workoutSessions.date, set: workoutSets })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, "concluida"),
        eq(workoutSets.exerciseId, exerciseId),
        eq(workoutSets.completed, true),
      ),
    )
    .orderBy(asc(workoutSessions.date));
  const bySession = new Map<string, { date: string; sets: WorkoutSet[] }>();
  for (const r of rows) {
    const entry = bySession.get(r.sessionId) ?? { date: r.date, sets: [] };
    entry.sets.push(r.set);
    bySession.set(r.sessionId, entry);
  }
  const points: ExerciseHistoryPoint[] = [];
  for (const [sessionId, { date, sets }] of bySession) {
    const best = bestSet(sets);
    const summary = summarizeSets(sets);
    points.push({
      date,
      sessionId,
      bestLoad: best?.loadKg ?? 0,
      bestReps: best?.reps ?? Math.max(0, ...sets.map((s) => s.reps ?? 0)),
      e1rm: best?.e1rm ?? 0,
      volume: summary.volumeKg,
      sets: summary.completedSets,
    });
  }
  return points;
}

/** Exercícios que já têm séries concluídas (para a tela de evolução). */
export async function getLoggedExercises(userId: string): Promise<Array<{ id: string; name: string; muscleGroup: string; sessions: number }>> {
  const rows = await db
    .select({
      id: exercises.id,
      name: exercises.name,
      muscleGroup: exercises.muscleGroup,
      sessions: sql<number>`count(distinct ${workoutSessions.id})`.mapWith(Number),
    })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"), eq(workoutSets.completed, true)))
    .groupBy(exercises.id, exercises.name, exercises.muscleGroup)
    .orderBy(desc(sql`count(distinct ${workoutSessions.id})`), asc(exercises.name));
  return rows;
}

/** Recordes de força: melhor 1RM estimado e maior carga por exercício. */
export async function getStrengthBests(userId: string): Promise<Array<{ exerciseId: string; name: string; bestLoad: number; reps: number; e1rm: number; date: string }>> {
  const rows = await db
    .select({ exerciseId: workoutSets.exerciseId, name: exercises.name, loadKg: workoutSets.loadKg, reps: workoutSets.reps, date: workoutSessions.date })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"), eq(workoutSets.completed, true)));
  const best = new Map<string, { exerciseId: string; name: string; bestLoad: number; reps: number; e1rm: number; date: string }>();
  for (const r of rows) {
    if (!r.loadKg || !r.reps) continue;
    const e1rm = estimatedOneRepMax(r.loadKg, r.reps);
    const current = best.get(r.exerciseId);
    if (!current || e1rm > current.e1rm) best.set(r.exerciseId, { exerciseId: r.exerciseId, name: r.name, bestLoad: r.loadKg, reps: r.reps, e1rm, date: r.date });
  }
  return [...best.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function getExercisesByIds(userId: string, ids: string[]): Promise<Exercise[]> {
  if (ids.length === 0) return [];
  return db
    .select()
    .from(exercises)
    .where(and(inArray(exercises.id, ids), or(isNull(exercises.userId), eq(exercises.userId, userId))));
}

export type HistoryExercise = {
  exerciseId: string;
  name: string;
  measure: string;
  sets: Array<{ setNumber: number; reps: number | null; loadKg: number | null; durationSec: number | null }>;
};
export type HistorySession = SessionListItem & { exercises: HistoryExercise[] };

/** Treinos concluídos no período, com as séries feitas agrupadas por exercício. */
export async function getHistory(userId: string, start: string, end: string): Promise<HistorySession[]> {
  const sessions = await getSessionsBetween(userId, start, end, true);
  if (sessions.length === 0) return [];
  const rows = await db
    .select({ set: workoutSets, name: exercises.name, measure: exercises.measure })
    .from(workoutSets)
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(inArray(workoutSets.sessionId, sessions.map((s) => s.id)), eq(workoutSets.completed, true)))
    .orderBy(asc(workoutSets.position), asc(workoutSets.setNumber));
  return sessions.map((session) => {
    const groups: HistoryExercise[] = [];
    const byKey = new Map<string, HistoryExercise>();
    for (const r of rows) {
      if (r.set.sessionId !== session.id) continue;
      const key = `${r.set.position}:${r.set.exerciseId}`;
      let g = byKey.get(key);
      if (!g) {
        g = { exerciseId: r.set.exerciseId, name: r.name, measure: r.measure, sets: [] };
        byKey.set(key, g);
        groups.push(g);
      }
      g.sets.push({ setNumber: r.set.setNumber, reps: r.set.reps, loadKg: r.set.loadKg, durationSec: r.set.durationSec });
    }
    return { ...session, exercises: groups };
  });
}

/**
 * As últimas `perExercise` sessões concluídas de cada exercício, com as séries feitas (da mais
 * recente para a mais antiga) — base das sugestões de progressão. Uma consulta só, com janela
 * por exercício, para não carregar o histórico inteiro. `before`: só treinos iniciados antes.
 */
export async function getRecentExerciseSessions(userId: string, exerciseIds: string[], perExercise = 2, before?: Date): Promise<Map<string, ProgressionSession[]>> {
  const out = new Map<string, ProgressionSession[]>();
  if (exerciseIds.length === 0) return out;
  const ids = sql.join(
    exerciseIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const result = await db.execute<{
    exercise_id: string;
    session_id: string;
    date: string;
    effort: number | null;
    reps: number | null;
    load_kg: number | null;
    duration_sec: number | null;
  }>(sql`
    select t.exercise_id, t.session_id, t.date::text as date, t.effort, t.reps, t.load_kg, t.duration_sec
    from (
      select s.exercise_id, s.session_id, ws.date, ws.perceived_effort as effort, s.reps, s.load_kg, s.duration_sec, s.set_number, ws.started_at,
        dense_rank() over (partition by s.exercise_id order by ws.date desc, ws.started_at desc, ws.id desc) as rk
      from ${workoutSets} s
      join ${workoutSessions} ws on ws.id = s.session_id
      where ws.user_id = ${userId} and ws.status = 'concluida' and s.completed = true and s.exercise_id in (${ids})${before ? sql` and ws.started_at < ${before.toISOString()}::timestamptz` : sql``}
    ) t
    where t.rk <= ${perExercise}
    order by t.exercise_id, t.rk, t.set_number
  `);
  const bySession = new Map<string, ProgressionSession>();
  for (const r of result.rows) {
    const key = `${r.exercise_id}:${r.session_id}`;
    let session = bySession.get(key);
    if (!session) {
      session = { date: r.date, effort: r.effort === null ? null : Number(r.effort), sets: [] };
      bySession.set(key, session);
      out.set(r.exercise_id, [...(out.get(r.exercise_id) ?? []), session]);
    }
    session.sets.push({
      reps: r.reps === null ? null : Number(r.reps),
      loadKg: r.load_kg === null ? null : Number(r.load_kg),
      durationSec: r.duration_sec === null ? null : Number(r.duration_sec),
    });
  }
  return out;
}

/** Melhores marcas de cada exercício em todos os treinos concluídos, exceto `excludeSessionId`. */
export async function getPreviousBests(userId: string, exerciseIds: string[], excludeSessionId: string): Promise<Map<string, PreviousBest>> {
  const out = new Map<string, PreviousBest>();
  if (exerciseIds.length === 0) return out;
  const rows = await db
    .select({
      exerciseId: workoutSets.exerciseId,
      maxLoad: sql<number | null>`max(${workoutSets.loadKg}) filter (where ${workoutSets.reps} >= 1 and ${workoutSets.loadKg} > 0)`,
      maxBodyweightReps: sql<number | null>`max(${workoutSets.reps}) filter (where coalesce(${workoutSets.loadKg}, 0) = 0)`,
      maxDuration: sql<number | null>`max(${workoutSets.durationSec})`,
    })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, "concluida"),
        eq(workoutSets.completed, true),
        inArray(workoutSets.exerciseId, exerciseIds),
        sql`${workoutSessions.id} <> ${excludeSessionId}`,
      ),
    )
    .groupBy(workoutSets.exerciseId);
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  for (const r of rows) out.set(r.exerciseId, { maxLoad: num(r.maxLoad), maxBodyweightReps: num(r.maxBodyweightReps), maxDuration: num(r.maxDuration) });
  return out;
}
