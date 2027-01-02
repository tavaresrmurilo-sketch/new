import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { getActivePlans } from "./agenda";
import { batchedByRange } from "./batch";
import { e1rmSql, setTotals } from "./evolution";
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
import { summarizeSets, type SessionSummary } from "@/lib/training/progress";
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
  const plans = onlyActive
    ? await getActivePlans(userId)
    : await db.select().from(workoutPlans).where(eq(workoutPlans.userId, userId)).orderBy(asc(workoutPlans.sortOrder), asc(workoutPlans.createdAt));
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

/** O que as listas e os totais mostram de cada treino. As anotações e os recordes, só no histórico e ao abrir um treino. */
const listCols = {
  id: workoutSessions.id,
  planId: workoutSessions.planId,
  planName: workoutSessions.planName,
  date: workoutSessions.date,
  startedAt: workoutSessions.startedAt,
  finishedAt: workoutSessions.finishedAt,
  durationSec: workoutSessions.durationSec,
  perceivedEffort: workoutSessions.perceivedEffort,
};
export type SessionListItem = Pick<WorkoutSession, keyof typeof listCols> & { summary: SessionSummary };

const newestFirst = [desc(workoutSessions.date), desc(workoutSessions.startedAt)];
const doneBetween = (userId: string, start: string, end: string) =>
  and(eq(workoutSessions.userId, userId), gte(workoutSessions.date, start), lte(workoutSessions.date, end), eq(workoutSessions.status, "concluida"));

const NOTHING: SessionSummary = { completedSets: 0, totalReps: 0, volumeKg: 0, exercises: 0 };

/** Resumo de cada treino, somado pelo banco (as séries não precisam vir uma a uma). */
async function summariesOf(which: SQL | undefined): Promise<Map<string, SessionSummary>> {
  const rows = await db
    .select({
      sessionId: workoutSets.sessionId,
      ...setTotals,
      exercises: sql<number>`count(distinct ${workoutSets.exerciseId}) filter (where ${workoutSets.completed})`.mapWith(Number),
    })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(which)
    .groupBy(workoutSets.sessionId);
  return new Map(rows.map((r) => [r.sessionId, { completedSets: r.sets, totalReps: r.reps, volumeKg: Math.round(r.volumeKg), exercises: r.exercises }]));
}

const withSummaries = <S extends { id: string }>(sessions: S[], summaries: Map<string, SessionSummary>) =>
  sessions.map((s) => ({ ...s, summary: summaries.get(s.id) ?? NOTHING }));

/** Treinos concluídos no período. Consultas do mesmo instante da renderização viram uma só. */
export const getSessionsBetween: (userId: string, start: string, end: string) => Promise<SessionListItem[]> = batchedByRange(
  async (userId: string, start: string, end: string) => {
    const which = doneBetween(userId, start, end);
    return withSummaries(...(await Promise.all([db.select(listCols).from(workoutSessions).where(which).orderBy(...newestFirst), summariesOf(which)])));
  },
  (row) => row.date,
);

export async function getRecentSessions(userId: string, limit = 20): Promise<SessionListItem[]> {
  const which = and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"));
  const latest = db.select({ id: workoutSessions.id }).from(workoutSessions).where(which).orderBy(...newestFirst).limit(limit);
  return withSummaries(
    ...(await Promise.all([db.select(listCols).from(workoutSessions).where(which).orderBy(...newestFirst).limit(limit), summariesOf(inArray(workoutSets.sessionId, latest))])),
  );
}

/** Última carga e repetições usadas em cada exercício (para sugerir a mesma carga na próxima vez). */
export async function getLastPerformance(userId: string, exerciseIds: string[]): Promise<Map<string, { loadKg: number | null; reps: number | null; date: string }>> {
  const out = new Map<string, { loadKg: number | null; reps: number | null; date: string }>();
  if (exerciseIds.length === 0) return out;
  // Uma linha por exercício, escolhida no banco: com um ano de treinos seriam milhares de séries.
  const rows = await db
    .selectDistinctOn([workoutSets.exerciseId], { exerciseId: workoutSets.exerciseId, loadKg: workoutSets.loadKg, reps: workoutSets.reps, date: workoutSessions.date })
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
    .orderBy(workoutSets.exerciseId, desc(workoutSessions.date), desc(workoutSets.completedAt));
  for (const r of rows) out.set(r.exerciseId, { loadKg: r.loadKg, reps: r.reps, date: r.date });
  return out;
}

/** Todos os treinos concluídos, do primeiro ao último: só a data e os recordes (as séries são somadas à parte). */
export async function getDoneSessions(userId: string): Promise<Array<{ id: string; date: string; records: unknown }>> {
  return db
    .select({ id: workoutSessions.id, date: workoutSessions.date, records: workoutSessions.records })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida")))
    .orderBy(asc(workoutSessions.date), asc(workoutSessions.startedAt));
}

/** Exercícios que já têm séries concluídas, dos mais feitos para os menos (no empate, o de mais séries). */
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
    .orderBy(desc(sql`count(distinct ${workoutSessions.id})`), desc(sql`count(*)`), asc(exercises.name));
  return rows;
}

/** Recordes de força: a série com o maior 1RM estimado de cada exercício (na primeira vez em que foi feita). */
export async function getStrengthBests(userId: string): Promise<Array<{ exerciseId: string; name: string; bestLoad: number; reps: number; e1rm: number; date: string }>> {
  const rows = await db
    .selectDistinctOn([workoutSets.exerciseId], {
      exerciseId: workoutSets.exerciseId,
      name: exercises.name,
      bestLoad: sql<number>`${workoutSets.loadKg}`.mapWith(Number),
      reps: sql<number>`${workoutSets.reps}`.mapWith(Number),
      e1rm: sql<number>`${e1rmSql}`.mapWith(Number),
      date: workoutSessions.date,
    })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"), eq(workoutSets.completed, true), gt(workoutSets.loadKg, 0), gt(workoutSets.reps, 0)))
    .orderBy(workoutSets.exerciseId, sql`${e1rmSql} desc`, asc(workoutSessions.date), desc(workoutSets.loadKg));
  return rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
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
export type HistorySession = SessionListItem & Pick<WorkoutSession, "notes" | "records"> & { exercises: HistoryExercise[] };

/** Treinos concluídos no período, com as séries feitas agrupadas por exercício. */
export async function getHistory(userId: string, start: string, end: string): Promise<HistorySession[]> {
  const which = doneBetween(userId, start, end);
  const [found, summaries] = await Promise.all([
    db.select({ ...listCols, notes: workoutSessions.notes, records: workoutSessions.records }).from(workoutSessions).where(which).orderBy(...newestFirst),
    summariesOf(which),
  ]);
  const sessions = withSummaries(found, summaries);
  if (sessions.length === 0) return [];
  const rows = await db
    .select({ set: workoutSets, name: exercises.name, measure: exercises.measure })
    .from(workoutSets)
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(inArray(workoutSets.sessionId, sessions.map((s) => s.id)), eq(workoutSets.completed, true)))
    .orderBy(asc(workoutSets.position), asc(workoutSets.setNumber));
  const bySession = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = bySession.get(r.set.sessionId);
    if (list) list.push(r);
    else bySession.set(r.set.sessionId, [r]);
  }
  return sessions.map((session) => {
    const groups: HistoryExercise[] = [];
    const byKey = new Map<string, HistoryExercise>();
    for (const r of bySession.get(session.id) ?? []) {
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
