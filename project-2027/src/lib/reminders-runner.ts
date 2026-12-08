import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { getEventsBetween, getDayAgenda } from "@/lib/data/agenda";
import { getHydrationTotal, getReadiness } from "@/lib/data/recovery";
import { timeToMinutes, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { authAttempts, notificationLog, profiles, pushSubscriptions, sessions, type MealSlot, type Profile } from "@/lib/db/schema";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { sendPush } from "@/lib/push";
import { computeReminders, selectDue, type Reminder, type ReminderItem } from "@/lib/reminders";

async function usersWithDevices(): Promise<Profile[]> {
  const ids = await db.selectDistinct({ userId: pushSubscriptions.userId }).from(pushSubscriptions);
  if (ids.length === 0) return [];
  const rows = await Promise.all(ids.map(({ userId }) => db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1)));
  return rows.flat().filter((p) => p.onboardedAt !== null);
}

async function remindersFor(profile: Profile, now: Date): Promise<{ reminders: Reminder[]; nowMinutes: number }> {
  const zn = zonedNow(profile.timezone, now);
  const prefs = { ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs };
  const [day, events, water, readiness] = await Promise.all([
    getDayAgenda(profile.userId, profile, zn.date, { includeMeals: true, includeRoutine: false, includeGoogle: false }),
    getEventsBetween(profile.userId, zn.date, zn.date),
    getHydrationTotal(profile.userId, zn.date),
    getReadiness(profile.userId, zn.date),
  ]);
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
    items,
    untimedTaskCount: day.untimedTasks.length,
    hydrationMl: water,
    hydrationGoalMl: profile.hydrationGoalMl,
    hasCheckin: readiness.hasCheckin,
    hasSleepLog: readiness.hasSleep,
  });
  return { reminders, nowMinutes: zn.minutes };
}

/** Envia um lembrete só se ainda não tiver saído (chave única por atleta). */
async function deliver(userId: string, r: Reminder): Promise<number> {
  const claimed = await db.insert(notificationLog).values({ userId, key: r.key }).onConflictDoNothing().returning({ key: notificationLog.key });
  if (claimed.length === 0) return 0;
  const result = await sendPush(userId, { title: r.title, body: r.body, url: r.url, tag: r.tag });
  // Nenhum aparelho recebeu por falha temporária: libera para nova tentativa na próxima execução.
  if (result.sent === 0 && result.failed > 0) {
    await db.delete(notificationLog).where(and(eq(notificationLog.userId, userId), eq(notificationLog.key, r.key)));
  }
  return result.sent;
}

/** Executado a cada poucos minutos por um agendador externo (ver README). */
export async function runReminders(now = new Date()): Promise<{ users: number; due: number; sent: number }> {
  const users = await usersWithDevices();
  let due = 0;
  let sent = 0;
  for (const profile of users) {
    try {
      const { reminders, nowMinutes } = await remindersFor(profile, now);
      for (const r of selectDue(reminders, nowMinutes, 20)) {
        due += 1;
        sent += await deliver(profile.userId, r);
      }
    } catch (err) {
      console.error("[lembretes] falha para um atleta", err);
    }
  }
  return { users: users.length, due, sent };
}

/**
 * Resumo da manhã para quem só tem o cron diário da Vercel (plano gratuito): envia uma vez
 * por dia, entre o horário de acordar e o meio-dia.
 */
export async function runMorningDigest(now = new Date()): Promise<number> {
  const users = await usersWithDevices();
  let sent = 0;
  for (const profile of users) {
    try {
      const prefs = { ...DEFAULT_NOTIFICATION_PREFS, ...profile.notificationPrefs };
      if (!prefs.dailySummary) continue;
      const zn = zonedNow(profile.timezone, now);
      if (zn.minutes < timeToMinutes(profile.wakeTime) || zn.minutes >= 12 * 60) continue;
      const { reminders } = await remindersFor(profile, now);
      const summary = reminders.find((r) => r.key.startsWith("resumo:"));
      if (summary) sent += await deliver(profile.userId, summary);
    } catch (err) {
      console.error("[resumo] falha para um atleta", err);
    }
  }
  return sent;
}

/** Limpeza diária de registros temporários. */
export async function dailyCleanup(now = new Date()): Promise<void> {
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000);
  await Promise.all([
    db.delete(notificationLog).where(lt(notificationLog.sentAt, weekAgo)),
    db.delete(sessions).where(lt(sessions.expiresAt, now)),
    db.delete(authAttempts).where(and(lt(authAttempts.createdAt, twoDaysAgo))),
  ]);
}
