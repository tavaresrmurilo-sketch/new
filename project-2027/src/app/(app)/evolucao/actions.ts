"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { countText } from "@/lib/action-quota";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { goals, journalEntries, personalRecords } from "@/lib/db/schema";
import { GOAL_CATEGORIES, PR_CATEGORIES } from "@/lib/labels";
import { formToObject, splitList, zDate, zOptionalDate, zOptionalNumber, zOptionalText, zUuid } from "@/lib/validation";

/*
 * Evolução pessoal: recordes, metas e diário. As tabelas de competições, notas e índices
 * de versões anteriores continuam no banco (e na exportação), mas não são mais editadas aqui.
 */

async function uid() {
  const { user } = await getActionContext();
  return user.id;
}

/* --------------------------------- Recordes -------------------------------- */

const recordSchema = z.object({
  name: z.string().trim().min(2, { error: "Dê um nome ao recorde." }).max(80),
  category: z.enum(PR_CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  value: zOptionalNumber(-100000, 100000),
  unit: z.string().trim().min(1, { error: "Informe a unidade." }).max(20),
  betterDirection: z.enum(["maior", "menor"]),
  date: zDate,
  notes: zOptionalText(500),
});

export async function createRecord(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(recordSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.value === null) return fail("Informe o valor.");
  await db.insert(personalRecords).values({ userId, ...parsed.data, value: parsed.data.value });
  revalidateApp();
  return done("Marca registrada.");
}

export async function deleteRecord(id: string): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(personalRecords).where(and(eq(personalRecords.id, parsed.data), eq(personalRecords.userId, userId)));
  revalidateApp();
  return done("Marca removida.");
}

/* ----------------------------------- Metas --------------------------------- */

const goalSchema = z.object({
  title: z.string().trim().min(3, { error: "Escreva a meta." }).max(120),
  description: zOptionalText(1000),
  category: z.enum(GOAL_CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  targetValue: zOptionalNumber(-100000, 100000),
  currentValue: zOptionalNumber(-100000, 100000),
  unit: zOptionalText(20),
  targetDate: zOptionalDate,
});

export async function createGoal(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(goalSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  await countText(userId, parsed.data.description);
  await db.insert(goals).values({ userId, ...parsed.data });
  revalidateApp();
  return done("Meta criada. Bora!");
}

export async function updateGoal(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(goalSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  await countText(userId, parsed.data.description);
  const updated = await db
    .update(goals)
    .set(parsed.data)
    .where(and(eq(goals.id, id.data), eq(goals.userId, userId)))
    .returning({ id: goals.id });
  if (updated.length === 0) return fail("Meta não encontrada.");
  revalidateApp();
  return done("Meta atualizada.");
}

export async function updateGoalProgress(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(z.object({ id: zUuid, currentValue: zOptionalNumber(-100000, 100000) }), formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  await db
    .update(goals)
    .set({ currentValue: parsed.data.currentValue })
    .where(and(eq(goals.id, parsed.data.id), eq(goals.userId, userId)));
  revalidateApp();
  return done("Progresso atualizado.");
}

export async function setGoalStatus(id: string, status: "ativa" | "concluida" | "pausada"): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(z.object({ id: zUuid, status: z.enum(["ativa", "concluida", "pausada"]) }), { id, status });
  if (!parsed.ok) return fail(parsed.error);
  await db
    .update(goals)
    .set({ status: parsed.data.status, completedAt: parsed.data.status === "concluida" ? new Date() : null })
    .where(and(eq(goals.id, parsed.data.id), eq(goals.userId, userId)));
  revalidateApp();
  return done(status === "concluida" ? "Meta concluída! Parabéns!" : status === "pausada" ? "Meta pausada." : "Meta reativada.");
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(goals).where(and(eq(goals.id, parsed.data), eq(goals.userId, userId)));
  revalidateApp();
  return done("Meta removida.");
}

/* ---------------------------------- Diário --------------------------------- */

const journalSchema = z.object({
  date: zDate,
  title: zOptionalText(120),
  content: z.string().trim().min(2, { error: "Escreva alguma coisa no diário." }).max(5000),
  mood: zOptionalNumber(1, 5),
  energy: zOptionalNumber(1, 5),
  tags: z.string().optional(),
});

export async function saveJournal(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(journalSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  await countText(userId, parsed.data.content);
  const id = formData.get("id");
  const seal = sealFor(userId);
  const values = {
    date: parsed.data.date,
    title: seal(parsed.data.title),
    content: seal(parsed.data.content),
    mood: parsed.data.mood === null ? null : Math.round(parsed.data.mood),
    energy: parsed.data.energy === null ? null : Math.round(parsed.data.energy),
    tags: seal(splitList(parsed.data.tags, 8).map((t) => t.toLowerCase().replace(/^#/, "").slice(0, 24))),
  };
  if (typeof id === "string" && id) {
    const idParsed = parse(zUuid, id);
    if (!idParsed.ok) return fail(idParsed.error);
    const updated = await db
      .update(journalEntries)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(journalEntries.id, idParsed.data), eq(journalEntries.userId, userId)))
      .returning({ id: journalEntries.id });
    if (updated.length === 0) return fail("Registro não encontrado.");
    revalidateApp();
    return done("Diário atualizado.");
  }
  await db.insert(journalEntries).values({ userId, ...values });
  revalidateApp();
  return done("Registro salvo no diário.");
}

export async function deleteJournal(id: string): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(journalEntries).where(and(eq(journalEntries.id, parsed.data), eq(journalEntries.userId, userId)));
  revalidateApp();
  return done("Registro removido.");
}
