"use server";

import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import {
  addPlanItemFor,
  createPlanFor,
  duplicatePlanItemFor,
  movePlanItemFor,
  exerciseInput,
  planItemFrom,
  planSchema,
  removePlanItemFor,
  replacePlanItemExerciseFor,
  roomForPlans,
  syncGymDaysFor,
  updatePlanFor,
  updatePlanItemFor,
  type Actor,
} from "@/lib/training/plan-mutations";
import { takeSlot } from "@/lib/auth/rate-limit";
import { isEnabled } from "@/lib/flags";
import { LIMITS, PLAN_ITEMS_FULL, PLANS_FULL } from "@/lib/limits";
import { resolveShareLink } from "@/lib/share-links";
import { formToObject, zUuid } from "@/lib/validation";

/**
 * Ações do link do profissional. O token vem ligado a cada ação (bind no servidor) e é
 * conferido de novo a cada chamada: link revogado ou vencido para de funcionar na hora.
 */

const EXPIRED = "Este link expirou ou foi revogado. Peça um novo a quem compartilhou.";

async function access(token: string): Promise<{ ok: true; userId: string; actor: Actor } | { ok: false; error: string }> {
  const link = typeof token === "string" && (await isEnabled("link_profissional")) ? await resolveShareLink(token) : null;
  if (!link) return fail(EXPIRED);
  if (!(await takeSlot(`profissional:${link.id}`, LIMITS.instructorChangesPerHour, 60))) return fail("Muitas alterações seguidas. Aguarde alguns minutos.");
  return { ok: true, userId: link.userId, actor: { kind: "instrutor", name: link.label } };
}

export async function instructorCreatePlan(token: string, formData: FormData): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const parsed = parse(planSchema, formToObject(formData, ["weekdays"]));
  if (!parsed.ok) return fail(parsed.error);
  if (!(await roomForPlans(a.userId))) return fail(PLANS_FULL);
  await createPlanFor(a.userId, a.actor, parsed.data);
  await syncGymDaysFor(a.userId);
  revalidateApp();
  return done("Ficha criada.");
}

export async function instructorUpdatePlan(token: string, formData: FormData): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(planSchema, formToObject(formData, ["weekdays"]));
  if (!parsed.ok) return fail(parsed.error);
  if (!(await updatePlanFor(a.userId, a.actor, id.data, parsed.data))) return fail("Ficha não encontrada.");
  await syncGymDaysFor(a.userId);
  revalidateApp();
  return done("Ficha atualizada.");
}

export async function instructorAddItem(token: string, formData: FormData): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const planId = parse(zUuid, formData.get("planId"));
  if (!planId.ok) return fail(planId.error);
  const exercise = exerciseInput(formData);
  if (!exercise) return fail("Informe o nome do exercício.");
  const parsed = planItemFrom(formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const result = await addPlanItemFor(a.userId, a.actor, planId.data, exercise, parsed.data);
  if (result !== "ok") return fail(result === "full" ? PLAN_ITEMS_FULL : result === "plan" ? "Ficha não encontrada." : "Exercício não encontrado.");
  revalidateApp();
  return done("Exercício adicionado à ficha.");
}

export async function instructorUpdateItem(token: string, formData: FormData): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = planItemFrom(formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const rename = formData.get("exerciseName");
  if (!(await updatePlanItemFor(a.userId, a.actor, id.data, parsed.data, typeof rename === "string" ? rename : null))) return fail("Item não encontrado.");
  revalidateApp();
  return done("Exercício atualizado.");
}

export async function instructorReplaceItem(token: string, formData: FormData): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const id = parse(zUuid, formData.get("id"));
  const exerciseId = parse(zUuid, formData.get("exerciseId"));
  if (!id.ok) return fail("Item não encontrado.");
  if (!exerciseId.ok) return fail("Escolha um exercício.");
  const result = await replacePlanItemExerciseFor(a.userId, a.actor, id.data, exerciseId.data);
  if (result !== "ok") return fail(result === "item" ? "Item não encontrado." : "Exercício não encontrado.");
  revalidateApp();
  return done("Exercício trocado na ficha.");
}

export async function instructorRemoveItem(token: string, itemId: string): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const id = parse(zUuid, itemId);
  if (!id.ok) return fail(id.error);
  if (!(await removePlanItemFor(a.userId, a.actor, id.data))) return fail("Item não encontrado.");
  revalidateApp();
  return done("Exercício removido da ficha.");
}

export async function instructorMoveItem(token: string, itemId: string, direction: "up" | "down"): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const id = parse(zUuid, itemId);
  if (!id.ok) return fail(id.error);
  if (direction !== "up" && direction !== "down") return fail("Direção inválida.");
  if (!(await movePlanItemFor(a.userId, a.actor, id.data, direction))) return fail("Item não encontrado.");
  revalidateApp();
  return done();
}

export async function instructorDuplicateItem(token: string, itemId: string): Promise<ActionResult> {
  const a = await access(token);
  if (!a.ok) return a;
  const id = parse(zUuid, itemId);
  if (!id.ok) return fail(id.error);
  const result = await duplicatePlanItemFor(a.userId, a.actor, id.data);
  if (result !== "ok") return fail(result === "full" ? PLAN_ITEMS_FULL : "Item não encontrado.");
  revalidateApp();
  return done("Exercício duplicado logo abaixo.");
}
