import "server-only";
import { and, asc, count, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { exercises, workoutSessions, workoutSets } from "@/lib/db/schema";
import type { ExerciseDay } from "@/lib/training/evolution";
import { batchedByRange } from "./batch";

/*
 * Contas das séries feitas pelo próprio banco: uma linha por treino e exercício (em vez de todas as
 * séries), para um ano de treinos custar quase o mesmo que um mês.
 */
const done = sql`${workoutSets.completed}`;
const load = sql`${workoutSets.loadKg}::numeric`;

/** A mesma conta (e o mesmo arredondamento) de `estimatedOneRepMax`; um teste compara as duas. */
export const e1rmSql = sql`case
  when ${workoutSets.loadKg} > 0 and ${workoutSets.reps} = 1 then ${load}::float8
  when ${workoutSets.loadKg} > 0 and ${workoutSets.reps} > 1 then floor(${load}::float8 * (1 + ${workoutSets.reps}::float8 / 30) * 10 + 0.5) / 10
end`;

export const setTotals = {
  sets: sql<number>`count(*) filter (where ${done})`.mapWith(Number),
  reps: sql<number>`coalesce(sum(${workoutSets.reps}) filter (where ${done}), 0)`.mapWith(Number),
  volumeKg: sql<number>`coalesce(sum(${workoutSets.reps} * ${load}) filter (where ${done}), 0)`.mapWith(Number),
};

const exerciseDaysByRange = batchedByRange((userId: string, start: string, end: string) => loadExerciseDays(userId, start, end), (row) => row.date);

/** O que foi feito em cada treino concluído do período, por exercício, do mais antigo ao mais recente. */
export const getExerciseDays = (userId: string, start: string, end: string): Promise<ExerciseDay[]> => exerciseDaysByRange(userId, start, end);

/** A história de um exercício só (sem `start`: desde o primeiro registro). */
export const getExerciseHistory = (userId: string, exerciseId: string, start?: string): Promise<ExerciseDay[]> => loadExerciseDays(userId, start, undefined, exerciseId);

async function loadExerciseDays(userId: string, start?: string, end?: string, exerciseId?: string): Promise<ExerciseDay[]> {
  return db
    .select({
      sessionId: workoutSessions.id,
      date: workoutSessions.date,
      exerciseId: workoutSets.exerciseId,
      name: exercises.name,
      planned: count(),
      ...setTotals,
      bestLoad: sql<number | null>`max(${load}) filter (where ${done} and ${workoutSets.loadKg} > 0)`.mapWith(Number),
      e1rm: sql<number | null>`max(${e1rmSql}) filter (where ${done})`.mapWith(Number),
      bestReps: sql<number | null>`max(${workoutSets.reps}) filter (where ${done})`.mapWith(Number),
      bestSeconds: sql<number | null>`max(${workoutSets.durationSec}) filter (where ${done})`.mapWith(Number),
    })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, "concluida"),
        start ? gte(workoutSessions.date, start) : undefined,
        end ? lte(workoutSessions.date, end) : undefined,
        exerciseId ? eq(workoutSets.exerciseId, exerciseId) : undefined,
      ),
    )
    .groupBy(workoutSessions.id, workoutSessions.date, workoutSessions.startedAt, workoutSets.exerciseId, exercises.name)
    .orderBy(asc(workoutSessions.date), asc(workoutSessions.startedAt));
}
