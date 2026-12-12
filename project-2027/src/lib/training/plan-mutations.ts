import "server-only";
import { and, asc, eq, isNull, max, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { exercises, workoutPlanExercises, workoutPlans } from "@/lib/db/schema";
import { zOptionalNumber, zWeekdays } from "@/lib/validation";

/**
 * Alterações nas fichas de treino, compartilhadas entre a pessoa (app) e o profissional
 * (link de compartilhamento). Toda função confere que a ficha pertence à conta.
 */

/** "atleta" e "instrutor" são os valores gravados no banco (mantidos por compatibilidade). */
export type Actor = { kind: "atleta" | "instrutor"; name: string | null };

export const PLAN_COLORS = ["blue", "cyan", "violet", "amber", "green", "rose"] as const;

export const planSchema = z.object({
  name: z.string().trim().min(1, { error: "Informe o nome da ficha." }).max(80),
  focus: z.string().trim().max(160).optional().default(""),
  notes: z.string().trim().max(3000).optional().default(""),
  weekdays: zWeekdays,
  color: z.enum(PLAN_COLORS).optional().default("blue"),
});

export const planItemSchema = z.object({
  sets: z.coerce.number().int().min(1, { error: "Mínimo de 1 série." }).max(12, { error: "Máximo de 12 séries." }),
  reps: z.string().trim().min(1, { error: "Informe as repetições (ex.: 8-10 ou 30s)." }).max(20),
  targetLoadKg: zOptionalNumber(0, 500),
  restSeconds: z.coerce.number().int().min(0).max(600),
  notes: z.string().trim().max(500).optional().default(""),
});

async function ownedPlan(userId: string, planId: string) {
  const [plan] = await db
    .select({ id: workoutPlans.id })
    .from(workoutPlans)
    .where(and(eq(workoutPlans.id, planId), eq(workoutPlans.userId, userId)))
    .limit(1);
  return plan ?? null;
}

async function touch(planId: string, actor: Actor) {
  await db
    .update(workoutPlans)
    .set({ updatedAt: new Date(), updatedBy: actor.kind, updatedByName: actor.name })
    .where(eq(workoutPlans.id, planId));
}

async function exerciseAllowed(userId: string, exerciseId: string): Promise<boolean> {
  return Boolean(await allowedExercise(userId, exerciseId));
}

/** Exercício da biblioteca ou da própria pessoa (não arquivado), com a forma de registro. */
async function allowedExercise(userId: string, exerciseId: string): Promise<{ id: string; measure: string } | null> {
  const [row] = await db
    .select({ id: exercises.id, measure: exercises.measure })
    .from(exercises)
    .where(and(eq(exercises.id, exerciseId), or(isNull(exercises.userId), eq(exercises.userId, userId)), isNull(exercises.archivedAt)))
    .limit(1);
  return row ?? null;
}

/** Meta padrão quando a troca muda a forma de registro (repetições ↔ tempo). */
export function targetForMeasure(current: string, fromMeasure: string, toMeasure: string): string {
  if (fromMeasure === toMeasure) return current;
  return toMeasure === "tempo" ? "30s" : "10";
}

export async function createPlanFor(userId: string, actor: Actor, data: z.output<typeof planSchema>): Promise<string> {
  const [row] = await db.select({ top: max(workoutPlans.sortOrder) }).from(workoutPlans).where(eq(workoutPlans.userId, userId));
  const [plan] = await db
    .insert(workoutPlans)
    .values({ userId, ...data, sortOrder: (row?.top ?? -1) + 1, updatedBy: actor.kind, updatedByName: actor.name })
    .returning({ id: workoutPlans.id });
  return plan.id;
}

export async function updatePlanFor(userId: string, actor: Actor, planId: string, data: z.output<typeof planSchema>): Promise<boolean> {
  if (!(await ownedPlan(userId, planId))) return false;
  await db.update(workoutPlans).set({ ...data }).where(eq(workoutPlans.id, planId));
  await touch(planId, actor);
  return true;
}

export async function setPlanActiveFor(userId: string, planId: string, active: boolean): Promise<boolean> {
  const updated = await db
    .update(workoutPlans)
    .set({ isActive: active, updatedAt: new Date() })
    .where(and(eq(workoutPlans.id, planId), eq(workoutPlans.userId, userId)))
    .returning({ id: workoutPlans.id });
  return updated.length > 0;
}

export async function deletePlanFor(userId: string, planId: string): Promise<boolean> {
  const deleted = await db
    .delete(workoutPlans)
    .where(and(eq(workoutPlans.id, planId), eq(workoutPlans.userId, userId)))
    .returning({ id: workoutPlans.id });
  return deleted.length > 0;
}

export async function addPlanItemFor(
  userId: string,
  actor: Actor,
  planId: string,
  exerciseId: string,
  data: z.output<typeof planItemSchema>,
): Promise<"ok" | "plan" | "exercise"> {
  if (!(await ownedPlan(userId, planId))) return "plan";
  if (!(await exerciseAllowed(userId, exerciseId))) return "exercise";
  const [row] = await db.select({ top: max(workoutPlanExercises.position) }).from(workoutPlanExercises).where(eq(workoutPlanExercises.planId, planId));
  await db.insert(workoutPlanExercises).values({ planId, exerciseId, position: (row?.top ?? -1) + 1, ...data });
  await touch(planId, actor);
  return "ok";
}

async function ownedItem(userId: string, itemId: string) {
  const [row] = await db
    .select({ id: workoutPlanExercises.id, planId: workoutPlanExercises.planId, position: workoutPlanExercises.position })
    .from(workoutPlanExercises)
    .innerJoin(workoutPlans, eq(workoutPlans.id, workoutPlanExercises.planId))
    .where(and(eq(workoutPlanExercises.id, itemId), eq(workoutPlans.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function updatePlanItemFor(userId: string, actor: Actor, itemId: string, data: z.output<typeof planItemSchema>): Promise<boolean> {
  const item = await ownedItem(userId, itemId);
  if (!item) return false;
  await db.update(workoutPlanExercises).set(data).where(eq(workoutPlanExercises.id, itemId));
  await touch(item.planId, actor);
  return true;
}

export async function removePlanItemFor(userId: string, actor: Actor, itemId: string): Promise<boolean> {
  const item = await ownedItem(userId, itemId);
  if (!item) return false;
  await db.delete(workoutPlanExercises).where(eq(workoutPlanExercises.id, itemId));
  await touch(item.planId, actor);
  return true;
}

export async function movePlanItemFor(userId: string, actor: Actor, itemId: string, direction: "up" | "down"): Promise<boolean> {
  const item = await ownedItem(userId, itemId);
  if (!item) return false;
  const siblings = await db
    .select({ id: workoutPlanExercises.id, position: workoutPlanExercises.position })
    .from(workoutPlanExercises)
    .where(eq(workoutPlanExercises.planId, item.planId))
    .orderBy(asc(workoutPlanExercises.position));
  const index = siblings.findIndex((s) => s.id === itemId);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapWith < 0 || swapWith >= siblings.length) return true;
  const reordered = [...siblings];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  for (const [position, s] of reordered.entries()) {
    if (s.position !== position) await db.update(workoutPlanExercises).set({ position }).where(eq(workoutPlanExercises.id, s.id));
  }
  await touch(item.planId, actor);
  return true;
}

/**
 * Duplica uma ficha com todos os exercícios. A cópia fica sem dias fixos (para não haver duas
 * fichas no mesmo dia) e com "(cópia)" no nome. Devolve o id da nova ficha.
 */
export async function duplicatePlanFor(userId: string, actor: Actor, planId: string): Promise<string | null> {
  const [plan] = await db
    .select()
    .from(workoutPlans)
    .where(and(eq(workoutPlans.id, planId), eq(workoutPlans.userId, userId)))
    .limit(1);
  if (!plan) return null;
  const items = await db.select().from(workoutPlanExercises).where(eq(workoutPlanExercises.planId, plan.id)).orderBy(asc(workoutPlanExercises.position));
  const suffix = " (cópia)";
  const name = plan.name.length + suffix.length > 80 ? `${plan.name.slice(0, 80 - suffix.length).trimEnd()}${suffix}` : `${plan.name}${suffix}`;
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ top: max(workoutPlans.sortOrder) }).from(workoutPlans).where(eq(workoutPlans.userId, userId));
    const [copy] = await tx
      .insert(workoutPlans)
      .values({
        userId,
        name,
        focus: plan.focus,
        notes: plan.notes,
        weekdays: [],
        color: plan.color,
        isActive: true,
        sortOrder: (row?.top ?? -1) + 1,
        updatedBy: actor.kind,
        updatedByName: actor.name,
      })
      .returning({ id: workoutPlans.id });
    if (items.length > 0) {
      await tx.insert(workoutPlanExercises).values(
        items.map((item) => ({
          planId: copy.id,
          exerciseId: item.exerciseId,
          position: item.position,
          sets: item.sets,
          reps: item.reps,
          targetLoadKg: item.targetLoadKg,
          restSeconds: item.restSeconds,
          notes: item.notes,
        })),
      );
    }
    return copy.id;
  });
}

/**
 * Troca o exercício de um item da ficha mantendo séries e descanso. A carga-alvo é limpa (outro
 * exercício, outra carga) e a meta muda se a forma de registro mudar (repetições ↔ tempo).
 */
export async function replacePlanItemExerciseFor(userId: string, actor: Actor, itemId: string, exerciseId: string): Promise<"ok" | "item" | "exercise"> {
  const [item] = await db
    .select({ id: workoutPlanExercises.id, planId: workoutPlanExercises.planId, reps: workoutPlanExercises.reps, exerciseId: workoutPlanExercises.exerciseId, measure: exercises.measure })
    .from(workoutPlanExercises)
    .innerJoin(workoutPlans, eq(workoutPlans.id, workoutPlanExercises.planId))
    .innerJoin(exercises, eq(exercises.id, workoutPlanExercises.exerciseId))
    .where(and(eq(workoutPlanExercises.id, itemId), eq(workoutPlans.userId, userId)))
    .limit(1);
  if (!item) return "item";
  const target = await allowedExercise(userId, exerciseId);
  if (!target) return "exercise";
  if (target.id === item.exerciseId) return "ok";
  await db
    .update(workoutPlanExercises)
    .set({ exerciseId: target.id, targetLoadKg: null, reps: targetForMeasure(item.reps, item.measure, target.measure) })
    .where(eq(workoutPlanExercises.id, item.id));
  await touch(item.planId, actor);
  return "ok";
}
