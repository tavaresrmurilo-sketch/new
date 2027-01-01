import "server-only";
import { and, count, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";
import { expandEvents, getEventsBetween, getDayAgenda } from "@/lib/data/agenda";
import { getHabitsWithLogs } from "@/lib/data/habits";
import { getHydrationTotal, getReadiness } from "@/lib/data/recovery";
import { addDays, timeToMinutes, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { adminAuditLog, aiDiagnostics, aiUsage, cronRuns, dailyActivity, emailLog, errorLog, events, familyEvents, featureUsage, foodProducts, mobilityLogs, notificationLog, profiles, pushSubscriptions, snoozedReminders, tasks, type MealSlot, type Profile, usageMinutes, users, workoutSessions } from "@/lib/db/schema";
import { endLinksAtAdulthood, purgeScheduledDeletions } from "@/lib/family/service";
import { purgeEmailTokens } from "@/lib/auth/email-tokens";
import { purgePasskeys } from "@/lib/admin/passkeys";
import { purgeLoginCodes } from "@/lib/auth/login-code";
import { purgeAttempts } from "@/lib/auth/rate-limit";
import { purgeSessions } from "@/lib/auth/session";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { ageGroupOf, ageOn, sleepRange } from "@/lib/profile-options";
import { notify, purgeOldNotifications } from "@/lib/notifications";
import { purgeOldTickets } from "@/lib/support";
import { occursOn } from "@/lib/recurrence";
import { applyDailyCap, computeReminders, DEFAULT_EVENT_LEAD, isDue, selectDue, summaryMinutes, withinAwakeWindow, type Reminder, type ReminderItem } from "@/lib/reminders";
import { recordsOnHold } from "@/lib/env";
import { safeErrorMessage } from "@/lib/safe-log";

type Recipient = { profile: Profile; birthDate: string | null };

/** Contas com o cadastro concluído e pelo menos um aparelho inscrito (uma única consulta). */
async function usersWithDevices(): Promise<Recipient[]> {
  const withDevice = db.selectDistinct({ userId: pushSubscriptions.userId }).from(pushSubscriptions);
  const rows = await db
    .select({ profile: profiles, birthDate: users.birthDate })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(and(isNotNull(profiles.onboardedAt), inArray(profiles.userId, withDevice)));
  return rows;
}

/** Executa `fn` para cada item com no máximo `limit` execuções simultâneas. */
async function forEachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

/** Lembretes do dia da pessoa (todos, não só os que vencem agora), no fuso dela. */
export async function remindersFor({ profile, birthDate }: Recipient, now: Date): Promise<{ reminders: Reminder[]; nowMinutes: number; cap: number; dayStart: Date }> {
  const zn = zonedNow(profile.timezone, now);
  const prefs = { ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs };
  const sleep = sleepRange(ageGroupOf(ageOn(birthDate, zn.date)));
  const yesterday = addDays(zn.date, -1);
  const tomorrow = addDays(zn.date, 1);
  const [day, events, water, readiness, habitList, mobility, intense] = await Promise.all([
    getDayAgenda(profile.userId, profile, zn.date, { includeMeals: true, includeRoutine: false, includeGoogle: false }),
    getEventsBetween(profile.userId, zn.date, tomorrow),
    getHydrationTotal(profile.userId, zn.date),
    getReadiness(profile.userId, zn.date, sleep.min),
    prefs.habits ? getHabitsWithLogs(profile.userId, zn.date, zn.date) : Promise.resolve([]),
    prefs.stretch
      ? db
          .select({ n: count() })
          .from(mobilityLogs)
          .where(and(eq(mobilityLogs.userId, profile.userId), eq(mobilityLogs.date, zn.date)))
      : Promise.resolve([{ n: 0 }]),
    prefs.recovery !== false
      ? db
          .select({ n: count() })
          .from(workoutSessions)
          .where(and(eq(workoutSessions.userId, profile.userId), eq(workoutSessions.date, yesterday), eq(workoutSessions.status, "concluida"), gte(workoutSessions.perceivedEffort, 9)))
      : Promise.resolve([{ n: 0 }]),
  ]);
  const pendingHabits = habitList.filter((h) => h.targetDays.includes(zn.weekday) && !h.doneDates.includes(zn.date)).map((h) => h.name);
  const leadById = new Map(events.map((e) => [e.id, e.reminderMinutes]));
  const items: ReminderItem[] = day.items.map((i) => ({
    kind: i.kind,
    key: i.key,
    title: i.title,
    start: i.start,
    allDay: i.allDay,
    done: i.done,
    meta: i.meta,
    location: i.location,
    sourceId: i.sourceId,
    slot: i.kind === "refeicao" ? (i.key.split(":")[2] as MealSlot) : undefined,
    leadMinutes: i.kind === "evento" && i.sourceId ? (leadById.get(i.sourceId) ?? null) : null,
  }));
  const tomorrowEvents: ReminderItem[] = expandEvents(events, tomorrow, tomorrow)
    .filter(({ event }) => event.startTime && !event.allDay)
    .map(({ event }) => ({ kind: "evento", key: `ev:${event.id}:${tomorrow}`, title: event.title, start: event.startTime, allDay: false, location: event.location, sourceId: event.id, leadMinutes: event.reminderMinutes }));
  const reminders = computeReminders({
    date: zn.date,
    prefs,
    wakeTime: profile.wakeTime,
    sleepTime: profile.sleepTime,
    gymTime: profile.gymTime,
    gymDay: day.gymDay,
    restDay: Boolean(day.restDay),
    sessionDone: day.sessionDone,
    planName: day.plan?.name ?? null,
    planId: day.plan?.id ?? null,
    planTime: day.plan?.reminderTime ?? null,
    items,
    tomorrowEvents,
    untimedTaskCount: day.untimedTasks.length,
    hydrationMl: water,
    hydrationGoalMl: profile.hydrationGoalMl,
    hasCheckin: readiness.hasCheckin,
    hasSleepLog: readiness.hasSleep,
    trainingPlace: profile.trainingPlace,
    sleepRange: sleep,
    pendingHabits,
    stretchDone: (mobility[0]?.n ?? 0) > 0,
    weekday: zn.weekday,
    intenseYesterday: (intense[0]?.n ?? 0) > 0,
  });
  return { reminders, nowMinutes: zn.minutes, cap: prefs.maxPerDay ?? 0, dayStart: new Date(now.getTime() - zn.minutes * 60_000 - (now.getUTCSeconds() * 1000 + now.getUTCMilliseconds())) };
}

/** Quantos lembretes já saíram hoje para a conta (para o limite diário). */
async function sentSince(userId: string, since: Date): Promise<number> {
  // Lembretes pulados ou adiados pela pessoa não contam como enviados.
  const [row] = await db
    .select({ n: count() })
    .from(notificationLog)
    .where(and(eq(notificationLog.userId, userId), eq(notificationLog.status, "enviado"), gte(notificationLog.sentAt, since)));
  return row?.n ?? 0;
}

/** Entrega os lembretes adiados que venceram (uma tentativa cada); cada um volta à central como aviso novo. */
async function deliverSnoozed(now: Date): Promise<number> {
  const due = await db.select().from(snoozedReminders).where(lte(snoozedReminders.sendAt, now)).limit(200);
  let sent = 0;
  for (const r of due) {
    await db.delete(snoozedReminders).where(eq(snoozedReminders.id, r.id));
    const result = await notify(r.userId, { title: r.title, body: r.body, url: r.url, tag: r.tag, dedupeKey: `adiado:${r.id}` }, { push: true, snooze: true, now });
    sent += result.sent;
  }
  return sent;
}

/**
 * Envia um lembrete só se ainda não tiver saído (chave única por conta). Ele também entra na
 * central de notificações, e o toque no aviso abre a tela dele marcando-o como lido.
 */
async function deliver(userId: string, r: Reminder, now: Date): Promise<number> {
  const claimed = await db.insert(notificationLog).values({ userId, key: r.key }).onConflictDoNothing().returning({ key: notificationLog.key });
  if (claimed.length === 0) return 0;
  const result = await notify(userId, { title: r.title, body: r.body, url: r.url, tag: r.tag, dedupeKey: r.key }, { push: true, snooze: true, now });
  // Nenhum aparelho recebeu por falha temporária: libera para nova tentativa na próxima execução.
  if (result.sent === 0 && result.failed > 0) {
    await db.delete(notificationLog).where(and(eq(notificationLog.userId, userId), eq(notificationLog.key, r.key)));
  }
  return result.sent;
}

/**
 * Das contas fora do horário acordado, as que têm um compromisso ou uma tarefa com horário vencendo agora. São duas
 * consultas para todas juntas, só com datas e horários: as outras continuam puladas.
 */
async function dueWhileAsleep(asleep: Recipient[], now: Date): Promise<Recipient[]> {
  if (!asleep.length) return [];
  const local = new Map(asleep.map(({ profile }) => [profile.userId, zonedNow(profile.timezone, now)]));
  const ids = [...local.keys()];
  const dates = [...local.values()].map((zn) => zn.date).sort();
  const [first, last] = [dates[0]!, addDays(dates.at(-1)!, 1)];
  const [timedTasks, timedEvents] = await Promise.all([
    db
      .select({ userId: tasks.userId, dueDate: tasks.dueDate, dueTime: tasks.dueTime })
      .from(tasks)
      .where(and(inArray(tasks.userId, ids), isNull(tasks.completedAt), isNotNull(tasks.dueTime), gte(tasks.dueDate, first), lte(tasks.dueDate, last))),
    db
      .select({ userId: events.userId, date: events.date, startTime: events.startTime, reminderMinutes: events.reminderMinutes, recurrence: events.recurrence, recurrenceDays: events.recurrenceDays, recurrenceUntil: events.recurrenceUntil, exceptions: events.exceptions })
      .from(events)
      .where(and(inArray(events.userId, ids), isNotNull(events.startTime), eq(events.allDay, false), lte(events.date, last), or(gte(events.date, first), ne(events.recurrence, "none")))),
  ]);
  const due = new Set<string>();
  for (const t of timedTasks) {
    const zn = local.get(t.userId)!;
    if (t.dueDate === zn.date && isDue(timeToMinutes(t.dueTime!), zn.minutes)) due.add(t.userId);
  }
  for (const e of timedEvents) {
    const zn = local.get(e.userId)!;
    const at = timeToMinutes(e.startTime!) - (e.reminderMinutes ?? DEFAULT_EVENT_LEAD);
    if ((isDue(at, zn.minutes) && occursOn(e, zn.date)) || (isDue(at + 24 * 60, zn.minutes) && occursOn(e, addDays(zn.date, 1)))) due.add(e.userId);
  }
  return asleep.filter(({ profile }) => due.has(profile.userId));
}

/**
 * Executado a cada 15 minutos por um agendador externo (ver README). Contas fora do horário em que estão acordadas só
 * são processadas quando algo que a pessoa marcou vence agora; as demais são processadas em paralelo, com poucas
 * conexões simultâneas (o pool serverless tem 5), e uma falha numa conta não afeta as outras.
 */
export async function runReminders(now = new Date()): Promise<{ users: number; checked: number; due: number; sent: number; snoozed: number }> {
  const snoozed = await deliverSnoozed(now).catch((err) => {
    console.error("[lembretes] falha nos adiados", safeErrorMessage(err));
    return 0;
  });
  const recipients = await usersWithDevices();
  const awake = recipients.filter((r) => withinAwakeWindow(r.profile, now));
  const woken = await dueWhileAsleep(recipients.filter((r) => !awake.includes(r)), now).catch((err) => {
    console.error("[lembretes] falha fora do horário acordado", safeErrorMessage(err));
    return [];
  });
  const toCheck = [...awake, ...woken];
  let due = 0;
  let sent = 0;
  await forEachLimited(toCheck, 4, async (recipient) => {
    try {
      const { reminders, nowMinutes, cap, dayStart } = await remindersFor(recipient, now);
      let list = selectDue(reminders, nowMinutes);
      if (cap > 0 && list.length > 0) list = applyDailyCap(list, await sentSince(recipient.profile.userId, dayStart), cap);
      for (const r of list) {
        due += 1;
        sent += await deliver(recipient.profile.userId, r, now);
      }
    } catch (err) {
      console.error("[lembretes] falha para uma conta", safeErrorMessage(err));
    }
  });
  return { users: recipients.length, checked: toCheck.length, due, sent, snoozed };
}

/**
 * Resumo do dia para quem só tem o cron diário da Vercel (plano gratuito): envia uma vez por dia,
 * depois do horário escolhido para o resumo (padrão: logo depois de acordar) e antes do meio-dia.
 */
export async function runMorningDigest(now = new Date()): Promise<number> {
  const recipients = await usersWithDevices();
  let sent = 0;
  const eligible = recipients.filter(({ profile }) => {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs };
    if (!prefs.dailySummary) return false;
    const zn = zonedNow(profile.timezone, now);
    return zn.minutes >= summaryMinutes(prefs, profile.wakeTime) && zn.minutes < 12 * 60;
  });
  await forEachLimited(eligible, 4, async (recipient) => {
    try {
      const { reminders } = await remindersFor(recipient, now);
      const summary = reminders.find((r) => r.key.startsWith("resumo:"));
      if (summary) sent += await deliver(recipient.profile.userId, summary, now);
    } catch (err) {
      console.error("[resumo] falha para uma conta", safeErrorMessage(err));
    }
  });
  return sent;
}

/** Nome usado pelas contas dos testes ponta a ponta (tests/e2e/env.ts). */
export const E2E_ACCOUNT_NAME = "Alex Teste";

/** Erros e execuções agendadas por 30 dias; envios de e-mail por 90 dias; auditoria do painel por 1 ano. */
async function purgeOperationRecords(now: Date): Promise<void> {
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  await Promise.all([
    db.delete(errorLog).where(lt(errorLog.createdAt, daysAgo(30))),
    db.delete(cronRuns).where(lt(cronRuns.startedAt, daysAgo(30))),
    db.delete(emailLog).where(lt(emailLog.createdAt, daysAgo(90))),
    db.delete(adminAuditLog).where(lt(adminAuditLog.createdAt, daysAgo(365))),
  ]);
}

/** Limpeza diária de registros temporários. */
export async function dailyCleanup(now = new Date()): Promise<void> {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const quarterAgo = new Date(now.getTime() - 90 * 86_400_000);
  await Promise.all([
    db.delete(notificationLog).where(lt(notificationLog.sentAt, weekAgo)),
    // Central de notificações: histórico de 90 dias. Suporte: resolvidas há mais de 1 ano.
    purgeOldNotifications(now),
    purgeOldTickets(now),
    purgeSessions(now),
    purgeAttempts(now),
    purgeEmailTokens(now),
    purgeLoginCodes(now),
    purgePasskeys(now),
    // Caixa de saída de testes: 1 dia.
    db.delete(emailLog).where(and(eq(emailLog.provider, "teste"), lt(emailLog.createdAt, dayAgo))),
    // Registros de operação: ficam enquanto houver um incidente em apuração (RETENTION_HOLD_UNTIL).
    recordsOnHold(now) ? null : purgeOperationRecords(now),
    // IA externa: consumo por pessoa e diagnósticos por 90 dias (só números e resultados de teste).
    db.delete(aiUsage).where(lt(aiUsage.date, quarterAgo.toISOString().slice(0, 10))),
    db.delete(aiDiagnostics).where(lt(aiDiagnostics.createdAt, quarterAgo)),
    // Métricas por 400 dias.
    db.delete(dailyActivity).where(lt(dailyActivity.date, new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10))),
    db.delete(featureUsage).where(lt(featureUsage.date, new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10))),
    // Cache público do código de barras: "não encontrado" por 7 dias; produtos por 120 dias.
    db.delete(foodProducts).where(and(eq(foodProducts.found, false), lt(foodProducts.fetchedAt, weekAgo))),
    db.delete(foodProducts).where(lt(foodProducts.fetchedAt, new Date(now.getTime() - 120 * 86_400_000))),
    // Painel da família: exclusões pedidas pelo responsável que venceram (7 dias), vínculos de quem
    // fez 18 anos, tempo de uso por 90 dias e histórico da supervisão por 1 ano.
    purgeScheduledDeletions(now),
    endLinksAtAdulthood(now),
    db.delete(usageMinutes).where(lt(usageMinutes.date, quarterAgo.toISOString().slice(0, 10))),
    db.delete(familyEvents).where(lt(familyEvents.createdAt, new Date(now.getTime() - 365 * 86_400_000))),
    // Cadastros que exigiam confirmação e não foram confirmados em 7 dias liberam o e-mail (quem já usa
    // a conta tem perfil e nunca entra aqui).
    db
      .delete(users)
      .where(
        and(
          eq(users.verificationRequired, true),
          isNull(users.emailVerifiedAt),
          lt(users.createdAt, weekAgo),
          notExists(db.select({ one: sql`1` }).from(profiles).where(eq(profiles.userId, users.id))),
        ),
      ),
    // Contas dos testes automáticos contra produção (marcadas como teste, e-mail
    // "e2e.<código>@example.com" ou "push.<código>@example.com" e nome de teste): o próprio teste
    // exclui a conta no fim; isto só remove as que uma execução interrompida deixou, depois de 6 horas.
    db
      .delete(users)
      .where(
        and(
          eq(users.isTest, true),
          sql`${users.email} ~ '^(e2e|push)\\.[a-z0-9]+@example\\.com$'`,
          inArray(users.name, [E2E_ACCOUNT_NAME, "Teste Push"]),
          lt(users.createdAt, new Date(now.getTime() - 6 * 3_600_000)),
        ),
      ),
  ]);
}
