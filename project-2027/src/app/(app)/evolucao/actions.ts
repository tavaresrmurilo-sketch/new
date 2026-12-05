"use server";

import { and, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { competitionResults, competitions, diveScores, goals, journalEntries, personalRecords, qualifyingStandards } from "@/lib/db/schema";
import { DIVE_EVENTS } from "@/lib/profile-defaults";
import { computeDiveTotal, isValidDiveCode, normalizeDiveCode } from "@/lib/sports/dive";
import { formToObject, splitList, zDate, zOptionalDate, zOptionalNumber, zOptionalText, zUuid } from "@/lib/validation";

const zEvent = z.enum(DIVE_EVENTS.map((e) => e.value) as [string, ...string[]], { error: "Escolha a prova." });
const zLevel = z.enum(["regional", "estadual", "nacional", "sul_americano", "pan_americano", "internacional", "mundial", "outro"]);
const zCompStatus = z.enum(["planejada", "confirmada", "concluida", "cancelada"]);

async function uid() {
  const { user } = await getContext();
  return user.id;
}

/* ------------------------------- Competições ------------------------------- */

const competitionSchema = z
  .object({
    name: z.string().trim().min(2, { error: "Informe o nome da competição." }).max(120),
    location: zOptionalText(120),
    startDate: zDate,
    endDate: zOptionalDate,
    level: zLevel,
    status: zCompStatus,
    notes: zOptionalText(1000),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, { error: "A data final não pode ser antes da inicial.", path: ["endDate"] });

export async function createCompetition(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(competitionSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const [row] = await db.insert(competitions).values({ userId, ...parsed.data }).returning({ id: competitions.id });
  revalidateApp();
  redirect(`/evolucao/competicoes/${row.id}`);
}

export async function updateCompetition(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(competitionSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const updated = await db
    .update(competitions)
    .set(parsed.data)
    .where(and(eq(competitions.id, id.data), eq(competitions.userId, userId)))
    .returning({ id: competitions.id });
  if (updated.length === 0) return fail("Competição não encontrada.");
  revalidateApp();
  return done("Competição atualizada.");
}

export async function deleteCompetition(id: string): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(competitions).where(and(eq(competitions.id, parsed.data), eq(competitions.userId, userId)));
  revalidateApp();
  redirect("/evolucao/competicoes");
}

const resultSchema = z.object({
  competitionId: zUuid,
  event: zEvent,
  ageGroup: zOptionalText(40),
  placement: zOptionalNumber(1, 500),
  totalScore: zOptionalNumber(0, 2000),
  medal: z.enum(["", "ouro", "prata", "bronze"]).optional(),
  notes: zOptionalText(500),
});

export async function addResult(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(resultSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const [comp] = await db
    .select({ id: competitions.id })
    .from(competitions)
    .where(and(eq(competitions.id, parsed.data.competitionId), eq(competitions.userId, userId)))
    .limit(1);
  if (!comp) return fail("Competição não encontrada.");
  const { placement, medal, ...rest } = parsed.data;
  await db.insert(competitionResults).values({
    userId,
    ...rest,
    placement: placement === null ? null : Math.round(placement),
    medal: medal || null,
  });
  // Um resultado registrado indica que a competição aconteceu.
  await db
    .update(competitions)
    .set({ status: "concluida" })
    .where(and(eq(competitions.id, comp.id), inArray(competitions.status, ["planejada", "confirmada"])));
  revalidateApp();
  return done(medal ? "Resultado e medalha registrados!" : "Resultado registrado.");
}

export async function deleteResult(id: string): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(competitionResults).where(and(eq(competitionResults.id, parsed.data), eq(competitionResults.userId, userId)));
  revalidateApp();
  return done("Resultado removido.");
}

/* ---------------------------------- Saltos --------------------------------- */

const diveSchema = z.object({
  date: zDate,
  context: z.enum(["treino", "simulado", "competicao"]),
  competitionId: z.union([zUuid, z.literal("")]).optional(),
  event: zEvent,
  diveCode: z.string().trim().min(3, { error: "Informe o código do salto." }).max(6),
  difficulty: zOptionalNumber(1, 5),
  mode: z.enum(["arbitros", "total"]),
  judges: z.array(z.string()).max(7),
  totalScore: zOptionalNumber(0, 200),
  notes: zOptionalText(500),
});

export async function logDive(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(diveSchema, formToObject(formData, ["judges"]));
  if (!parsed.ok) return fail(parsed.error);
  const code = normalizeDiveCode(parsed.data.diveCode);
  if (!isValidDiveCode(code)) return fail("Código de salto inválido. Use a numeração oficial, ex.: 105B, 5132D, 403C.");
  if (parsed.data.difficulty === null) return fail("Informe o grau de dificuldade (GD) do salto.");
  let judgeScores: number[] = [];
  let total: number;
  if (parsed.data.mode === "arbitros") {
    judgeScores = parsed.data.judges.filter((j) => j.trim() !== "").map((j) => Number(j.replace(",", ".")));
    const result = computeDiveTotal(judgeScores, parsed.data.difficulty);
    if (!result) return fail("Informe 3, 5 ou 7 notas de 0 a 10 (de meio em meio ponto).");
    total = result.total;
  } else {
    if (parsed.data.totalScore === null) return fail("Informe a nota total do salto.");
    total = Math.round(parsed.data.totalScore * 100) / 100;
  }
  let competitionId: string | null = null;
  if (parsed.data.competitionId) {
    const [comp] = await db
      .select({ id: competitions.id })
      .from(competitions)
      .where(and(eq(competitions.id, parsed.data.competitionId), eq(competitions.userId, userId)))
      .limit(1);
    competitionId = comp?.id ?? null;
  }
  await db.insert(diveScores).values({
    userId,
    date: parsed.data.date,
    context: parsed.data.context,
    competitionId,
    event: parsed.data.event,
    diveCode: code,
    difficulty: parsed.data.difficulty,
    judgeScores,
    totalScore: total,
    notes: parsed.data.notes,
  });
  revalidateApp();
  return done(`${code}: ${total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} pontos registrados.`);
}

export async function deleteDive(id: string): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(diveScores).where(and(eq(diveScores.id, parsed.data), eq(diveScores.userId, userId)));
  revalidateApp();
  return done("Salto removido.");
}

/* --------------------------------- Recordes -------------------------------- */

const recordSchema = z.object({
  name: z.string().trim().min(2, { error: "Dê um nome ao recorde." }).max(80),
  category: z.enum(["salto", "forca", "fisico", "outro"]),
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
  category: z.enum(["esportiva", "competicao", "fisica", "tecnica", "pessoal", "escola"]),
  targetValue: zOptionalNumber(-100000, 100000),
  currentValue: zOptionalNumber(-100000, 100000),
  unit: zOptionalText(20),
  targetDate: zOptionalDate,
});

export async function createGoal(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(goalSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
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

/* ---------------------------------- Índices -------------------------------- */

const standardSchema = z.object({
  competition: z.string().trim().min(2, { error: "Informe a competição do índice." }).max(120),
  event: zEvent,
  ageGroup: zOptionalText(40),
  requiredScore: zOptionalNumber(0, 2000),
  validFrom: zOptionalDate,
  deadline: zOptionalDate,
  source: zOptionalText(300),
  notes: zOptionalText(500),
});

export async function createStandard(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(standardSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.requiredScore === null) return fail("Informe a pontuação exigida pelo índice.");
  await db.insert(qualifyingStandards).values({ userId, ...parsed.data, requiredScore: parsed.data.requiredScore });
  revalidateApp();
  return done("Índice cadastrado.");
}

export async function updateStandard(formData: FormData): Promise<ActionResult> {
  const userId = await uid();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(standardSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.requiredScore === null) return fail("Informe a pontuação exigida pelo índice.");
  const updated = await db
    .update(qualifyingStandards)
    .set({ ...parsed.data, requiredScore: parsed.data.requiredScore })
    .where(and(eq(qualifyingStandards.id, id.data), eq(qualifyingStandards.userId, userId)))
    .returning({ id: qualifyingStandards.id });
  if (updated.length === 0) return fail("Índice não encontrado.");
  revalidateApp();
  return done("Índice atualizado.");
}

export async function deleteStandard(id: string): Promise<ActionResult> {
  const userId = await uid();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(qualifyingStandards).where(and(eq(qualifyingStandards.id, parsed.data), eq(qualifyingStandards.userId, userId)));
  revalidateApp();
  return done("Índice removido.");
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
  const id = formData.get("id");
  const values = {
    date: parsed.data.date,
    title: parsed.data.title,
    content: parsed.data.content,
    mood: parsed.data.mood === null ? null : Math.round(parsed.data.mood),
    energy: parsed.data.energy === null ? null : Math.round(parsed.data.energy),
    tags: splitList(parsed.data.tags, 8).map((t) => t.toLowerCase().replace(/^#/, "").slice(0, 24)),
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
