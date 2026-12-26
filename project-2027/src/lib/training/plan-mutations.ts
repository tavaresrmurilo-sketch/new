import "server-only";
import { and, asc, count, eq, gt, isNull, max, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { exercises, profiles, workoutPlanExercises, workoutPlans, workoutSessions, workoutSets } from "@/lib/db/schema";
import { LIMITS } from "@/lib/limits";
import { isUuid, zOptionalNumber, zTime, zWeekdays } from "@/lib/validation";
import { guessMeasure, guessMuscleGroup, matchExercise, normalizeExerciseName } from "./exercise-match";
import { parseSchemeInput, schemeOf, summarizeScheme, type SetSchemeEntry } from "./set-scheme";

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
  /** Horário do treino desta ficha (lembrete). Vazio = horário do perfil; ausente = não muda. */
  reminderTime: z
    .union([z.literal(""), zTime])
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
});

/**
 * Exercício da ficha vindo do formulário. Com "setScheme" (JSON), cada série tem as suas repetições
 * e carga; sem ele (formulários antigos), vale a mesma meta para todas as séries.
 */
export const planItemSchema = z.object({
  sets: z.coerce.number().int().min(1, { error: "Mínimo de 1 série." }).max(12, { error: "Máximo de 12 séries." }).optional(),
  reps: z.string().trim().max(20).optional(),
  targetLoadKg: zOptionalNumber(0, 500),
  restSeconds: z.coerce.number().int().min(0).max(600),
  notes: z.string().trim().max(500).optional().default(""),
  setScheme: z.string().max(4000).optional(),
});

export type PlanItemData = { sets: number; reps: string; targetLoadKg: number | null; restSeconds: number; notes: string; setScheme: SetSchemeEntry[] | null };

/** Valida os campos do exercício (séries uma a uma ou a meta única das fichas antigas). */
export function planItemFrom(raw: Record<string, unknown>): { ok: true; data: PlanItemData } | { ok: false; error: string } {
  const parsed = planItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { setScheme, sets, reps, targetLoadKg, restSeconds, notes } = parsed.data;
  if (setScheme !== undefined && setScheme.trim() !== "") {
    const scheme = parseSchemeInput(setScheme);
    if (!scheme) return { ok: false, error: "Confira as séries: cada uma precisa das repetições (ex.: 10, 8-12 ou 30s)." };
    return { ok: true, data: { ...summarizeScheme(scheme), restSeconds, notes, setScheme: scheme } };
  }
  if (!sets) return { ok: false, error: "Informe o número de séries." };
  if (!reps) return { ok: false, error: "Informe as repetições (ex.: 8-10 ou 30s)." };
  return { ok: true, data: { sets, reps, targetLoadKg: targetLoadKg ?? null, restSeconds, notes, setScheme: null } };
}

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

/** Cabe mais uma ficha (ou mais `adding`) nesta conta? Conferido por quem cria, copia ou importa. */
export async function roomForPlans(userId: string, adding = 1): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(workoutPlans).where(eq(workoutPlans.userId, userId));
  return (row?.n ?? 0) + adding <= LIMITS.plans;
}

async function roomForItem(planId: string): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(workoutPlanExercises).where(eq(workoutPlanExercises.planId, planId));
  return (row?.n ?? 0) < LIMITS.itemsPerPlan;
}

export async function createPlanFor(userId: string, actor: Actor, data: z.output<typeof planSchema>): Promise<string> {
  const [row] = await db.select({ top: max(workoutPlans.sortOrder) }).from(workoutPlans).where(eq(workoutPlans.userId, userId));
  const [plan] = await db
    .insert(workoutPlans)
    .values({ userId, ...data, sortOrder: (row?.top ?? -1) + 1, updatedBy: actor.kind, updatedByName: actor.name })
    .returning({ id: workoutPlans.id });
  return plan.id;
}

export type ImportedPlan = Pick<z.output<typeof planSchema>, "name" | "focus" | "weekdays"> & {
  reminderTime: string | null;
  exercises: Array<{ name: string; scheme: SetSchemeEntry[]; restSeconds: number; notes: string }>;
};

/** Cria de uma vez as fichas importadas: ou todas entram, com todos os exercícios, ou nenhuma. */
export async function importPlansFor(userId: string, actor: Actor, sheets: ImportedPlan[]): Promise<string[]> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ top: max(workoutPlans.sortOrder) }).from(workoutPlans).where(eq(workoutPlans.userId, userId));
    const first = (row?.top ?? -1) + 1;
    const plans = await tx
      .insert(workoutPlans)
      .values(
        sheets.map(({ name, focus, weekdays, reminderTime }, i) => ({
          userId,
          name,
          focus,
          notes: "",
          weekdays,
          reminderTime,
          color: PLAN_COLORS[i % PLAN_COLORS.length]!,
          sortOrder: first + i,
          updatedBy: actor.kind,
          updatedByName: actor.name,
        })),
      )
      .returning({ id: workoutPlans.id, sortOrder: workoutPlans.sortOrder });
    const ids = plans.sort((a, b) => a.sortOrder - b.sortOrder).map((p) => p.id);
    const resolver = await exerciseResolver(userId, tx);
    const items: Array<typeof workoutPlanExercises.$inferInsert> = [];
    for (const [i, sheet] of sheets.entries()) {
      for (const [position, e] of sheet.exercises.entries()) {
        const exercise = await resolver.resolve({ name: e.name, reps: e.scheme.map((s) => s.reps) });
        if (!exercise) throw new Error("exercício sem nome válido");
        items.push({ planId: ids[i]!, exerciseId: exercise.id, position, ...summarizeScheme(e.scheme), restSeconds: e.restSeconds, notes: e.notes, setScheme: e.scheme });
      }
    }
    if (items.length > 0) await tx.insert(workoutPlanExercises).values(items);
    return ids;
  });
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
  exercise: string | { exerciseId?: unknown; name?: unknown },
  data: PlanItemData,
): Promise<"ok" | "plan" | "exercise" | "full"> {
  if (!(await ownedPlan(userId, planId))) return "plan";
  if (!(await roomForItem(planId))) return "full";
  const resolved =
    typeof exercise === "string"
      ? (await exerciseAllowed(userId, exercise))
        ? exercise
        : null
      : (await (await exerciseResolver(userId)).resolve({ ...exercise, reps: (data.setScheme ?? schemeOf(data)).map((s) => s.reps) }))?.id ?? null;
  if (!resolved) return "exercise";
  const [row] = await db.select({ top: max(workoutPlanExercises.position) }).from(workoutPlanExercises).where(eq(workoutPlanExercises.planId, planId));
  await db.insert(workoutPlanExercises).values({ planId, exerciseId: resolved, position: (row?.top ?? -1) + 1, ...data });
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

export async function updatePlanItemFor(userId: string, actor: Actor, itemId: string, data: PlanItemData, rename?: string | null): Promise<boolean> {
  const item = await ownedItem(userId, itemId);
  if (!item) return false;
  let exerciseId: string | undefined;
  if (rename && rename.trim()) {
    // Nome corrigido na ficha: passa a usar o exercício com esse nome (o histórico do anterior fica).
    const [current] = await db
      .select({ name: exercises.name })
      .from(workoutPlanExercises)
      .innerJoin(exercises, eq(exercises.id, workoutPlanExercises.exerciseId))
      .where(eq(workoutPlanExercises.id, itemId))
      .limit(1);
    if (current && current.name.trim() !== rename.replace(/\s+/g, " ").trim()) {
      exerciseId = (await (await exerciseResolver(userId)).resolve({ name: rename, reps: (data.setScheme ?? schemeOf(data)).map((s) => s.reps) }))?.id;
    }
  }
  await db
    .update(workoutPlanExercises)
    .set({ ...data, ...(exerciseId ? { exerciseId } : {}) })
    .where(eq(workoutPlanExercises.id, itemId));
  await touch(item.planId, actor);
  return true;
}

/** Duplica um exercício da ficha logo abaixo dele (mesmas séries, cargas, descanso e observações). */
export async function duplicatePlanItemFor(userId: string, actor: Actor, itemId: string): Promise<"ok" | "item" | "full"> {
  const item = await ownedItem(userId, itemId);
  if (!item) return "item";
  if (!(await roomForItem(item.planId))) return "full";
  const [full] = await db.select().from(workoutPlanExercises).where(eq(workoutPlanExercises.id, itemId)).limit(1);
  if (!full) return "item";
  await db.transaction(async (tx) => {
    await tx
      .update(workoutPlanExercises)
      .set({ position: sql`${workoutPlanExercises.position} + 1` })
      .where(and(eq(workoutPlanExercises.planId, full.planId), gt(workoutPlanExercises.position, full.position)));
    await tx.insert(workoutPlanExercises).values({
      planId: full.planId,
      exerciseId: full.exerciseId,
      position: full.position + 1,
      sets: full.sets,
      reps: full.reps,
      targetLoadKg: full.targetLoadKg,
      restSeconds: full.restSeconds,
      notes: full.notes,
      setScheme: full.setScheme,
    });
  });
  await touch(item.planId, actor);
  return "ok";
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
        reminderTime: plan.reminderTime,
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
          setScheme: item.setScheme,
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


/* ------------------------- Exercícios pelo nome da ficha ------------------------- */

/** Exercício enviado pelo formulário: o escolhido na lista (id) ou o nome digitado, como na ficha. */
export function exerciseInput(formData: FormData): { exerciseId?: string; name?: string } | null {
  const id = formData.get("exerciseId");
  const name = formData.get("exerciseName");
  const exerciseId = typeof id === "string" && isUuid(id) ? id : undefined;
  const typed = typeof name === "string" && name.trim().length >= 2 ? name : undefined;
  return exerciseId || typed ? { exerciseId, name: typed } : null;
}

const tidyExerciseName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 80);

function guessEquipment(name: string): string {
  const t = normalizeExerciseName(name);
  if (t.includes("halteres")) return "Halteres";
  if (t.includes("polia")) return "Polia";
  if (t.includes("smith")) return "Smith";
  if (t.includes("barra")) return "Barra";
  if (t.includes("maquina") || t.includes("cadeira") || t.includes("mesa") || t.includes("leg")) return "Máquina";
  if (t.includes("elastico")) return "Elástico";
  if (t.includes("kettlebell")) return "Kettlebell";
  return "Academia";
}

/**
 * Encontra ou cria o exercício para um nome da ficha. Mantém o nome exatamente como na ficha:
 * - mesmo nome de um exercício da pessoa ou da biblioteca: usa esse;
 * - outro nome: cria um exercício da pessoa com esse nome, ligado ao da biblioteca quando é o mesmo
 *   movimento (para a demonstração e o "como fazer").
 * Carrega a lista uma vez: numa importação, nomes repetidos viram o mesmo exercício.
 */
export async function exerciseResolver(userId: string, on: Pick<typeof db, "select" | "insert"> = db) {
  const pool = await on
    .select({ id: exercises.id, name: exercises.name, userId: exercises.userId, muscleGroup: exercises.muscleGroup, category: exercises.category, equipment: exercises.equipment, measure: exercises.measure })
    .from(exercises)
    .where(and(or(isNull(exercises.userId), eq(exercises.userId, userId)), isNull(exercises.archivedAt)));
  const key = (name: string) => normalizeExerciseName(name).join(" ");
  const byKey = new Map<string, string>();
  for (const e of pool) if (e.userId || !byKey.has(key(e.name))) byKey.set(key(e.name), e.id);
  const library = pool.filter((e) => !e.userId);
  return {
    async resolve(input: { exerciseId?: unknown; name?: unknown; reps?: string[] }): Promise<{ id: string; created: boolean } | null> {
      if (isUuid(input.exerciseId) && pool.some((e) => e.id === input.exerciseId)) return { id: input.exerciseId, created: false };
      const name = typeof input.name === "string" ? tidyExerciseName(input.name) : "";
      if (name.length < 2) return null;
      const known = byKey.get(key(name));
      if (known) return { id: known, created: false };
      const match = matchExercise(name, library);
      const base = match ? library.find((e) => e.id === match.id) : undefined;
      const guess = guessMuscleGroup(name);
      const measure = input.reps && input.reps.length > 0 ? guessMeasure(input.reps) : (base?.measure ?? "reps");
      const [row] = await on
        .insert(exercises)
        .values({
          userId,
          name,
          muscleGroup: base?.muscleGroup ?? guess.muscleGroup,
          category: base?.category ?? guess.category,
          equipment: base?.equipment ?? guessEquipment(name),
          measure,
          basedOnId: base?.id ?? null,
        })
        .returning({ id: exercises.id });
      byKey.set(key(name), row!.id);
      return { id: row!.id, created: true };
    },
  };
}

/** Dias de academia do perfil seguem as fichas ativas que têm dia (lembretes, agenda e painel). */
export async function syncGymDaysFor(userId: string): Promise<void> {
  const plans = await db.select({ weekdays: workoutPlans.weekdays }).from(workoutPlans).where(and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)));
  const days = [...new Set(plans.flatMap((p) => p.weekdays))].sort((a, b) => a - b);
  if (days.length === 0) return;
  await db.update(profiles).set({ gymDays: days, updatedAt: new Date() }).where(eq(profiles.userId, userId));
}

/**
 * "Atualizar a ficha com as cargas de hoje": só quando a pessoa pede, ao concluir o treino. Para cada
 * exercício escolhido, a carga de cada série feita substitui a carga planejada daquela série.
 */
export async function applySessionLoadsToPlanFor(userId: string, actor: Actor, sessionId: string, exerciseIds: string[]): Promise<number> {
  const [session] = await db
    .select({ id: workoutSessions.id, planId: workoutSessions.planId })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.userId, userId)))
    .limit(1);
  if (!session?.planId || exerciseIds.length === 0) return 0;
  const plan = await ownedPlan(userId, session.planId);
  if (!plan) return 0;
  const [items, sets] = await Promise.all([
    db.select().from(workoutPlanExercises).where(eq(workoutPlanExercises.planId, plan.id)).orderBy(asc(workoutPlanExercises.position)),
    db
      .select({ exerciseId: workoutSets.exerciseId, setNumber: workoutSets.setNumber, loadKg: workoutSets.loadKg, completed: workoutSets.completed })
      .from(workoutSets)
      .where(eq(workoutSets.sessionId, session.id))
      .orderBy(asc(workoutSets.position), asc(workoutSets.setNumber)),
  ]);
  let changed = 0;
  for (const exerciseId of new Set(exerciseIds)) {
    const item = items.find((i) => i.exerciseId === exerciseId);
    const done = sets.filter((s) => s.exerciseId === exerciseId && s.completed && s.loadKg !== null);
    if (!item || done.length === 0) continue;
    const scheme = schemeOf(item).map((entry, i) => ({ ...entry, loadKg: done[i]?.loadKg ?? entry.loadKg }));
    await db
      .update(workoutPlanExercises)
      .set({ setScheme: scheme, ...summarizeScheme(scheme), sets: scheme.length })
      .where(eq(workoutPlanExercises.id, item.id));
    changed++;
  }
  if (changed > 0) await touch(plan.id, actor);
  return changed;
}
