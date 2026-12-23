"use server";

import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { countText } from "@/lib/action-quota";
import { trackFeature } from "@/lib/activity";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { addDays, isValidDate, sleepDurationMinutes } from "@/lib/dates";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { hydrationLogs, mobilityLogs, profiles, restDays, sleepLogs, wellnessCheckins } from "@/lib/db/schema";
import { checkinColumns, sleepColumns } from "@/lib/health-numbers";
import { sanitizeContainers, waterGoalRange } from "@/lib/hydration";
import { findRoutine } from "@/lib/recovery/mobility";
import { checkbox, formToObject, zDate, zIntIn, zOptionalText, zTime, zUuid } from "@/lib/validation";

/**
 * Registra água. `clientId` (gerado no aparelho) torna o registro idempotente: se ele foi feito
 * offline e é reenviado ao reconectar, não duplica.
 */
export async function addWater(amountMl: number, date?: string, clientId?: string): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const day = date && isValidDate(date) && date <= today && date >= addDays(today, -2) ? date : today;
  if (!Number.isInteger(amountMl) || amountMl < 50 || amountMl > 2000) return fail("Quantidade inválida.");
  const cid = typeof clientId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(clientId) ? clientId : null;
  const inserted = await db.insert(hydrationLogs).values({ userId: user.id, date: day, amountMl, clientId: cid }).onConflictDoNothing().returning({ id: hydrationLogs.id });
  if (inserted.length === 0) return done(); // já registrado (reenvio)
  await trackFeature(user.id, "agua");
  revalidateApp();
  return done(`+${amountMl} ml registrados.`);
}

export async function addWaterForm(formData: FormData): Promise<ActionResult> {
  const parsed = parse(zIntIn(50, 2000, "Quantidade"), formData.get("amount"));
  if (!parsed.ok) return fail(parsed.error);
  return addWater(parsed.data);
}

/** Desfaz o último registro de água de hoje (toque errado no botão). */
export async function undoLastWater(): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const [last] = await db
    .select({ id: hydrationLogs.id, amountMl: hydrationLogs.amountMl })
    .from(hydrationLogs)
    .where(and(eq(hydrationLogs.userId, user.id), eq(hydrationLogs.date, today)))
    .orderBy(desc(hydrationLogs.createdAt))
    .limit(1);
  if (!last) return fail("Nenhum registro de hoje para desfazer.");
  await db.delete(hydrationLogs).where(and(eq(hydrationLogs.id, last.id), eq(hydrationLogs.userId, user.id)));
  revalidateApp();
  return done(`${last.amountMl} ml removidos.`);
}

/** Meta diária (dentro da faixa segura para a idade) e recipientes do registro rápido. */
export async function saveWaterSettings(formData: FormData): Promise<ActionResult> {
  const { user, age } = await getActionContext();
  const range = waterGoalRange(age);
  const goal = parse(zIntIn(range.min, range.max, "Meta diária"), formData.get("goal"));
  if (!goal.ok) return fail(`${goal.error} Use entre ${range.min} e ${range.max} ml.`);
  const labels = formData.getAll("label").map(String);
  const mls = formData.getAll("ml").map(String);
  const containers = sanitizeContainers(labels.map((label, i) => ({ label, ml: mls[i] })));
  if (containers.length === 0) return fail("Cadastre pelo menos um recipiente (nome e ml entre 50 e 2000).");
  await db.update(profiles).set({ hydrationGoalMl: goal.data, waterContainers: containers, updatedAt: new Date() }).where(eq(profiles.userId, user.id));
  revalidateApp();
  return done("Hidratação atualizada.");
}

export async function deleteWater(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  await db.delete(hydrationLogs).where(and(eq(hydrationLogs.id, parsedId.data), eq(hydrationLogs.userId, user.id)));
  revalidateApp();
  return done("Registro removido.");
}

const checkinSchema = z.object({
  date: zDate,
  energy: zIntIn(1, 5, "Energia"),
  soreness: zIntIn(1, 5, "Dor muscular"),
  mood: zIntIn(1, 5, "Humor"),
  stress: zIntIn(1, 5, "Estresse"),
  painNotes: zOptionalText(500),
  notes: zOptionalText(1000),
});

export async function saveCheckin(formData: FormData): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const parsed = parse(checkinSchema, { date: today, ...formToObject(formData) });
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.date > today) return fail("Data inválida.");
  const { date, painNotes, notes, ...answers } = parsed.data;
  await countText(user.id, painNotes, notes);
  const pain = checkbox(formData, "pain");
  const seal = sealFor(user.id);
  const values = { date, ...checkinColumns(user.id, { ...answers, pain }), painNotes: seal(pain ? painNotes : null), notes: seal(notes) };
  await db
    .insert(wellnessCheckins)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({ target: [wellnessCheckins.userId, wellnessCheckins.date], set: values });
  await trackFeature(user.id, "checkin");
  revalidateApp();
  return done(pain ? "Check-in salvo. Com dor, não treine: descanse e, se continuar, procure um profissional de saúde." : "Check-in salvo.");
}

const sleepSchema = z.object({
  date: zDate,
  bedtime: zTime,
  wakeTime: zTime,
  quality: zIntIn(1, 5, "Qualidade"),
  notes: zOptionalText(500),
});

export async function saveSleep(formData: FormData): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const parsed = parse(sleepSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.date > today) return fail("Registre o sono a partir da manhã em que acordou.");
  const durationMin = sleepDurationMinutes(parsed.data.bedtime, parsed.data.wakeTime);
  if (durationMin < 60 || durationMin > 16 * 60) return fail("Confira os horários: a duração ficou fora do esperado.");
  const { date, bedtime, wakeTime, quality, notes } = parsed.data;
  const values = { date, ...sleepColumns(user.id, { bedtime, wakeTime, durationMin, quality }), notes: sealFor(user.id)(notes) };
  await db
    .insert(sleepLogs)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({ target: [sleepLogs.userId, sleepLogs.date], set: values });
  await trackFeature(user.id, "sono");
  revalidateApp();
  const h = Math.floor(durationMin / 60);
  const m = durationMin % 60;
  return done(`Sono registrado: ${h} h ${String(m).padStart(2, "0")}.`);
}

export async function deleteSleep(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  await db.delete(sleepLogs).where(and(eq(sleepLogs.id, parsedId.data), eq(sleepLogs.userId, user.id)));
  revalidateApp();
  return done("Registro de sono removido.");
}

const restSchema = z.object({
  date: zDate,
  type: z.enum(["total", "ativo"]),
  notes: zOptionalText(300),
});

export async function setRestDay(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(restSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  const values = { type: parsed.data.type, notes: sealFor(user.id)(parsed.data.notes) };
  await db
    .insert(restDays)
    .values({ userId: user.id, date: parsed.data.date, ...values })
    .onConflictDoUpdate({ target: [restDays.userId, restDays.date], set: values });
  revalidateApp();
  return done("Dia de descanso marcado.");
}

export async function removeRestDay(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  await db.delete(restDays).where(and(eq(restDays.id, parsedId.data), eq(restDays.userId, user.id)));
  revalidateApp();
  return done("Descanso removido.");
}

export async function logMobility(slug: string, minutes: number): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const routine = findRoutine(slug);
  if (!routine) return fail("Rotina não encontrada.");
  const durationMin = Math.max(1, Math.min(120, Math.round(minutes)));
  await db.insert(mobilityLogs).values({ userId: user.id, date: today, routineSlug: routine.slug, durationMin });
  await trackFeature(user.id, "mobilidade");
  revalidateApp();
  return done("Rotina de mobilidade registrada.");
}

export async function deleteMobilityLog(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  await db.delete(mobilityLogs).where(and(eq(mobilityLogs.id, parsedId.data), eq(mobilityLogs.userId, user.id)));
  revalidateApp();
  return done("Registro removido.");
}
