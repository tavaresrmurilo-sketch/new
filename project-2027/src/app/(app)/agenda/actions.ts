"use server";

import { and, eq, max } from "drizzle-orm";
import { z } from "zod";
import { countText } from "@/lib/action-quota";
import { trackFeature } from "@/lib/activity";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { addDays, addMonths, isValidDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { events, habitLogs, habits, profiles, tasks, type MealTimes } from "@/lib/db/schema";
import { deleteGoogleEvent, getGoogleAccount, pushEventToGoogle } from "@/lib/google";
import { EVENT_CATEGORIES, TASK_CATEGORIES } from "@/lib/labels";
import { followWorkoutInForm, MEAL_SLOTS } from "@/lib/nutrition/slots";
import { checkbox, formToObject, zDate, zIntIn, zOptionalDate, zOptionalText, zOptionalTime, zRequiredText, zTime, zUuid, zWeekdays } from "@/lib/validation";

/* ------------------------------- Compromissos ------------------------------ */

const eventSchema = z
  .object({
    title: zRequiredText("o título", 120),
    category: z.enum(EVENT_CATEGORIES.map((c) => c.value) as [string, ...string[]]),
    date: zDate,
    startTime: zOptionalTime,
    endTime: zOptionalTime,
    location: zOptionalText(160),
    notes: zOptionalText(2000),
    recurrence: z.enum(["none", "daily", "weekdays", "weekly", "monthly"]),
    recurrenceDays: zWeekdays,
    recurrenceUntil: zOptionalDate,
    reminderMinutes: z
      .string()
      .optional()
      .transform((v) => (v === undefined || v === "" ? null : Number(v)))
      .refine((v) => v === null || (Number.isInteger(v) && v >= -1 && v <= 10080), { error: "Lembrete inválido." }),
  })
  .refine((d) => !d.endTime || !d.startTime || d.endTime > d.startTime, { error: "O fim precisa ser depois do início." })
  .refine((d) => !d.recurrenceUntil || d.recurrenceUntil >= d.date, { error: "A repetição precisa terminar depois da data inicial." });

function eventValues(formData: FormData) {
  const parsed = parse(eventSchema, formToObject(formData, ["recurrenceDays"]));
  if (!parsed.ok) return parsed;
  const allDay = checkbox(formData, "allDay") || !parsed.data.startTime;
  return {
    ok: true as const,
    data: {
      ...parsed.data,
      allDay,
      startTime: allDay ? null : parsed.data.startTime,
      endTime: allDay ? null : parsed.data.endTime,
      syncGoogle: checkbox(formData, "syncGoogle"),
    },
  };
}

/**
 * Envia (ou retira) o compromisso do Google Agenda. Devolve o motivo quando o envio não deu certo,
 * para a mensagem da tela dizer a verdade; o compromisso no app fica salvo de qualquer forma.
 */
async function syncToGoogle(userId: string, eventId: string, tz: string): Promise<string | null> {
  const [event] = await db.select().from(events).where(and(eq(events.id, eventId), eq(events.userId, userId))).limit(1);
  if (!event) return null;
  if (!event.syncGoogle) {
    if (event.googleEventId) {
      await deleteGoogleEvent(userId, event.googleEventId);
      await db.update(events).set({ googleEventId: null }).where(eq(events.id, event.id));
    }
    return null;
  }
  if (!(await getGoogleAccount(userId))) return "Conecte o Google Agenda em Ajustes para enviar compromissos.";
  const result = await pushEventToGoogle(userId, event, tz);
  if (!result.ok) return result.message;
  if (result.id !== event.googleEventId) await db.update(events).set({ googleEventId: result.id }).where(eq(events.id, event.id));
  return null;
}

function withGoogleWarning(message: string, warning: string | null): string {
  return warning ? `${message} Não foi enviado ao Google Agenda: ${warning}` : message;
}

export async function createEvent(formData: FormData): Promise<ActionResult> {
  const { user, tz } = await getActionContext();
  const values = eventValues(formData);
  if (!values.ok) return fail(values.error);
  await countText(user.id, values.data.notes);
  const [row] = await db.insert(events).values({ userId: user.id, ...values.data }).returning({ id: events.id });
  const warning = values.data.syncGoogle ? await syncToGoogle(user.id, row.id, tz) : null;
  await trackFeature(user.id, "compromisso");
  revalidateApp();
  return done(withGoogleWarning("Compromisso criado.", warning));
}

export async function updateEvent(formData: FormData): Promise<ActionResult> {
  const { user, tz } = await getActionContext();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const values = eventValues(formData);
  if (!values.ok) return fail(values.error);
  await countText(user.id, values.data.notes);
  const updated = await db
    .update(events)
    .set({ ...values.data, updatedAt: new Date() })
    .where(and(eq(events.id, id.data), eq(events.userId, user.id)))
    .returning({ id: events.id });
  if (updated.length === 0) return fail("Compromisso não encontrado.");
  const warning = await syncToGoogle(user.id, id.data, tz);
  revalidateApp();
  return done(withGoogleWarning("Compromisso atualizado.", warning));
}

export async function deleteEvent(id: string, occurrence?: string): Promise<ActionResult> {
  const { user, tz } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  const [event] = await db.select().from(events).where(and(eq(events.id, parsedId.data), eq(events.userId, user.id))).limit(1);
  if (!event) return fail("Compromisso não encontrado.");
  if (occurrence && event.recurrence !== "none" && isValidDate(occurrence)) {
    await db
      .update(events)
      .set({ exceptions: [...new Set([...event.exceptions, occurrence])], updatedAt: new Date() })
      .where(eq(events.id, event.id));
    const warning = event.syncGoogle ? await syncToGoogle(user.id, event.id, tz) : null;
    revalidateApp();
    return done(withGoogleWarning("Esta ocorrência foi removida.", warning));
  }
  await db.delete(events).where(eq(events.id, event.id));
  if (event.googleEventId) await deleteGoogleEvent(user.id, event.googleEventId);
  revalidateApp();
  return done("Compromisso excluído.");
}

/* --------------------------------- Tarefas -------------------------------- */

const taskSchema = z.object({
  title: zRequiredText("a tarefa", 160),
  notes: zOptionalText(2000),
  dueDate: zOptionalDate,
  dueTime: zOptionalTime,
  priority: zIntIn(1, 3, "Prioridade"),
  category: z.enum(TASK_CATEGORIES.map((c) => c.value) as [string, ...string[]]),
  repeat: z.enum(["none", "daily", "weekly", "monthly"]),
});

export async function createTask(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(taskSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.repeat !== "none" && !parsed.data.dueDate) return fail("Tarefas que se repetem precisam de uma data.");
  await countText(user.id, parsed.data.notes);
  await db.insert(tasks).values({ userId: user.id, ...parsed.data, dueTime: parsed.data.dueDate ? parsed.data.dueTime : null });
  await trackFeature(user.id, "tarefa");
  revalidateApp();
  return done("Tarefa criada.");
}

export async function updateTask(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(taskSchema, formToObject(formData));
  if (!parsed.ok) return fail(parsed.error);
  if (parsed.data.repeat !== "none" && !parsed.data.dueDate) return fail("Tarefas que se repetem precisam de uma data.");
  await countText(user.id, parsed.data.notes);
  const updated = await db
    .update(tasks)
    .set({ ...parsed.data, dueTime: parsed.data.dueDate ? parsed.data.dueTime : null })
    .where(and(eq(tasks.id, id.data), eq(tasks.userId, user.id)))
    .returning({ id: tasks.id });
  if (updated.length === 0) return fail("Tarefa não encontrada.");
  revalidateApp();
  return done("Tarefa atualizada.");
}

function nextDue(date: string, repeat: string): string {
  if (repeat === "daily") return addDays(date, 1);
  if (repeat === "weekly") return addDays(date, 7);
  return addMonths(date, 1);
}

/** Conclui (ou reabre) uma tarefa. Tarefas recorrentes geram a próxima ocorrência. */
export async function toggleTask(id: string, completed: boolean): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  const [task] = await db.select().from(tasks).where(and(eq(tasks.id, parsedId.data), eq(tasks.userId, user.id))).limit(1);
  if (!task) return fail("Tarefa não encontrada.");
  await db.update(tasks).set({ completedAt: completed ? new Date() : null }).where(eq(tasks.id, task.id));
  if (completed && task.repeat !== "none" && task.dueDate) {
    let due = nextDue(task.dueDate, task.repeat);
    while (due < today) due = nextDue(due, task.repeat);
    await countText(user.id, task.notes);
    await db.insert(tasks).values({
      userId: user.id,
      title: task.title,
      notes: task.notes,
      dueDate: due,
      dueTime: task.dueTime,
      priority: task.priority,
      category: task.category,
      repeat: task.repeat,
      createdBy: task.createdBy,
    });
    // A repetição passa para a nova tarefa; a concluída fica como histórico.
    await db.update(tasks).set({ repeat: "none" }).where(eq(tasks.id, task.id));
  }
  revalidateApp();
  return done(completed ? "Tarefa concluída." : "Tarefa reaberta.");
}

export async function deleteTask(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  await db.delete(tasks).where(and(eq(tasks.id, parsedId.data), eq(tasks.userId, user.id)));
  revalidateApp();
  return done("Tarefa excluída.");
}

/* --------------------------------- Hábitos -------------------------------- */

const habitSchema = z.object({
  name: zRequiredText("o nome do hábito", 60),
  icon: z.string().max(30).optional().default("check"),
  targetDays: zWeekdays.refine((d) => d.length > 0, { error: "Escolha pelo menos um dia." }),
});

export async function createHabit(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(habitSchema, formToObject(formData, ["targetDays"]));
  if (!parsed.ok) return fail(parsed.error);
  const [row] = await db.select({ top: max(habits.sortOrder) }).from(habits).where(eq(habits.userId, user.id));
  await db.insert(habits).values({ userId: user.id, ...parsed.data, sortOrder: (row?.top ?? -1) + 1 });
  revalidateApp();
  return done("Hábito criado.");
}

export async function updateHabit(formData: FormData): Promise<ActionResult> {
  const { user } = await getActionContext();
  const id = parse(zUuid, formData.get("id"));
  if (!id.ok) return fail(id.error);
  const parsed = parse(habitSchema, formToObject(formData, ["targetDays"]));
  if (!parsed.ok) return fail(parsed.error);
  await db.update(habits).set(parsed.data).where(and(eq(habits.id, id.data), eq(habits.userId, user.id)));
  revalidateApp();
  return done("Hábito atualizado.");
}

export async function archiveHabit(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok) return fail(parsedId.error);
  await db.update(habits).set({ archivedAt: new Date() }).where(and(eq(habits.id, parsedId.data), eq(habits.userId, user.id)));
  revalidateApp();
  return done("Hábito arquivado.");
}

export async function toggleHabit(id: string, date: string, doneValue: boolean): Promise<ActionResult> {
  const { user, today } = await getActionContext();
  const parsedId = parse(zUuid, id);
  if (!parsedId.ok || !isValidDate(date)) return fail("Dados inválidos.");
  if (date > today) return fail("Não dá para marcar um dia que ainda não chegou.");
  const [habit] = await db.select({ id: habits.id }).from(habits).where(and(eq(habits.id, parsedId.data), eq(habits.userId, user.id))).limit(1);
  if (!habit) return fail("Hábito não encontrado.");
  if (doneValue) {
    await db.insert(habitLogs).values({ habitId: habit.id, userId: user.id, date }).onConflictDoNothing();
  } else {
    await db.delete(habitLogs).where(and(eq(habitLogs.habitId, habit.id), eq(habitLogs.date, date)));
  }
  await trackFeature(user.id, "habito");
  revalidateApp();
  return done();
}

/* ------------------------------ Horários base ----------------------------- */

const routineSchema = z.object({
  wakeTime: zTime,
  sleepTime: zTime,
  gymTime: zTime,
  gymDurationMin: zIntIn(20, 240, "Duração do treino"),
  gymDays: zWeekdays,
});

export async function updateRoutine(formData: FormData): Promise<ActionResult> {
  const { user, profile } = await getActionContext();
  const parsed = parse(routineSchema, formToObject(formData, ["gymDays"]));
  if (!parsed.ok) return fail(parsed.error);
  const mealTimes = { ...profile.mealTimes } as MealTimes;
  for (const slot of MEAL_SLOTS) {
    const time = String(formData.get(`meal_${slot}`) ?? "");
    const enabled = checkbox(formData, `meal_${slot}_on`);
    const check = parse(zTime, time);
    if (!check.ok) return fail(`Horário inválido para a refeição (${slot}).`);
    mealTimes[slot] = { time: check.data, enabled };
  }
  await db
    .update(profiles)
    .set({ ...parsed.data, mealTimes: followWorkoutInForm(mealTimes, profile, parsed.data), updatedAt: new Date() })
    .where(eq(profiles.userId, user.id));
  revalidateApp();
  return done("Rotina atualizada.");
}
