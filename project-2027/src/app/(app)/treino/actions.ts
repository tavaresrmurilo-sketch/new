"use server";

import { and, asc, eq, isNull, max } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { trackFeature } from "@/lib/activity";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { getContext } from "@/lib/context";
import { getActiveSession, getLastPerformance, getPlan } from "@/lib/data/training";
import { db } from "@/lib/db";
import { exercises, workoutPlans, workoutSessions, workoutSets } from "@/lib/db/schema";
import { CATEGORY_LABEL, MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import {
  addPlanItemFor,
  createPlanFor,
  deletePlanFor,
  movePlanItemFor,
  planItemSchema,
  planSchema,
  removePlanItemFor,
  setPlanActiveFor,
  updatePlanFor,
  updatePlanItemFor,
  type Actor,
} from "@/lib/training/plan-mutations";
import { importTemplateSet } from "@/lib/training/service";
import { findTemplateSet, templateSetFor } from "@/lib/training/templates";
import { formToObject, isUuid, zIntIn, zOptionalNumber, zOptionalText, zUuid } from "@/lib/validation";

async function actor(): Promise<{ userId: string; actor: Actor }> {
  const { user } = await getContext();
  return { userId: user.id, actor: { kind: "atleta", name: user.name } };
}

/* --------------------------------- Sessões -------------------------------- */

/** Inicia um treino (da ficha ou livre). Se já houver um em andamento, volta para ele. */
export async function startSession(planId?: string | null): Promise<ActionResult> {
  const { user, today } = await getContext();
  const active = await getActiveSession(user.id);
  if (active) redirect(`/treino/sessao/${active.id}`);

  let planName = "Treino livre";
  let rows: Array<{ exerciseId: string; position: number; setNumber: number; targetReps: string; loadKg: number | null; restSeconds: number }> = [];
  let resolvedPlanId: string | null = null;
  if (planId) {
    const plan = await getPlan(user.id, planId);
    if (!plan) return fail("Ficha não encontrada.");
    resolvedPlanId = plan.id;
    planName = plan.name;
    const last = await getLastPerformance(user.id, plan.items.map((i) => i.exerciseId));
    rows = plan.items.flatMap((item, position) =>
      Array.from({ length: item.sets }, (_, n) => ({
        exerciseId: item.exerciseId,
        position,
        setNumber: n + 1,
        targetReps: item.reps,
        // Sugere a última carga usada (progressão gradual) ou a carga-alvo da ficha.
        loadKg: last.get(item.exerciseId)?.loadKg ?? item.targetLoadKg ?? null,
        restSeconds: item.restSeconds,
      })),
    );
  }
  const [session] = await db
    .insert(workoutSessions)
    .values({ userId: user.id, planId: resolvedPlanId, planName, date: today })
    .returning({ id: workoutSessions.id });
  if (rows.length > 0) await db.insert(workoutSets).values(rows.map((r) => ({ ...r, sessionId: session.id })));
  await trackFeature(user.id, "treino_iniciado");
  revalidateApp();
  redirect(`/treino/sessao/${session.id}`);
}

async function ownedSession(userId: string, sessionId: string) {
  if (!isUuid(sessionId)) return null;
  const [row] = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.userId, userId)))
    .limit(1);
  return row ?? null;
}

async function ownedSet(userId: string, setId: string) {
  if (!isUuid(setId)) return null;
  const [row] = await db
    .select({ set: workoutSets, sessionStatus: workoutSessions.status })
    .from(workoutSets)
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutSets.sessionId))
    .where(and(eq(workoutSets.id, setId), eq(workoutSessions.userId, userId)))
    .limit(1);
  return row ?? null;
}

const setSchema = z.object({
  reps: zOptionalNumber(0, 500),
  loadKg: zOptionalNumber(0, 500),
  durationSec: zOptionalNumber(0, 3600),
});

/** Salva os valores de uma série e marca/desmarca como concluída. */
export async function saveSet(setId: string, values: { reps?: string; loadKg?: string; durationSec?: string }, completed: boolean): Promise<ActionResult> {
  const { userId } = await actor();
  const id = parse(zUuid, setId);
  if (!id.ok) return fail(id.error);
  const owned = await ownedSet(userId, id.data);
  if (!owned) return fail("Série não encontrada.");
  const parsed = parse(setSchema, values);
  if (!parsed.ok) return fail(parsed.error);
  await db
    .update(workoutSets)
    .set({
      reps: parsed.data.reps === null ? null : Math.round(parsed.data.reps),
      loadKg: parsed.data.loadKg,
      durationSec: parsed.data.durationSec === null ? null : Math.round(parsed.data.durationSec),
      completed,
      completedAt: completed ? new Date() : null,
    })
    .where(eq(workoutSets.id, id.data));
  revalidateApp();
  return done();
}

export async function addSet(sessionId: string, exerciseId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await ownedSession(userId, sessionId);
  if (!session) return fail("Treino não encontrado.");
  if (!isUuid(exerciseId)) return fail("Exercício não está neste treino.");
  const existing = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.sessionId, session.id), eq(workoutSets.exerciseId, exerciseId)))
    .orderBy(asc(workoutSets.setNumber));
  const last = existing[existing.length - 1];
  if (!last) return fail("Exercício não está neste treino.");
  await db.insert(workoutSets).values({
    sessionId: session.id,
    exerciseId,
    position: last.position,
    setNumber: last.setNumber + 1,
    targetReps: last.targetReps,
    loadKg: last.loadKg,
    restSeconds: last.restSeconds,
  });
  revalidateApp();
  return done();
}

export async function removeSet(setId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const owned = await ownedSet(userId, setId);
  if (!owned) return fail("Série não encontrada.");
  await db.delete(workoutSets).where(eq(workoutSets.id, setId));
  revalidateApp();
  return done();
}

export async function addExerciseToSession(formData: FormData): Promise<ActionResult> {
  const { userId } = await actor();
  const sessionId = parse(zUuid, formData.get("sessionId"));
  const exerciseId = parse(zUuid, formData.get("exerciseId"));
  if (!sessionId.ok || !exerciseId.ok) return fail("Escolha um exercício.");
  const sets = parse(zIntIn(1, 10, "Séries"), formData.get("sets") ?? "3");
  if (!sets.ok) return fail(sets.error);
  const session = await ownedSession(userId, sessionId.data);
  if (!session) return fail("Treino não encontrado.");
  const [exercise] = await db.select({ id: exercises.id, userId: exercises.userId }).from(exercises).where(eq(exercises.id, exerciseId.data)).limit(1);
  if (!exercise || (exercise.userId && exercise.userId !== userId)) return fail("Exercício não encontrado.");
  const [row] = await db.select({ top: max(workoutSets.position) }).from(workoutSets).where(eq(workoutSets.sessionId, session.id));
  const last = await getLastPerformance(userId, [exercise.id]);
  const reps = String(formData.get("reps") ?? "10").slice(0, 20) || "10";
  await db.insert(workoutSets).values(
    Array.from({ length: sets.data }, (_, n) => ({
      sessionId: session.id,
      exerciseId: exercise.id,
      position: (row?.top ?? -1) + 1,
      setNumber: n + 1,
      targetReps: reps,
      loadKg: last.get(exercise.id)?.loadKg ?? null,
      restSeconds: 90,
    })),
  );
  revalidateApp();
  return done("Exercício adicionado.");
}

const finishSchema = z.object({
  sessionId: zUuid,
  perceivedEffort: zIntIn(1, 10, "Esforço percebido"),
  notes: zOptionalText(2000),
});

export async function finishSession(formData: FormData): Promise<ActionResult> {
  const { userId } = await actor();
  const parsed = parse(finishSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const session = await ownedSession(userId, parsed.data.sessionId);
  if (!session) return fail("Treino não encontrado.");
  await db
    .update(workoutSessions)
    .set({ status: "concluida", finishedAt: new Date(), perceivedEffort: parsed.data.perceivedEffort, notes: parsed.data.notes })
    .where(eq(workoutSessions.id, session.id));
  await trackFeature(userId, "treino_concluido");
  revalidateApp();
  redirect(`/treino/historico?concluido=${session.id}`);
}

export async function discardSession(sessionId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await ownedSession(userId, sessionId);
  if (!session) return fail("Treino não encontrado.");
  await db.delete(workoutSessions).where(eq(workoutSessions.id, session.id));
  revalidateApp();
  redirect("/treino");
}

export async function deleteSession(sessionId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await ownedSession(userId, sessionId);
  if (!session) return fail("Treino não encontrado.");
  await db.delete(workoutSessions).where(eq(workoutSessions.id, session.id));
  revalidateApp();
  return done("Treino excluído do histórico.");
}

/* ---------------------------------- Fichas -------------------------------- */

export async function createPlan(formData: FormData): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  const parsed = parse(planSchema, formToObject(formData, ["weekdays"]));
  if (!parsed.ok) return fail(parsed.error);
  const id = await createPlanFor(userId, a, parsed.data);
  revalidateApp();
  redirect(`/treino/fichas/${id}`);
}

export async function updatePlan(formData: FormData): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(planSchema, formToObject(formData, ["weekdays"]));
  if (!parsed.ok) return fail(parsed.error);
  if (!(await updatePlanFor(userId, a, id.data, parsed.data))) return fail("Ficha não encontrada.");
  revalidateApp();
  return done("Ficha atualizada.");
}

export async function togglePlanActive(planId: string, active: boolean): Promise<ActionResult> {
  const { userId } = await actor();
  if (!isUuid(planId)) return fail("Ficha não encontrada.");
  if (!(await setPlanActiveFor(userId, planId, active))) return fail("Ficha não encontrada.");
  revalidateApp();
  return done(active ? "Ficha ativada." : "Ficha arquivada.");
}

export async function deletePlan(planId: string): Promise<ActionResult> {
  const { userId } = await actor();
  if (!isUuid(planId)) return fail("Ficha não encontrada.");
  if (!(await deletePlanFor(userId, planId))) return fail("Ficha não encontrada.");
  revalidateApp();
  redirect("/treino/fichas");
}

export async function addPlanItem(formData: FormData): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  const planId = parse(zUuid, formData.get("planId"));
  const exerciseId = parse(zUuid, formData.get("exerciseId"));
  if (!planId.ok) return fail(planId.error);
  if (!exerciseId.ok) return fail("Escolha um exercício.");
  const parsed = parse(planItemSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const result = await addPlanItemFor(userId, a, planId.data, exerciseId.data, parsed.data);
  if (result !== "ok") return fail(result === "plan" ? "Ficha não encontrada." : "Exercício não encontrado.");
  revalidateApp();
  return done("Exercício adicionado à ficha.");
}

export async function updatePlanItem(formData: FormData): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(planItemSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (!(await updatePlanItemFor(userId, a, id.data, parsed.data))) return fail("Item não encontrado.");
  revalidateApp();
  return done("Exercício atualizado.");
}

export async function removePlanItem(itemId: string): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  if (!isUuid(itemId)) return fail("Item não encontrado.");
  if (!(await removePlanItemFor(userId, a, itemId))) return fail("Item não encontrado.");
  revalidateApp();
  return done("Exercício removido da ficha.");
}

export async function movePlanItem(itemId: string, direction: "up" | "down"): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  if (!isUuid(itemId) || (direction !== "up" && direction !== "down")) return fail("Item não encontrado.");
  if (!(await movePlanItemFor(userId, a, itemId, direction))) return fail("Item não encontrado.");
  revalidateApp();
  return done();
}

/** Cria as fichas de um plano pronto (ou do recomendado para o local e o nível do perfil). */
export async function importSuggestedPlans(setKey?: string | null): Promise<ActionResult> {
  const { user, profile } = await getContext();
  const set =
    (typeof setKey === "string" && setKey ? findTemplateSet(setKey) : null) ??
    templateSetFor(profile.trainingPlace, profile.experienceLevel);
  const count = await importTemplateSet(user.id, set, profile.gymDays);
  revalidateApp();
  return done(`${count} ${count === 1 ? "ficha criada" : "fichas criadas"} (${set.name}). Ajuste as cargas ao seu ritmo.`);
}

/* -------------------------------- Exercícios ------------------------------ */

const exerciseSchema = z.object({
  name: z.string().trim().min(2, { error: "Informe o nome do exercício." }).max(80),
  muscleGroup: z.enum(Object.keys(MUSCLE_GROUP_LABEL) as [string, ...string[]]),
  category: z.enum(Object.keys(CATEGORY_LABEL) as [string, ...string[]]),
  equipment: z.string().trim().max(80).optional().default("Peso corporal"),
  measure: z.enum(["reps", "tempo"]),
  instructions: z.string().trim().max(2000).optional().default(""),
  safetyTips: z.string().trim().max(1000).optional().default(""),
});

export async function createExercise(formData: FormData): Promise<ActionResult> {
  const { userId } = await actor();
  const parsed = parse(exerciseSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  await db.insert(exercises).values({ userId, ...parsed.data, equipment: parsed.data.equipment || "Peso corporal" });
  revalidateApp();
  return done("Exercício criado.");
}

export async function archiveExercise(id: string): Promise<ActionResult> {
  const { userId } = await actor();
  if (!isUuid(id)) return fail("Exercício não encontrado.");
  const updated = await db
    .update(exercises)
    .set({ archivedAt: new Date() })
    .where(and(eq(exercises.id, id), eq(exercises.userId, userId), isNull(exercises.archivedAt)))
    .returning({ id: exercises.id });
  if (updated.length === 0) return fail("Só é possível arquivar exercícios criados por você.");
  revalidateApp();
  return done("Exercício arquivado.");
}

export async function reorderPlans(ids: string[]): Promise<ActionResult> {
  const { userId } = await actor();
  if (!Array.isArray(ids) || ids.length > 200 || !ids.every(isUuid)) return fail("Ordem inválida.");
  for (const [index, id] of ids.entries()) {
    await db.update(workoutPlans).set({ sortOrder: index }).where(and(eq(workoutPlans.id, id), eq(workoutPlans.userId, userId)));
  }
  revalidateApp();
  return done();
}
