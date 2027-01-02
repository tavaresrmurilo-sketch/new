import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { compareItems, expandEvents, isGymDay, planForWeekday } from "@/lib/data/agenda";
import { addDays, weekdayOf, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { events, habitLogs, habits, hydrationLogs, meals, mobilityLogs, profiles, pushSubscriptions, restDays, sleepLogs, tasks, users, wellnessCheckins, workoutPlans, workoutSessions, type CalendarEvent, type NotificationPrefs, type Profile } from "@/lib/db/schema";
import { DEFAULT_MEAL_TIMES, daySchedule, SLOT_LABEL } from "@/lib/nutrition/slots";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { ageGroupOf, ageOn, sleepRange } from "@/lib/profile-options";
import { occursOn } from "@/lib/recurrence";
import { DEFAULT_EVENT_LEAD, possibleReminders, REMINDER_WINDOW, selectDue, type Reminder, type ReminderInput, type ReminderItem } from "@/lib/reminders";

/**
 * O que os lembretes leem do banco, sempre de todas as contas juntas: o agendador passa a cada 15 minutos, e uma ida ao
 * banco por conta gastaria, sozinha, as cotas do mês.
 */

type ReminderProfile = Pick<Profile, "userId" | "timezone" | "wakeTime" | "sleepTime" | "gymTime" | "gymDays" | "mealTimes" | "notificationPrefs" | "hydrationGoalMl" | "trainingPlace">;
export type Recipient = { profile: ReminderProfile; birthDate: string | null };

/** Uma conta e o "agora" dela. */
export type Person = Recipient & { date: string; minutes: number; weekday: number; prefs: NotificationPrefs };

export function personAt({ profile, birthDate }: Recipient, now: Date): Person {
  const { date, minutes, weekday } = zonedNow(profile.timezone, now);
  return { profile, birthDate, date, minutes, weekday, prefs: { ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs } };
}

/** Do que está guardado em json, só o que difere do padrão: o resto viria igual para todas as contas, a cada visita. */
const changedFrom = <T extends object>(column: AnyColumn, standard: T) =>
  sql<Partial<T>>`case when jsonb_typeof(${column}) = 'object' then
    coalesce((select jsonb_object_agg(item.key, item.value) from jsonb_each(${column}) item where item.value is distinct from ${JSON.stringify(standard)}::jsonb -> item.key), '{}'::jsonb) else '{}'::jsonb end`;

/** Contas com o cadastro concluído e pelo menos um aparelho inscrito. */
export async function recipientsWithDevice(): Promise<Recipient[]> {
  const rows = await db
    .select({
      userId: profiles.userId,
      timezone: profiles.timezone,
      wakeTime: profiles.wakeTime,
      sleepTime: profiles.sleepTime,
      gymTime: profiles.gymTime,
      gymDays: profiles.gymDays,
      hydrationGoalMl: profiles.hydrationGoalMl,
      trainingPlace: profiles.trainingPlace,
      mealTimes: changedFrom(profiles.mealTimes, DEFAULT_MEAL_TIMES),
      notificationPrefs: changedFrom(profiles.notificationPrefs, DEFAULT_NOTIFICATION_PREFS),
      birthDate: users.birthDate,
    })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(and(isNotNull(profiles.onboardedAt), inArray(profiles.userId, db.selectDistinct({ userId: pushSubscriptions.userId }).from(pushSubscriptions))));
  return rows.map(({ birthDate, mealTimes, notificationPrefs, ...profile }) => ({
    birthDate,
    profile: { ...profile, mealTimes: { ...DEFAULT_MEAL_TIMES, ...mealTimes }, notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS, ...notificationPrefs } },
  }));
}

const idsOf = (people: Person[]) => people.map((p) => p.profile.userId);
const period = (people: Person[]) => {
  const dates = people.map((p) => p.date).sort();
  return { first: dates[0]!, last: dates.at(-1)! };
};
const byUser = <T extends { userId: string }>(rows: T[]) => {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const mine = map.get(row.userId);
    if (mine) mine.push(row);
    else map.set(row.userId, [row]);
  }
  return map;
};

const DAY = 24 * 60;
/** Até quanto tempo à frente se procura o próximo horário (ver lib/visits.ts). */
export const LOOK_AHEAD_MIN = 3 * 60;

/** Compromissos, tarefas e fichas com horário que podem vencer entre agora e `LOOK_AHEAD_MIN`: só datas e horários. */
async function timedItems(people: Person[]) {
  const { first, last } = period(people);
  const each = sql`unnest(${sql.param(idsOf(people))}::uuid[], ${sql.param(people.map((p) => p.minutes))}::int[]) as pessoa(id, agora)`;
  // A hora do aviso, contada do agora da pessoa e dando a volta na meia-noite. Se é mesmo no dia, confere quem chama.
  const near = (time: AnyColumn, lead: SQL) => sql`case when ${time} ~ '^[0-9]{1,2}:[0-9]{2}$' and ${lead} >= 0 then
    mod(mod(split_part(${time}, ':', 1)::int * 60 + split_part(${time}, ':', 2)::int - ${lead} - pessoa.agora + ${REMINDER_WINDOW.late}::int, ${DAY}::int) + ${DAY}::int, ${DAY}::int)
      <= ${REMINDER_WINDOW.late + LOOK_AHEAD_MIN + REMINDER_WINDOW.early}::int else false end`;
  const [timedEvents, timedTasks, plans] = await Promise.all([
    db
      .select({ id: events.id, userId: events.userId, date: events.date, startTime: events.startTime, reminderMinutes: events.reminderMinutes, recurrence: events.recurrence, recurrenceDays: events.recurrenceDays, recurrenceUntil: events.recurrenceUntil, exceptions: events.exceptions })
      .from(events)
      .innerJoin(each, sql`pessoa.id = ${events.userId}`)
      .where(and(eq(events.allDay, false), lte(events.date, addDays(last, 2)), or(gte(events.date, first), ne(events.recurrence, "none")), near(events.startTime, sql`coalesce(${events.reminderMinutes}, ${DEFAULT_EVENT_LEAD}::int)`))),
    db
      .select({ id: tasks.id, userId: tasks.userId, dueDate: tasks.dueDate, dueTime: tasks.dueTime })
      .from(tasks)
      .innerJoin(each, sql`pessoa.id = ${tasks.userId}`)
      .where(and(isNull(tasks.completedAt), gte(tasks.dueDate, first), lte(tasks.dueDate, addDays(last, 1)), near(tasks.dueTime, sql`0`))),
    db
      .select({ userId: workoutPlans.userId, weekdays: workoutPlans.weekdays, reminderTime: workoutPlans.reminderTime })
      .from(workoutPlans)
      .where(and(inArray(workoutPlans.userId, idsOf(people)), eq(workoutPlans.isActive, true), isNotNull(workoutPlans.reminderTime))),
  ]);
  return { events: byUser(timedEvents), tasks: byUser(timedTasks), plans: byUser(plans) };
}

const mealItems = (profile: ReminderProfile, date: string, gymDay: boolean): ReminderItem[] =>
  daySchedule(profile.mealTimes, gymDay).map((s) => ({ kind: "refeicao", key: `meal:${date}:${s.slot}`, title: SLOT_LABEL[s.slot], start: s.time, allDay: false, slot: s.slot }));

export type Possible = {
  /** Podem sair agora: falta conferir o que a pessoa já fez e o que já saiu. */
  now: Reminder[];
  /** Minutos até o próximo horário que abre depois de agora (até `LOOK_AHEAD_MIN`), se houver. */
  next: number | null;
};

/** O que pode sair agora para cada conta, e quando vem o próximo horário, sem ler nenhum registro delas. */
export async function possibleNow(people: Person[], failed: (err: unknown) => void): Promise<Map<string, Possible>> {
  const out = new Map<string, Possible>();
  if (people.length === 0) return out;
  const timed = await timedItems(people);
  for (const person of people) {
    const userId = person.profile.userId;
    try {
      out.set(userId, possibleFor(person, { events: timed.events.get(userId) ?? [], tasks: timed.tasks.get(userId) ?? [], plans: timed.plans.get(userId) ?? [] }));
    } catch (err) {
      failed(err);
    }
  }
  return out;
}

type Timed<K extends "events" | "tasks" | "plans"> = NonNullable<ReturnType<Awaited<ReturnType<typeof timedItems>>[K]["get"]>>;

function possibleFor({ profile, prefs, date: today, minutes }: Person, mine: { [K in "events" | "tasks" | "plans"]: Timed<K> }): Possible {
  const on = (date: string) => {
    const weekday = weekdayOf(date);
    const eventsOf = (day: string): ReminderItem[] =>
      mine.events.filter((e) => occursOn(e, day)).map((e) => ({ kind: "evento", key: `ev:${e.id}:${day}`, title: "", start: e.startTime, allDay: false, sourceId: e.id, leadMinutes: e.reminderMinutes }));
    return possibleReminders({
      date,
      weekday,
      prefs,
      wakeTime: profile.wakeTime,
      sleepTime: profile.sleepTime,
      gymTime: profile.gymTime,
      hydrationGoalMl: profile.hydrationGoalMl,
      timed: [...eventsOf(date), ...mine.tasks.filter((t) => t.dueDate === date).map((t): ReminderItem => ({ kind: "tarefa", key: `task:${t.id}`, title: "", start: t.dueTime, allDay: false, sourceId: t.id }))],
      tomorrowEvents: eventsOf(addDays(date, 1)),
      meals: { gym: mealItems(profile, date, true), rest: mealItems(profile, date, false) },
      planTimes: mine.plans.filter((p) => p.weekdays.includes(weekday)).map((p) => p.reminderTime!),
    });
  };
  const possible = on(today);
  // O próximo horário só pode ser o de amanhã perto da meia-noite.
  const tomorrow = minutes + LOOK_AHEAD_MIN + REMINDER_WINDOW.early > DAY - REMINDER_WINDOW.late ? on(addDays(today, 1)) : [];
  const opensIn = [...possible.map((r) => r.at), ...tomorrow.map((r) => r.at + DAY)].map((at) => at - REMINDER_WINDOW.early - minutes).filter((wait) => wait > 0 && wait <= LOOK_AHEAD_MIN);
  return { now: selectDue(possible, minutes), next: opensIn.length > 0 ? Math.min(...opensIn) : null };
}

/** Os registros que decidem se o lembrete ainda faz sentido, e o que ele diz. */
const NEEDS = ["treino", "agenda", "refeicoes", "habitos", "bem_estar", "agua", "alongamento", "ontem"] as const;
type Need = (typeof NEEDS)[number];

const NEEDS_OF: Record<string, readonly Need[]> = {
  resumo: ["treino", "agenda", "refeicoes", "habitos"],
  checkin: ["bem_estar"],
  academia: ["treino"],
  evento: ["agenda"],
  tarefa: ["agenda"],
  // Em dia de treino, os horários das refeições são outros.
  refeicao: ["refeicoes", "treino"],
  agua: ["agua"],
  movimento: ["treino"],
  alongamento: ["alongamento"],
  habitos: ["habitos"],
  recuperacao: ["ontem", "treino"],
  revisao: [],
  sono: [],
};

/** O que precisa ser lido para decidir estes lembretes. Um tipo que não está na lista lê tudo. */
export const needsOf = (reminders: Array<Pick<Reminder, "key">>): Set<Need> => new Set(reminders.flatMap((r) => NEEDS_OF[r.key.split(":")[0]!] ?? NEEDS));

/**
 * Os dados do dia de cada pessoa, no formato de `computeReminders`. Só é lido o que `needs` pede: os lembretes que
 * dependem do resto não são os deste momento. Sem `needs`, lê tudo (a lista "Lembretes de hoje").
 */
export async function reminderInputs(people: Person[], needs: (person: Person) => ReadonlySet<Need> = () => new Set(NEEDS)): Promise<Map<string, ReminderInput>> {
  const needed = new Map(people.map((p) => [p.profile.userId, needs(p)]));
  const who = (...any: Need[]) => people.filter((p) => any.some((need) => needed.get(p.profile.userId)!.has(need)));
  // Com o lembrete de hábitos desligado, eles também não entram no resumo.
  const withHabits = who("habitos").filter((p) => p.prefs.habits);
  /** Uma consulta para todas as contas que precisam dela; nenhuma, se ninguém precisa. */
  const forThose = async <T extends { userId: string }>(those: Person[], load: (ids: string[], first: string, last: string) => Promise<T[]>): Promise<Map<string, T[]>> => {
    if (those.length === 0) return new Map();
    const { first, last } = period(those);
    return byUser(await load(idsOf(those), first, last));
  };
  const days = (column: AnyColumn, first: string, last: string) => and(gte(column, first), lte(column, last));

  const [rests, sessions, plans, eventRows, taskRows, mealRows, habitRows, logs, checkins, sleeps, water, mobility] = await Promise.all([
    forThose(who("treino"), (ids, first, last) => db.select({ userId: restDays.userId, date: restDays.date }).from(restDays).where(and(inArray(restDays.userId, ids), days(restDays.date, first, last)))),
    forThose(who("treino", "ontem"), (ids, first, last) =>
      db
        .select({ userId: workoutSessions.userId, date: workoutSessions.date, effort: sql<number | null>`max(${workoutSessions.perceivedEffort})` })
        .from(workoutSessions)
        .where(and(inArray(workoutSessions.userId, ids), eq(workoutSessions.status, "concluida"), days(workoutSessions.date, addDays(first, -1), last)))
        .groupBy(workoutSessions.userId, workoutSessions.date),
    ),
    forThose(who("treino"), (ids) =>
      db
        .select({ id: workoutPlans.id, userId: workoutPlans.userId, name: workoutPlans.name, weekdays: workoutPlans.weekdays, reminderTime: workoutPlans.reminderTime, isActive: workoutPlans.isActive, sortOrder: workoutPlans.sortOrder })
        .from(workoutPlans)
        .where(and(inArray(workoutPlans.userId, ids), eq(workoutPlans.isActive, true)))
        .orderBy(asc(workoutPlans.sortOrder), asc(workoutPlans.createdAt)),
    ),
    forThose(who("agenda"), (ids, first, last) =>
      db
        .select({
          id: events.id,
          userId: events.userId,
          title: events.title,
          date: events.date,
          startTime: events.startTime,
          allDay: events.allDay,
          location: events.location,
          reminderMinutes: events.reminderMinutes,
          recurrence: events.recurrence,
          recurrenceDays: events.recurrenceDays,
          recurrenceUntil: events.recurrenceUntil,
          exceptions: events.exceptions,
        })
        .from(events)
        .where(and(inArray(events.userId, ids), lte(events.date, addDays(last, 1)), or(gte(events.date, first), ne(events.recurrence, "none"))))
        .orderBy(asc(events.date), asc(events.startTime), asc(events.createdAt)),
    ),
    forThose(who("agenda"), (ids, first, last) =>
      db
        .select({ id: tasks.id, userId: tasks.userId, title: tasks.title, dueDate: tasks.dueDate, dueTime: tasks.dueTime })
        .from(tasks)
        .where(and(inArray(tasks.userId, ids), isNull(tasks.completedAt), days(tasks.dueDate, first, last)))
        .orderBy(asc(tasks.createdAt)),
    ),
    forThose(who("refeicoes"), (ids, first, last) =>
      db
        .select({ userId: meals.userId, date: meals.date, slot: meals.slot, title: meals.title, status: meals.status })
        .from(meals)
        .where(and(inArray(meals.userId, ids), days(meals.date, first, last)))
        .orderBy(asc(meals.createdAt)),
    ),
    forThose(withHabits, (ids) =>
      db
        .select({ id: habits.id, userId: habits.userId, name: habits.name, targetDays: habits.targetDays })
        .from(habits)
        .where(and(inArray(habits.userId, ids), isNull(habits.archivedAt)))
        .orderBy(asc(habits.sortOrder), asc(habits.createdAt)),
    ),
    forThose(withHabits, (ids, first, last) => db.select({ userId: habitLogs.userId, habitId: habitLogs.habitId, date: habitLogs.date }).from(habitLogs).where(and(inArray(habitLogs.userId, ids), days(habitLogs.date, first, last)))),
    forThose(who("bem_estar"), (ids, first, last) => db.select({ userId: wellnessCheckins.userId, date: wellnessCheckins.date }).from(wellnessCheckins).where(and(inArray(wellnessCheckins.userId, ids), days(wellnessCheckins.date, first, last)))),
    forThose(who("bem_estar"), (ids, first, last) => db.select({ userId: sleepLogs.userId, date: sleepLogs.date }).from(sleepLogs).where(and(inArray(sleepLogs.userId, ids), days(sleepLogs.date, first, last)))),
    forThose(who("agua"), (ids, first, last) =>
      db
        .select({ userId: hydrationLogs.userId, date: hydrationLogs.date, total: sql<number>`sum(${hydrationLogs.amountMl})`.mapWith(Number) })
        .from(hydrationLogs)
        .where(and(inArray(hydrationLogs.userId, ids), days(hydrationLogs.date, first, last)))
        .groupBy(hydrationLogs.userId, hydrationLogs.date),
    ),
    forThose(who("alongamento"), (ids, first, last) => db.selectDistinct({ userId: mobilityLogs.userId, date: mobilityLogs.date }).from(mobilityLogs).where(and(inArray(mobilityLogs.userId, ids), days(mobilityLogs.date, first, last)))),
  ]);

  return new Map(
    people.map((person) => {
      const { profile, birthDate, date, weekday, prefs } = person;
      const mine = <T>(rows: Map<string, T[]>) => rows.get(profile.userId) ?? [];
      const on = <T extends { date: string }>(rows: Map<string, T[]>, day = date) => mine(rows).find((row) => row.date === day);
      const tomorrow = addDays(date, 1);
      const restDates = new Set(mine(rests).map((r) => r.date));
      const gymDay = isGymDay(profile, date, restDates);
      const plan = gymDay ? planForWeekday(mine(plans), weekday) : null;
      const eventItem = ({ event, date: day }: { event: Pick<CalendarEvent, "id" | "title" | "startTime" | "allDay" | "location" | "reminderMinutes">; date: string }): ReminderItem => ({
        kind: "evento",
        key: `ev:${event.id}:${day}`,
        title: event.title,
        start: event.allDay ? null : event.startTime,
        allDay: event.allDay || !event.startTime,
        location: event.location,
        sourceId: event.id,
        leadMinutes: event.reminderMinutes,
      });
      const dueToday = mine(taskRows).filter((t) => t.dueDate === date);
      const planned = mine(mealRows).filter((m) => m.date === date);
      const items: ReminderItem[] = [
        ...expandEvents(mine(eventRows), date, date).map(eventItem),
        ...dueToday.filter((t) => t.dueTime).map((t): ReminderItem => ({ kind: "tarefa", key: `task:${t.id}`, title: t.title, start: t.dueTime, allDay: false, sourceId: t.id })),
        ...mealItems(profile, date, gymDay).map((item) => {
          const meal = planned.find((m) => m.slot === item.slot);
          return { ...item, meta: meal?.title ?? null, done: meal?.status === "feita" };
        }),
      ];
      const input: ReminderInput = {
        date,
        prefs,
        wakeTime: profile.wakeTime,
        sleepTime: profile.sleepTime,
        gymTime: profile.gymTime,
        gymDay,
        restDay: restDates.has(date),
        sessionDone: on(sessions) !== undefined,
        planName: plan?.name ?? null,
        planId: plan?.id ?? null,
        planTime: plan?.reminderTime ?? null,
        items: items.sort(compareItems),
        tomorrowEvents: expandEvents(mine(eventRows), tomorrow, tomorrow).map(eventItem).filter((e) => !e.allDay),
        untimedTaskCount: dueToday.filter((t) => !t.dueTime).length,
        hydrationMl: on(water)?.total ?? 0,
        hydrationGoalMl: profile.hydrationGoalMl,
        hasCheckin: on(checkins) !== undefined,
        hasSleepLog: on(sleeps) !== undefined,
        trainingPlace: profile.trainingPlace,
        sleepRange: sleepRange(ageGroupOf(ageOn(birthDate, date))),
        pendingHabits: mine(habitRows)
          .filter((h) => h.targetDays.includes(weekday) && !mine(logs).some((l) => l.habitId === h.id && l.date === date))
          .map((h) => h.name),
        stretchDone: on(mobility) !== undefined,
        weekday,
        intenseYesterday: (on(sessions, addDays(date, -1))?.effort ?? 0) >= 9,
      };
      return [profile.userId, input];
    }),
  );
}

/** O instante em que o dia da pessoa começou. */
export const startOfDay = (person: Person, now: Date) => new Date(now.getTime() - person.minutes * 60_000 - (now.getUTCSeconds() * 1000 + now.getUTCMilliseconds()));
