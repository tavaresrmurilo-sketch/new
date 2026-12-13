import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { minutesToTime, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { notificationLog, snoozedReminders, type Profile } from "@/lib/db/schema";
import { REMINDER_WINDOW, type Reminder } from "@/lib/reminders";
import { remindersFor } from "@/lib/reminders-runner";

export type ReminderStatus = "proximo" | "enviado" | "adiado" | "pulado" | "perdido";

export type TodayReminder = Pick<Reminder, "key" | "at" | "title" | "body" | "url" | "tag" | "essential"> & {
  time: string;
  status: ReminderStatus;
  /** Novo horário (HH:MM) de um lembrete adiado. */
  snoozedTo: string | null;
};

/**
 * Lembretes de hoje da pessoa, com o estado de cada um: os mesmos que o agendador calcula (já
 * sem os desligados e respeitando o horário silencioso), mais o que foi enviado, adiado ou pulado.
 */
export async function getTodayReminders(owner: { profile: Profile; birthDate: string | null }, now = new Date()) {
  const { reminders, nowMinutes, dayStart } = await remindersFor(owner, now);
  const keys = reminders.map((r) => r.key);
  const [logs, snoozes] = keys.length
    ? await Promise.all([
        db
          .select({ key: notificationLog.key, status: notificationLog.status })
          .from(notificationLog)
          .where(and(eq(notificationLog.userId, owner.profile.userId), inArray(notificationLog.key, keys))),
        db
          .select({ key: snoozedReminders.reminderKey, sendAt: snoozedReminders.sendAt })
          .from(snoozedReminders)
          .where(and(eq(snoozedReminders.userId, owner.profile.userId), inArray(snoozedReminders.reminderKey, keys))),
      ])
    : [[], []];
  const statusByKey = new Map(logs.map((l) => [l.key, l.status]));
  const snoozeByKey = new Map(snoozes.map((s) => [s.key, s.sendAt]));
  const items: TodayReminder[] = reminders.map((r) => {
    const logged = statusByKey.get(r.key);
    const snoozedAt = snoozeByKey.get(r.key);
    const status: ReminderStatus =
      logged === "pulado" ? "pulado" : logged === "adiado" ? (snoozedAt ? "adiado" : "enviado") : logged ? "enviado" : r.at <= nowMinutes - REMINDER_WINDOW.late ? "perdido" : "proximo";
    return {
      key: r.key,
      at: r.at,
      time: minutesToTime(Math.max(0, r.at)),
      title: r.title,
      body: r.body,
      url: r.url,
      tag: r.tag,
      essential: r.essential,
      status,
      snoozedTo: snoozedAt ? zonedNow(owner.profile.timezone, snoozedAt).time : null,
    };
  });
  return { items, nowMinutes, dayStart };
}
