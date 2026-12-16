"use server";

import { and, asc, eq, inArray, isNull, max, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { trackFeature } from "@/lib/activity";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { getContext } from "@/lib/context";
import { getActiveSession, getLastPerformance, getPlan, getPreviousBests } from "@/lib/data/training";
import { db } from "@/lib/db";
import { exercises, users, workoutPlans, workoutSessions, workoutSets } from "@/lib/db/schema";
import { CATEGORY_LABEL, MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import {
  addPlanItemFor,
  applySessionLoadsToPlanFor,
  createPlanFor,
  deletePlanFor,
  duplicatePlanFor,
  movePlanItemFor,
  duplicatePlanItemFor,
  exerciseInput,
  planItemFrom,
  planSchema,
  removePlanItemFor,
  replacePlanItemExerciseFor,
  setPlanActiveFor,
  syncGymDaysFor,
  targetForMeasure,
  updatePlanFor,
  updatePlanItemFor,
  type Actor,
} from "@/lib/training/plan-mutations";
import { formatKg, sessionDurationSec } from "@/lib/training/progress";
import { schemeOf } from "@/lib/training/set-scheme";
import { detectRecords } from "@/lib/training/records";
import { durationFromMinutes, idleGapSec, MAX_SESSION_SEC } from "@/lib/training/session-clock";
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
  let rows: Array<{ exerciseId: string; position: number; setNumber: number; targetReps: string; targetLoadKg: number | null; loadKg: number | null; restSeconds: number }> = [];
  let resolvedPlanId: string | null = null;
  if (planId) {
    const plan = await getPlan(user.id, planId);
    if (!plan) return fail("Ficha não encontrada.");
    resolvedPlanId = plan.id;
    planName = plan.name;
    const last = await getLastPerformance(user.id, plan.items.map((i) => i.exerciseId));
    rows = plan.items.flatMap((item, position) =>
      schemeOf(item).map((entry, n) => ({
        exerciseId: item.exerciseId,
        position,
        setNumber: n + 1,
        targetReps: entry.reps,
        // A carga planejada na ficha (série a série); sem carga na ficha, sugere a última usada.
        targetLoadKg: entry.loadKg,
        loadKg: entry.loadKg ?? last.get(item.exerciseId)?.loadKg ?? null,
        restSeconds: item.restSeconds,
      })),
    );
  }
  // Trava por conta: dois toques rápidos (ou duas abas) não criam dois treinos em andamento.
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from ${users} where ${users.id} = ${user.id} for update`);
    const [open] = await tx
      .select({ id: workoutSessions.id })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, user.id), eq(workoutSessions.status, "em_andamento")))
      .limit(1);
    if (open) return { id: open.id, created: false };
    const [session] = await tx
      .insert(workoutSessions)
      .values({ userId: user.id, planId: resolvedPlanId, planName, date: today, lastActivityAt: new Date() })
      .returning({ id: workoutSessions.id });
    if (rows.length > 0) await tx.insert(workoutSets).values(rows.map((r) => ({ ...r, sessionId: session.id })));
    return { id: session.id, created: true };
  });
  if (result.created) await trackFeature(user.id, "treino_iniciado");
  revalidateApp();
  redirect(`/treino/sessao/${result.id}`);
}

/**
 * Marca atividade no treino (série salva, adicionada, trocada...). Se estava pausado, retoma: o
 * tempo da pausa passa a ser descontado do cronômetro.
 */
async function touchSession(sessionId: string) {
  await db
    .update(workoutSessions)
    .set({
      lastActivityAt: sql`now()`,
      pausedSec: sql`${workoutSessions.pausedSec} + case when ${workoutSessions.pausedAt} is null then 0 else greatest(0, floor(extract(epoch from (now() - ${workoutSessions.pausedAt}))))::int end`,
      pausedAt: null,
    })
    .where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.status, "em_andamento")));
}

async function openSessionOf(userId: string, sessionId: string) {
  const session = await ownedSession(userId, sessionId);
  return session && session.status === "em_andamento" ? session : null;
}

/** Pausa o cronômetro do treino (ligação, troca de aparelho, imprevisto). */
export async function pauseSession(sessionId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await openSessionOf(userId, sessionId);
  if (!session) return fail("Este treino não está mais em andamento.");
  if (session.pausedAt) return done();
  await db
    .update(workoutSessions)
    .set({ pausedAt: sql`now()`, lastActivityAt: sql`now()` })
    .where(and(eq(workoutSessions.id, session.id), isNull(workoutSessions.pausedAt)));
  revalidateApp();
  return done("Treino pausado.");
}

/** Retoma o cronômetro: o tempo pausado não conta na duração. */
export async function resumeSession(sessionId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await openSessionOf(userId, sessionId);
  if (!session) return fail("Este treino não está mais em andamento.");
  await touchSession(session.id);
  revalidateApp();
  return done("Treino retomado.");
}

/**
 * Continua um treino esquecido aberto: o tempo parado desde a última atividade vira pausa, e o
 * cronômetro volta a contar só o tempo de treino.
 */
export async function continueForgottenSession(sessionId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await openSessionOf(userId, sessionId);
  if (!session) return fail("Este treino não está mais em andamento.");
  const gap = idleGapSec({ startedAt: session.startedAt, pausedAt: session.pausedAt, pausedSec: session.pausedSec, lastActivityAt: session.lastActivityAt }, Date.now());
  await db
    .update(workoutSessions)
    .set({ pausedSec: session.pausedSec + gap, pausedAt: null, lastActivityAt: new Date() })
    .where(eq(workoutSessions.id, session.id));
  revalidateApp();
  return done("Pronto: o tempo parado não conta no treino.");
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
  if (owned.sessionStatus !== "em_andamento") return fail("Este treino já foi concluído.");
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
  await touchSession(owned.set.sessionId);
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
  await touchSession(session.id);
  revalidateApp();
  return done();
}

export async function removeSet(setId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const owned = await ownedSet(userId, setId);
  if (!owned) return fail("Série não encontrada.");
  await db.delete(workoutSets).where(eq(workoutSets.id, setId));
  await touchSession(owned.set.sessionId);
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
  await touchSession(session.id);
  revalidateApp();
  return done("Exercício adicionado.");
}

const finishSchema = z.object({
  sessionId: zUuid,
  perceivedEffort: zIntIn(1, 10, "Esforço percebido"),
  notes: zOptionalText(2000),
  /** Duração corrigida pela pessoa (minutos); vazia = calculada automaticamente. */
  durationMin: z.string().trim().max(6).optional(),
});

export async function finishSession(formData: FormData): Promise<ActionResult> {
  const { userId } = await actor();
  const parsed = parse(finishSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const session = await ownedSession(userId, parsed.data.sessionId);
  if (!session) return fail("Treino não encontrado.");
  // Dois toques em "Salvar treino" (ou reenvio depois de cair a conexão): não salva duas vezes.
  if (session.status !== "em_andamento") redirect(`/treino/resumo/${session.id}`);
  let manualSec: number | null = null;
  if (parsed.data.durationMin) {
    manualSec = durationFromMinutes(parsed.data.durationMin);
    if (manualSec === null) return fail(`Informe a duração entre 1 e ${MAX_SESSION_SEC / 60} minutos.`);
  }
  const sets = await db
    .select({
      exerciseId: workoutSets.exerciseId,
      name: exercises.name,
      measure: exercises.measure,
      reps: workoutSets.reps,
      loadKg: workoutSets.loadKg,
      durationSec: workoutSets.durationSec,
      completed: workoutSets.completed,
      completedAt: workoutSets.completedAt,
    })
    .from(workoutSets)
    .innerJoin(exercises, eq(exercises.id, workoutSets.exerciseId))
    .where(eq(workoutSets.sessionId, session.id));
  const done = sets.filter((x) => x.completed);
  if (done.length === 0) return fail("Marque pelo menos uma série como feita ou descarte o treino.");
  // Recordes: comparação com todos os outros treinos concluídos (calculada uma vez e guardada).
  const previous = await getPreviousBests(userId, [...new Set(done.map((x) => x.exerciseId))], session.id);
  const records = detectRecords(sets, previous);
  const now = new Date();
  const automatic = Math.max(
    60,
    sessionDurationSec(
      session.startedAt,
      done.map((x) => x.completedAt).filter((d): d is Date => d instanceof Date),
      now,
    ) - session.pausedSec,
  );
  const durationSec = manualSec ?? automatic;
  // Treino esquecido finalizado depois: o fim fica no horário do treino, não no momento de salvar.
  const finishedAt = new Date(Math.min(now.getTime(), session.startedAt.getTime() + (durationSec + session.pausedSec) * 1000));
  const updated = await db
    .update(workoutSessions)
    .set({ status: "concluida", finishedAt, pausedAt: null, perceivedEffort: parsed.data.perceivedEffort, notes: parsed.data.notes, durationSec, records })
    .where(and(eq(workoutSessions.id, session.id), eq(workoutSessions.status, "em_andamento")))
    .returning({ id: workoutSessions.id });
  if (updated.length > 0) {
    await trackFeature(userId, "treino_concluido");
    // "Atualizar a ficha com as cargas de hoje": só para os exercícios que a pessoa marcou.
    const chosen = formData.getAll("atualizarFicha").filter((v): v is string => typeof v === "string" && isUuid(v));
    if (chosen.length > 0) await applySessionLoadsToPlanFor(userId, { kind: "atleta", name: null }, session.id, chosen);
  }
  revalidateApp();
  redirect(`/treino/resumo/${session.id}`);
}

/** Formulário "Corrigir duração" do resumo e do histórico. */
export async function correctSessionDuration(formData: FormData): Promise<ActionResult> {
  return updateSessionDuration(String(formData.get("sessionId") ?? ""), String(formData.get("minutes") ?? ""));
}

/** Corrige a duração de um treino já concluído (ex.: ficou aberto e foi finalizado depois). */
export async function updateSessionDuration(sessionId: string, minutes: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await ownedSession(userId, sessionId);
  if (!session || session.status !== "concluida") return fail("Treino não encontrado.");
  const durationSec = durationFromMinutes(minutes);
  if (durationSec === null) return fail(`Informe a duração entre 1 e ${MAX_SESSION_SEC / 60} minutos.`);
  await db
    .update(workoutSessions)
    .set({ durationSec, finishedAt: new Date(session.startedAt.getTime() + (durationSec + session.pausedSec) * 1000) })
    .where(eq(workoutSessions.id, session.id));
  revalidateApp();
  return done("Duração corrigida.");
}

/**
 * Troca um exercício durante o treino. As séries ainda não feitas passam para o novo exercício
 * (com a última carga usada nele, se houver); as já feitas continuam registradas. A ficha não
 * muda — para trocar na ficha, edite a ficha.
 */
export async function replaceSessionExercise(sessionId: string, fromExerciseId: string, position: number, toExerciseId: string): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await ownedSession(userId, sessionId);
  if (!session || session.status !== "em_andamento") return fail("Treino não encontrado.");
  if (!isUuid(fromExerciseId) || !isUuid(toExerciseId) || !Number.isInteger(position) || position < 0 || position > 1000) return fail("Exercício não encontrado.");
  if (fromExerciseId === toExerciseId) return done();
  const found = await db
    .select({ id: exercises.id, userId: exercises.userId, archivedAt: exercises.archivedAt, measure: exercises.measure, name: exercises.name })
    .from(exercises)
    .where(or(eq(exercises.id, toExerciseId), eq(exercises.id, fromExerciseId)));
  const target = found.find((e) => e.id === toExerciseId);
  const origin = found.find((e) => e.id === fromExerciseId);
  if (!target || !origin || target.archivedAt || (target.userId && target.userId !== userId)) return fail("Exercício não encontrado.");
  const group = await db
    .select()
    .from(workoutSets)
    .where(and(eq(workoutSets.sessionId, session.id), eq(workoutSets.position, position), inArray(workoutSets.exerciseId, [fromExerciseId, toExerciseId])))
    .orderBy(asc(workoutSets.setNumber));
  const pending = group.filter((x) => x.exerciseId === fromExerciseId && !x.completed);
  if (pending.length === 0) return fail("Todas as séries deste exercício já foram feitas.");
  const base = Math.max(0, ...group.filter((x) => x.exerciseId === toExerciseId).map((x) => x.setNumber));
  const last = await getLastPerformance(userId, [toExerciseId]);
  const loadKg = target.measure === "tempo" ? null : (last.get(toExerciseId)?.loadKg ?? null);
  for (const [i, set] of pending.entries()) {
    await db
      .update(workoutSets)
      .set({
        exerciseId: toExerciseId,
        setNumber: base + i + 1,
        targetReps: targetForMeasure(set.targetReps ?? "10", origin.measure, target.measure),
        loadKg,
        reps: null,
        durationSec: null,
      })
      .where(eq(workoutSets.id, set.id));
  }
  await touchSession(session.id);
  await trackFeature(userId, "exercicio_trocado");
  revalidateApp();
  return done(`${origin.name} trocado por ${target.name} neste treino.`);
}

/** Aplica a carga sugerida às séries ainda não feitas de um exercício do treino. */
export async function applySuggestedLoad(sessionId: string, exerciseId: string, position: number, loadKg: number): Promise<ActionResult> {
  const { userId } = await actor();
  const session = await ownedSession(userId, sessionId);
  if (!session || session.status !== "em_andamento") return fail("Treino não encontrado.");
  if (!isUuid(exerciseId) || !Number.isInteger(position) || position < 0) return fail("Exercício não encontrado.");
  if (typeof loadKg !== "number" || !Number.isFinite(loadKg) || loadKg <= 0 || loadKg > 500) return fail("Carga inválida.");
  const updated = await db
    .update(workoutSets)
    .set({ loadKg: Math.round(loadKg * 2) / 2 })
    .where(and(eq(workoutSets.sessionId, session.id), eq(workoutSets.exerciseId, exerciseId), eq(workoutSets.position, position), eq(workoutSets.completed, false)))
    .returning({ id: workoutSets.id });
  if (updated.length === 0) return fail("Não há séries pendentes neste exercício.");
  await touchSession(session.id);
  revalidateApp();
  return done(`Carga de ${formatKg(loadKg)} nas próximas séries.`);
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
  await syncGymDaysFor(userId);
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
  await syncGymDaysFor(userId);
  revalidateApp();
  return done("Ficha atualizada.");
}

export async function togglePlanActive(planId: string, active: boolean): Promise<ActionResult> {
  const { userId } = await actor();
  if (!isUuid(planId)) return fail("Ficha não encontrada.");
  if (!(await setPlanActiveFor(userId, planId, active))) return fail("Ficha não encontrada.");
  await syncGymDaysFor(userId);
  revalidateApp();
  return done(active ? "Ficha ativada." : "Ficha arquivada.");
}

export async function duplicatePlan(planId: string): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  if (!isUuid(planId)) return fail("Ficha não encontrada.");
  const id = await duplicatePlanFor(userId, a, planId);
  if (!id) return fail("Ficha não encontrada.");
  await trackFeature(userId, "ficha_duplicada");
  revalidateApp();
  redirect(`/treino/fichas/${id}?copia=1`);
}

export async function deletePlan(planId: string): Promise<ActionResult> {
  const { userId } = await actor();
  if (!isUuid(planId)) return fail("Ficha não encontrada.");
  if (!(await deletePlanFor(userId, planId))) return fail("Ficha não encontrada.");
  await syncGymDaysFor(userId);
  revalidateApp();
  redirect("/treino/fichas");
}

export async function addPlanItem(formData: FormData): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  const planId = parse(zUuid, formData.get("planId"));
  if (!planId.ok) return fail(planId.error);
  const exercise = exerciseInput(formData);
  if (!exercise) return fail("Informe o nome do exercício.");
  const parsed = planItemFrom(formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const result = await addPlanItemFor(userId, a, planId.data, exercise, parsed.data);
  if (result !== "ok") return fail(result === "plan" ? "Ficha não encontrada." : "Exercício não encontrado.");
  revalidateApp();
  return done("Exercício adicionado à ficha.");
}

export async function updatePlanItem(formData: FormData): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = planItemFrom(formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const rename = formData.get("exerciseName");
  if (!(await updatePlanItemFor(userId, a, id.data, parsed.data, typeof rename === "string" ? rename : null))) return fail("Item não encontrado.");
  revalidateApp();
  return done("Exercício atualizado.");
}

export async function duplicatePlanItem(itemId: string): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  if (!isUuid(itemId)) return fail("Item não encontrado.");
  if (!(await duplicatePlanItemFor(userId, a, itemId))) return fail("Item não encontrado.");
  revalidateApp();
  return done("Exercício duplicado logo abaixo.");
}

export async function replacePlanItemExercise(formData: FormData): Promise<ActionResult> {
  const { userId, actor: a } = await actor();
  const id = parse(zUuid, formData.get("id"));
  const exerciseId = parse(zUuid, formData.get("exerciseId"));
  if (!id.ok) return fail("Item não encontrado.");
  if (!exerciseId.ok) return fail("Escolha um exercício.");
  const result = await replacePlanItemExerciseFor(userId, a, id.data, exerciseId.data);
  if (result !== "ok") return fail(result === "item" ? "Item não encontrado." : "Exercício não encontrado.");
  await trackFeature(userId, "exercicio_trocado");
  revalidateApp();
  return done("Exercício trocado na ficha.");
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
  await syncGymDaysFor(user.id);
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
