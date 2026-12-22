import "server-only";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getLastPerformance, getPlan } from "@/lib/data/training";
import { db } from "@/lib/db";
import { exercises, users, workoutSessions, workoutSets } from "@/lib/db/schema";
import { LIMITS, WORKOUTS_FULL } from "@/lib/limits";
import { completionValues, targetOf } from "@/lib/training/completion";
import { schemeOf } from "@/lib/training/set-scheme";
import { isUuid, zOptionalNumber } from "@/lib/validation";

/**
 * Gravações do treino em andamento usadas pela tela (ações) e pelo envio ao fechar o app (rota
 * /api/treino/series). Toda escrita confere o dono e se o treino ainda está em andamento.
 */

export type WriteResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Marca atividade no treino (série salva, adicionada, trocada...). Se estava pausado, retoma: o
 * tempo da pausa passa a ser descontado do cronômetro.
 */
export async function touchSession(sessionId: string): Promise<void> {
  await db
    .update(workoutSessions)
    .set({
      lastActivityAt: sql`now()`,
      pausedSec: sql`${workoutSessions.pausedSec} + case when ${workoutSessions.pausedAt} is null then 0 else greatest(0, floor(extract(epoch from (now() - ${workoutSessions.pausedAt}))))::int end`,
      pausedAt: null,
    })
    .where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.status, "em_andamento")));
}

async function openSession(userId: string, sessionId: string) {
  if (!isUuid(sessionId)) return null;
  const [row] = await db
    .select({ id: workoutSessions.id, status: workoutSessions.status, planId: workoutSessions.planId })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Valores de uma série como vêm da tela (texto dos campos; tempo já em segundos). */
export const setWriteSchema = z.object({
  id: z.string().refine(isUuid, "Série inválida."),
  reps: zOptionalNumber(0, 500),
  loadKg: zOptionalNumber(0, 500),
  durationSec: zOptionalNumber(0, 36_000),
  completed: z.boolean(),
});
export type SetWrite = z.output<typeof setWriteSchema>;

/**
 * Grava várias séries de uma vez (salvamento automático). A hora de conclusão fica a da primeira
 * vez que a série foi marcada: corrigir a carga depois não mexe na duração do treino.
 */
export async function writeSessionSets(userId: string, sessionId: string, sets: SetWrite[]): Promise<WriteResult<{ saved: number }>> {
  const session = await openSession(userId, sessionId);
  if (!session) return { ok: false, error: "Treino não encontrado." };
  if (session.status !== "em_andamento") return { ok: false, error: "Este treino já foi concluído." };
  if (sets.length === 0) return { ok: true, data: { saved: 0 } };
  const ids = [...new Set(sets.map((s) => s.id))];
  const owned = await db
    .select({ id: workoutSets.id })
    .from(workoutSets)
    .where(and(eq(workoutSets.sessionId, session.id), inArray(workoutSets.id, ids)));
  const allowed = new Set(owned.map((r) => r.id));
  let saved = 0;
  for (const set of sets) {
    if (!allowed.has(set.id)) continue;
    await db
      .update(workoutSets)
      .set({
        reps: set.reps === null ? null : Math.round(set.reps),
        loadKg: set.loadKg,
        durationSec: set.durationSec === null ? null : Math.round(set.durationSec),
        completed: set.completed,
        completedAt: set.completed ? sql`coalesce(${workoutSets.completedAt}, now())` : null,
      })
      .where(eq(workoutSets.id, set.id));
    saved++;
  }
  if (saved > 0) await touchSession(session.id);
  return { ok: true, data: { saved } };
}

/**
 * Marca (ou desmarca) todas as séries de um exercício do treino. Ao marcar, o que ficou em branco
 * vem da ficha (ver completion.ts). Desmarcar mantém os valores digitados: dá para desfazer.
 */
export async function writeExerciseCompletion(userId: string, sessionId: string, position: number, done: boolean): Promise<WriteResult<{ changed: number }>> {
  const session = await openSession(userId, sessionId);
  if (!session) return { ok: false, error: "Treino não encontrado." };
  if (session.status !== "em_andamento") return { ok: false, error: "Este treino já foi concluído." };
  const rows = await db
    .select({ set: workoutSets, measure: exercises.measure })
    .from(workoutSets)
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(and(eq(workoutSets.sessionId, session.id), eq(workoutSets.position, position)));
  if (rows.length === 0) return { ok: false, error: "Exercício não está neste treino." };
  for (const { set, measure } of rows) {
    if (!done) {
      await db.update(workoutSets).set({ completed: false, completedAt: null }).where(eq(workoutSets.id, set.id));
      continue;
    }
    const values = completionValues(targetOf(measure, set.targetReps), { reps: set.reps, loadKg: set.loadKg, durationSec: set.durationSec });
    await db
      .update(workoutSets)
      .set({ ...values, completed: true, completedAt: sql`coalesce(${workoutSets.completedAt}, now())` })
      .where(eq(workoutSets.id, set.id));
  }
  await touchSession(session.id);
  return { ok: true, data: { changed: rows.length } };
}

/**
 * Abre o treino de uma ficha (as séries saem da ficha, com a carga planejada série a série; sem
 * carga na ficha, sugere a última usada). Se já houver um treino em andamento, devolve esse:
 * nunca há dois abertos ao mesmo tempo. A ficha não é alterada.
 */
export async function openSessionForPlan(
  userId: string,
  planId: string | null,
  today: string,
): Promise<WriteResult<{ id: string; created: boolean; planId: string | null; planName: string }>> {
  let planName = "Treino livre";
  let resolvedPlanId: string | null = null;
  let rows: Array<{ exerciseId: string; position: number; setNumber: number; targetReps: string; targetLoadKg: number | null; loadKg: number | null; restSeconds: number }> = [];
  if (planId) {
    const plan = await getPlan(userId, planId);
    if (!plan) return { ok: false, error: "Ficha não encontrada." };
    resolvedPlanId = plan.id;
    planName = plan.name;
    const last = await getLastPerformance(userId, plan.items.map((i) => i.exerciseId));
    rows = plan.items.flatMap((item, position) =>
      schemeOf(item).map((entry, n) => ({
        exerciseId: item.exerciseId,
        position,
        setNumber: n + 1,
        targetReps: entry.reps,
        targetLoadKg: entry.loadKg,
        loadKg: entry.loadKg ?? last.get(item.exerciseId)?.loadKg ?? null,
        restSeconds: item.restSeconds,
      })),
    );
  }
  // Trava por conta: dois toques rápidos (ou duas abas) não criam dois treinos em andamento.
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from ${users} where ${users.id} = ${userId} for update`);
    const [open] = await tx
      .select({ id: workoutSessions.id, planId: workoutSessions.planId, planName: workoutSessions.planName })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, "em_andamento")))
      .limit(1);
    if (open) return { id: open.id, created: false, planId: open.planId, planName: open.planName };
    const [sameDay] = await tx.select({ n: count() }).from(workoutSessions).where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.date, today)));
    if ((sameDay?.n ?? 0) >= LIMITS.workoutsPerDay) return null;
    const [session] = await tx
      .insert(workoutSessions)
      .values({ userId, planId: resolvedPlanId, planName, date: today, lastActivityAt: new Date() })
      .returning({ id: workoutSessions.id });
    if (rows.length > 0) await tx.insert(workoutSets).values(rows.map((r) => ({ ...r, sessionId: session!.id })));
    return { id: session!.id, created: true, planId: resolvedPlanId, planName };
  });
  return result ? { ok: true, data: result } : { ok: false, error: WORKOUTS_FULL };
}
