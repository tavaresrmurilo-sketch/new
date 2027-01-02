import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import { addDays, formatDuration, minutesToTime, timeToMinutes, weekdayOf } from "@/lib/dates";
import { openRows } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { batchedByRange, batchedPerUser } from "./batch";
import { mealCols, type MealRow } from "./nutrition";
import {
  events,
  meals,
  restDays,
  tasks,
  workoutPlans,
  workoutSessions,
  type CalendarEvent,
  type Profile,
  type Task,
  type WorkoutPlan,
} from "@/lib/db/schema";
import { getGoogleAccount, listGoogleEvents } from "@/lib/google";
import { daySchedule, SLOT_LABEL } from "@/lib/nutrition/slots";
import { workoutNoun } from "@/lib/profile-options";
import { occurrencesInRange, type RecurringLike } from "@/lib/recurrence";

export type AgendaKind = "evento" | "treino" | "refeicao" | "sono" | "tarefa" | "google" | "descanso";

export type AgendaItem = {
  key: string;
  kind: AgendaKind;
  title: string;
  date: string;
  start: string | null;
  end: string | null;
  allDay: boolean;
  category: string;
  location?: string | null;
  meta?: string | null;
  href?: string;
  sourceId?: string;
  done?: boolean;
  recurring?: boolean;
};

export async function getEventsBetween(userId: string, start: string, end: string): Promise<CalendarEvent[]> {
  const rows = await db
    .select()
    .from(events)
    .where(and(eq(events.userId, userId), lte(events.date, end), or(gte(events.date, start), ne(events.recurrence, "none"))))
    .orderBy(asc(events.date), asc(events.startTime), asc(events.createdAt));
  return rows.filter((e) => e.recurrence === "none" || !e.recurrenceUntil || e.recurrenceUntil >= start);
}

export function expandEvents<E extends RecurringLike>(list: E[], start: string, end: string): Array<{ event: E; date: string }> {
  const out: Array<{ event: E; date: string }> = [];
  for (const event of list) for (const date of occurrencesInRange(event, start, end)) out.push({ event, date });
  return out;
}

/** Plano de treino previsto para o dia da semana (o primeiro ativo pela ordem). */
export function planForWeekday<T extends Pick<WorkoutPlan, "isActive" | "weekdays" | "sortOrder">>(plans: T[], weekday: number): T | null {
  return plans.filter((p) => p.isActive && p.weekdays.includes(weekday)).sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;
}

/** Fichas ativas: a agenda e o cartão do treino pedem ao mesmo tempo, e vai uma consulta só. */
export const getActivePlans: (userId: string) => Promise<WorkoutPlan[]> = batchedPerUser((userId: string) =>
  db
    .select()
    .from(workoutPlans)
    .where(and(eq(workoutPlans.userId, userId), eq(workoutPlans.isActive, true)))
    .orderBy(asc(workoutPlans.sortOrder), asc(workoutPlans.createdAt)),
);

const restDaysByRange = batchedByRange(
  async (userId: string, start: string, end: string) =>
    openRows(
      userId,
      await db
        .select()
        .from(restDays)
        .where(and(eq(restDays.userId, userId), gte(restDays.date, start), lte(restDays.date, end)))
        .orderBy(asc(restDays.date)),
    ),
  (row) => row.date,
);

/** Dias de descanso marcados no período (consultas do mesmo instante viram uma só). */
export async function getRestDaysBetween(userId: string, start: string, end: string) {
  return restDaysByRange(userId, start, end);
}

/** Dias de treino programados: dias da semana do perfil, menos os descansos marcados. */
export function isGymDay(profile: Pick<Profile, "gymDays">, date: string, restDates: Set<string>): boolean {
  return profile.gymDays.includes(weekdayOf(date)) && !restDates.has(date);
}

/** Ordem da agenda: o dia inteiro primeiro, depois o relógio e, no empate, o nome. */
export function compareItems(a: Pick<AgendaItem, "allDay" | "start" | "title">, b: Pick<AgendaItem, "allDay" | "start" | "title">): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return (a.start ?? "99:99").localeCompare(b.start ?? "99:99") || a.title.localeCompare(b.title, "pt-BR");
}

export type DayAgenda = {
  items: AgendaItem[];
  gymDay: boolean;
  restDay: { type: string; notes: string | null } | null;
  plan: WorkoutPlan | null;
  sessionDone: boolean;
  untimedTasks: Task[];
  /** Refeições planejadas ou feitas no dia (quando a agenda inclui as refeições). */
  meals: MealRow[];
};

type RangeOptions = { includeMeals?: boolean; includeRoutine?: boolean; includeGoogle?: boolean };

/** Agenda completa de um intervalo, por dia: compromissos, treino, refeições, sono, tarefas e Google. */
export async function getAgendaRange(
  userId: string,
  profile: Profile,
  start: string,
  end: string,
  options: RangeOptions = {},
): Promise<Map<string, DayAgenda>> {
  const { includeMeals = true, includeRoutine = true, includeGoogle = false } = options;
  const [eventRows, plans, rests, sessionRows, taskRows, mealRows, googleRows] = await Promise.all([
    getEventsBetween(userId, start, end),
    getActivePlans(userId),
    getRestDaysBetween(userId, start, end),
    db
      .select({ date: workoutSessions.date, status: workoutSessions.status, planName: workoutSessions.planName })
      .from(workoutSessions)
      .where(and(eq(workoutSessions.userId, userId), gte(workoutSessions.date, start), lte(workoutSessions.date, end))),
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.completedAt), isNotNull(tasks.dueDate), gte(tasks.dueDate, start), lte(tasks.dueDate, end)))
      // Sem ordem definida, a conversão dos textos cifrados (que regrava as linhas) embaralharia a lista.
      .orderBy(asc(tasks.createdAt)),
    includeMeals
      ? db
          .select(mealCols)
          .from(meals)
          .where(and(eq(meals.userId, userId), gte(meals.date, start), lte(meals.date, end)))
          .orderBy(asc(meals.createdAt))
      : Promise.resolve([]),
    includeGoogle ? listGoogleEvents(userId, start, end, profile.timezone) : Promise.resolve([]),
  ]);

  const restByDate = new Map(rests.map((r) => [r.date, r]));
  const restDates = new Set(restByDate.keys());
  const result = new Map<string, DayAgenda>();
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const gymDay = isGymDay(profile, d, restDates);
    const rest = restByDate.get(d);
    result.set(d, {
      items: [],
      gymDay,
      restDay: rest ? { type: rest.type, notes: rest.notes } : null,
      plan: gymDay ? planForWeekday(plans, weekdayOf(d)) : null,
      sessionDone: sessionRows.some((s) => s.date === d && s.status === "concluida"),
      untimedTasks: [],
      meals: mealRows.filter((m) => m.date === d),
    });
  }

  for (const { event, date } of expandEvents(eventRows, start, end)) {
    result.get(date)?.items.push({
      key: `ev:${event.id}:${date}`,
      kind: "evento",
      title: event.title,
      date,
      start: event.allDay ? null : event.startTime,
      end: event.allDay ? null : event.endTime,
      allDay: event.allDay || !event.startTime,
      category: event.category,
      location: event.location,
      meta: event.notes,
      sourceId: event.id,
      recurring: event.recurrence !== "none",
      href: `/agenda?d=${date}`,
    });
  }

  for (const task of taskRows) {
    const day = result.get(task.dueDate!);
    if (!day) continue;
    if (task.dueTime) {
      day.items.push({
        key: `task:${task.id}`,
        kind: "tarefa",
        title: task.title,
        date: task.dueDate!,
        start: task.dueTime,
        end: null,
        allDay: false,
        category: task.category,
        sourceId: task.id,
        href: "/agenda/tarefas",
      });
    } else {
      day.untimedTasks.push(task);
    }
  }

  for (const g of googleRows) {
    result.get(g.date)?.items.push({
      key: `g:${g.id}`,
      kind: "google",
      title: g.title,
      date: g.date,
      start: g.start,
      end: g.end,
      allDay: g.allDay,
      category: "google",
      location: g.location,
      meta: "Google Agenda",
    });
  }

  for (const [date, day] of result) {
    if (day.restDay) {
      day.items.push({
        key: `rest:${date}`,
        kind: "descanso",
        title: day.restDay.type === "ativo" ? "Recuperação ativa" : "Dia de descanso",
        date,
        start: null,
        end: null,
        allDay: true,
        category: "saude",
        meta: day.restDay.notes,
        href: "/recuperacao",
      });
    }
    if (day.gymDay) {
      const endMin = timeToMinutes(profile.gymTime) + profile.gymDurationMin;
      day.items.push({
        key: `gym:${date}`,
        kind: "treino",
        title: day.plan ? day.plan.name : workoutNoun(profile.trainingPlace).title,
        date,
        start: profile.gymTime,
        end: minutesToTime(endMin),
        allDay: false,
        category: "treino",
        meta: `${workoutNoun(profile.trainingPlace).title} · ${formatDuration(profile.gymDurationMin)}`,
        done: day.sessionDone,
        href: "/treino",
      });
    }
    if (includeMeals) {
      for (const s of daySchedule(profile.mealTimes, day.gymDay)) {
        const meal = day.meals.find((m) => m.slot === s.slot);
        day.items.push({
          key: `meal:${date}:${s.slot}`,
          kind: "refeicao",
          title: SLOT_LABEL[s.slot],
          date,
          start: s.time,
          end: null,
          allDay: false,
          category: "refeicao",
          meta: meal?.title ?? null,
          done: meal?.status === "feita",
          href: "/nutricao",
        });
      }
    }
    if (includeRoutine) {
      day.items.push(
        { key: `wake:${date}`, kind: "sono", title: "Acordar", date, start: profile.wakeTime, end: null, allDay: false, category: "sono" },
        { key: `sleep:${date}`, kind: "sono", title: "Hora de dormir", date, start: profile.sleepTime, end: null, allDay: false, category: "sono", href: "/recuperacao/sono" },
      );
    }
    day.items.sort(compareItems);
  }
  return result;
}

export async function getDayAgenda(userId: string, profile: Profile, date: string, options: RangeOptions = {}): Promise<DayAgenda> {
  const range = await getAgendaRange(userId, profile, date, date, options);
  return range.get(date)!;
}

export async function hasGoogleConnected(userId: string): Promise<boolean> {
  return Boolean(await getGoogleAccount(userId));
}

/** Tarefas abertas: atrasadas, de hoje, futuras e sem data. */
export async function getOpenTasks(userId: string): Promise<Task[]> {
  return db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNull(tasks.completedAt)))
    .orderBy(asc(tasks.dueDate), asc(tasks.dueTime), asc(tasks.priority), asc(tasks.createdAt));
}

export async function getRecentCompletedTasks(userId: string, sinceDate: Date): Promise<Task[]> {
  return db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNotNull(tasks.completedAt), gte(tasks.completedAt, sinceDate)))
    .orderBy(asc(tasks.completedAt));
}

export async function getTasksByIds(userId: string, ids: string[]): Promise<Task[]> {
  if (ids.length === 0) return [];
  return db.select().from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.id, ids)));
}
