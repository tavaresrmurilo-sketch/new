import type { NotificationPrefs } from "@/lib/db/schema";

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  agenda: true,
  tasks: true,
  gym: true,
  gymMinutesBefore: 60,
  meals: true,
  hydration: true,
  hydrationIntervalMin: 120,
  sleep: true,
  sleepMinutesBefore: 30,
  dailySummary: true,
  checkin: true,
  stretch: true,
  stretchTime: "21:00",
  habits: true,
  habitsTime: "20:00",
  movement: false,
  movementTime: "18:00",
};

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
