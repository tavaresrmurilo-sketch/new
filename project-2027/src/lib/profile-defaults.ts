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
};

export const DIVE_EVENTS = [
  { value: "trampolim_1m", label: "Trampolim 1 m" },
  { value: "trampolim_3m", label: "Trampolim 3 m" },
  { value: "plataforma", label: "Plataforma" },
  { value: "sincro_trampolim", label: "Sincronizado trampolim" },
  { value: "sincro_plataforma", label: "Sincronizado plataforma" },
] as const;

export const DIVE_EVENT_LABEL: Record<string, string> = Object.fromEntries(DIVE_EVENTS.map((e) => [e.value, e.label]));

export const DEFAULT_HABITS = [
  { name: "Mobilidade 10 min", icon: "activity", color: "blue" },
  { name: "Visualização dos saltos", icon: "brain", color: "cyan" },
  { name: "Dormir no horário", icon: "moon", color: "violet" },
  { name: "Café da manhã reforçado", icon: "coffee", color: "amber" },
];

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const DEFAULT_PREP_START = "2026-12-05";
