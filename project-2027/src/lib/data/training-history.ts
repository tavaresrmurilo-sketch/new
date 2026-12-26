import "server-only";
import { and, count, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { exercises, workoutSessions, workoutSets } from "@/lib/db/schema";
import { setTotals } from "./evolution";

/*
 * Perguntas do assistente sobre os treinos já feitos. O banco soma tudo: nada é trazido série por
 * série, e o histórico inteiro custa uma consulta curta. Só treinos concluídos entram.
 */

/** `start` null: desde o primeiro registro. */
export type DateSpan = { start: string | null; end: string };

const mine = (userId: string) => and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "concluida"));
const inside = (s: DateSpan): SQL => (s.start ? sql`${workoutSessions.date} between ${s.start}::date and ${s.end}::date` : sql`${workoutSessions.date} <= ${s.end}::date`);
/** Em qual dos períodos (que não se cruzam) o treino cai: 0, 1… ou null. */
const slotOf = (spans: readonly DateSpan[]): SQL<number> =>
  sql<number>`case ${sql.join(
    spans.map((s, i) => sql`when ${inside(s)} then ${sql.raw(String(i))}`),
    sql` `,
  )} end`;

export type TrainingTotals = { sessions: number; days: number; sets: number; reps: number; volumeKg: number; seconds: number; timed: number };
const NOTHING: TrainingTotals = { sessions: 0, days: 0, sets: 0, reps: 0, volumeKg: 0, seconds: 0, timed: 0 };

/** Totais de cada período pedido, na mesma ordem. `timed`: treinos com duração registrada. */
export async function getTrainingTotals(userId: string, spans: readonly DateSpan[]): Promise<TrainingTotals[]> {
  const slot = slotOf(spans).as("slot");
  const [sessions, sets] = await Promise.all([
    db
      .select({
        slot,
        sessions: count(),
        days: sql<number>`count(distinct ${workoutSessions.date})`.mapWith(Number),
        seconds: sql<number>`coalesce(sum(${workoutSessions.durationSec}), 0)`.mapWith(Number),
        timed: sql<number>`count(*) filter (where ${workoutSessions.durationSec} > 0)`.mapWith(Number),
      })
      .from(workoutSessions)
      .where(mine(userId))
      .groupBy(sql`1`),
    db
      .select({ slot, ...setTotals })
      .from(workoutSets)
      .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
      .where(mine(userId))
      .groupBy(sql`1`),
  ]);
  return spans.map((_, i) => {
    const s = sessions.find((r) => r.slot !== null && Number(r.slot) === i);
    const t = sets.find((r) => r.slot !== null && Number(r.slot) === i);
    return { ...NOTHING, ...(s && { sessions: s.sessions, days: s.days, seconds: s.seconds, timed: s.timed }), ...(t && { sets: t.sets, reps: t.reps, volumeKg: Math.round(t.volumeKg) }) };
  });
}

/** O dia do primeiro treino concluído: antes dele não há o que comparar. */
export async function getFirstTrainingDay(userId: string): Promise<string | null> {
  const [row] = await db.select({ date: sql<string | null>`min(${workoutSessions.date})::text` }).from(workoutSessions).where(mine(userId));
  return row?.date ?? null;
}

export type GroupWork = { group: string; sets: number; sessions: number; before: number; last: string };

/** Séries de cada grupo muscular no período e no anterior, e o último dia de cada grupo (de todo o histórico). */
export async function getMuscleWork(userId: string, span: DateSpan, before: DateSpan | null): Promise<GroupWork[]> {
  const rows = await db
    .select({
      group: exercises.muscleGroup,
      sets: sql<number>`count(*) filter (where ${inside(span)})`.mapWith(Number),
      sessions: sql<number>`count(distinct ${workoutSets.sessionId}) filter (where ${inside(span)})`.mapWith(Number),
      before: before ? sql<number>`count(*) filter (where ${inside(before)})`.mapWith(Number) : sql<number>`0`.mapWith(Number),
      last: sql<string>`max(${workoutSessions.date})::text`,
    })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(mine(userId), eq(workoutSets.completed, true)))
    .groupBy(exercises.muscleGroup);
  return rows.sort((a, b) => b.sets - a.sets || a.group.localeCompare(b.group));
}

export type LastSession = { id: string; date: string; planId: string | null; planName: string; startedAt: Date };

/** O treino concluído mais recente; com `of`, o mais recente com aquele exercício ou grupo muscular. */
export async function getLastSession(userId: string, of?: { exerciseId: string } | { group: string }): Promise<LastSession | null> {
  const columns = { id: workoutSessions.id, date: workoutSessions.date, planId: workoutSessions.planId, planName: workoutSessions.planName, startedAt: workoutSessions.startedAt };
  const order = [desc(workoutSessions.date), desc(workoutSessions.startedAt)];
  const has = !of
    ? undefined
    : "exerciseId" in of
      ? sql`exists (select 1 from ${workoutSets} s where s.session_id = ${workoutSessions.id} and s.completed and s.exercise_id = ${of.exerciseId}::uuid)`
      : sql`exists (select 1 from ${workoutSets} s join ${exercises} e on e.id = s.exercise_id where s.session_id = ${workoutSessions.id} and s.completed and e.muscle_group = ${of.group})`;
  const [row] = await db.select(columns).from(workoutSessions).where(and(mine(userId), has)).orderBy(...order).limit(1);
  return row ?? null;
}

/** Quantos treinos começaram em cada hora do dia (no fuso da pessoa), no período. */
export async function getStartHours(userId: string, span: DateSpan, timezone: string): Promise<Array<{ hour: number; sessions: number }>> {
  const hour = sql<number>`extract(hour from ${workoutSessions.startedAt} at time zone ${timezone})`.mapWith(Number);
  const rows = await db
    .select({ hour, sessions: count() })
    .from(workoutSessions)
    .where(and(mine(userId), span.start ? gte(workoutSessions.date, span.start) : undefined, lte(workoutSessions.date, span.end)))
    .groupBy(sql`1`);
  return rows.sort((a, b) => a.hour - b.hour);
}

/** Treinos por mês, do mais antigo ao mais recente ("2026-10" → 12). */
export async function getMonthlySessions(userId: string, span: DateSpan): Promise<Array<{ month: string; sessions: number }>> {
  const month = sql<string>`to_char(${workoutSessions.date}, 'YYYY-MM')`;
  const rows = await db
    .select({ month, sessions: count() })
    .from(workoutSessions)
    .where(and(mine(userId), span.start ? gte(workoutSessions.date, span.start) : undefined, lte(workoutSessions.date, span.end)))
    .groupBy(sql`1`);
  return rows.sort((a, b) => a.month.localeCompare(b.month));
}
