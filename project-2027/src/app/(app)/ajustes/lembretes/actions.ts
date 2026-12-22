"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { done, fail, parse, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { timeToMinutes } from "@/lib/dates";
import { db } from "@/lib/db";
import { notificationLog, snoozedReminders } from "@/lib/db/schema";
import { getTodayReminders } from "@/lib/reminders-today";

const zKey = z.string().min(3).max(200);

/** Lembrete de hoje da própria conta, recalculado no servidor (nunca confia no que veio da tela). */
async function findToday(key: string) {
  const { user, profile } = await getActionContext();
  const today = await getTodayReminders({ profile, birthDate: user.birthDate });
  const item = today.items.find((r) => r.key === key);
  return { user, profile, today, item };
}

/** Pula um lembrete só hoje (amanhã ele volta normalmente). */
export async function skipReminderToday(key: string): Promise<ActionResult> {
  const parsed = parse(zKey, key);
  if (!parsed.ok) return fail(parsed.error);
  const { user, item } = await findToday(parsed.data);
  if (!item) return fail("Esse lembrete não está na lista de hoje.");
  if (item.status === "enviado") return fail("Esse lembrete já foi enviado.");
  if (item.status !== "proximo" && item.status !== "perdido") return fail("Esse lembrete já foi ajustado hoje.");
  await db.insert(notificationLog).values({ userId: user.id, key: item.key, status: "pulado" }).onConflictDoNothing();
  revalidatePath("/ajustes/lembretes");
  return done(`"${item.title}" pulado hoje.`);
}

/** Adia um lembrete de hoje: o original não sai e um novo sai no horário escolhido. */
export async function snoozeReminderToday(key: string, minutes: number): Promise<ActionResult> {
  const parsed = parse(z.object({ key: zKey, minutes: z.union([z.literal(30), z.literal(60), z.literal(120)]) }), { key, minutes });
  if (!parsed.ok) return fail(parsed.error);
  const { user, profile, today, item } = await findToday(parsed.data.key);
  if (!item) return fail("Esse lembrete não está na lista de hoje.");
  if (item.status !== "proximo" && item.status !== "perdido") return fail(item.status === "enviado" ? "Esse lembrete já foi enviado." : "Esse lembrete já foi ajustado hoje.");
  const base = Math.max(today.nowMinutes, item.at);
  const target = base + parsed.data.minutes;
  const sleep = timeToMinutes(profile.sleepTime);
  const dayEnd = sleep > timeToMinutes(profile.wakeTime) ? sleep : 24 * 60 - 1;
  if (target > dayEnd) return fail("Esse horário passaria da sua hora de dormir. Pule o lembrete por hoje, se preferir.");
  const sendAt = new Date(today.dayStart.getTime() + target * 60_000);
  await db.transaction(async (tx) => {
    await tx.insert(notificationLog).values({ userId: user.id, key: item.key, status: "adiado" }).onConflictDoNothing();
    await tx.insert(snoozedReminders).values({ userId: user.id, title: item.title, body: item.body, url: item.url, tag: item.tag, reminderKey: item.key, sendAt });
  });
  revalidatePath("/ajustes/lembretes");
  const hh = String(Math.floor(target / 60)).padStart(2, "0");
  const mm = String(target % 60).padStart(2, "0");
  return done(`"${item.title}" adiado para as ${hh}:${mm}.`);
}

/** Desfaz o "pular" ou o "adiar" de hoje. */
export async function restoreReminderToday(key: string): Promise<ActionResult> {
  const parsed = parse(zKey, key);
  if (!parsed.ok) return fail(parsed.error);
  const { user } = await getActionContext();
  await db.transaction(async (tx) => {
    await tx.delete(notificationLog).where(and(eq(notificationLog.userId, user.id), eq(notificationLog.key, parsed.data), inArray(notificationLog.status, ["pulado", "adiado"])));
    await tx.delete(snoozedReminders).where(and(eq(snoozedReminders.userId, user.id), eq(snoozedReminders.reminderKey, parsed.data)));
  });
  revalidatePath("/ajustes/lembretes");
  return done("Lembrete restaurado.");
}
