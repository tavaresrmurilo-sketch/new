import { addDays, parseDate, weekdayOf } from "./dates";

export type Recurrence = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  none: "Não repete",
  daily: "Todos os dias",
  weekdays: "Dias úteis (seg–sex)",
  weekly: "Semanal",
  monthly: "Mensal",
};

export type RecurringLike = {
  date: string;
  recurrence: string;
  recurrenceDays: number[];
  recurrenceUntil: string | null;
  exceptions: string[];
};

/** Indica se um evento (possivelmente recorrente) acontece na data informada. */
export function occursOn(event: RecurringLike, date: string): boolean {
  if (date < event.date) return false;
  if (event.recurrenceUntil && date > event.recurrenceUntil) return false;
  if (event.exceptions.includes(date)) return false;
  switch (event.recurrence as Recurrence) {
    case "none":
      return date === event.date;
    case "daily":
      return true;
    case "weekdays": {
      const wd = weekdayOf(date);
      return wd >= 1 && wd <= 5;
    }
    case "weekly": {
      const days = event.recurrenceDays.length > 0 ? event.recurrenceDays : [weekdayOf(event.date)];
      return days.includes(weekdayOf(date));
    }
    case "monthly":
      return parseDate(date).d === parseDate(event.date).d;
    default:
      return date === event.date;
  }
}

/** Datas (inclusive) em que o evento ocorre dentro do intervalo. */
export function occurrencesInRange(event: RecurringLike, start: string, end: string): string[] {
  const result: string[] = [];
  const from = start > event.date ? start : event.date;
  const until = event.recurrenceUntil && event.recurrenceUntil < end ? event.recurrenceUntil : end;
  if (event.recurrence === "none") {
    return event.date >= start && event.date <= end && !event.exceptions.includes(event.date) ? [event.date] : [];
  }
  for (let d = from; d <= until; d = addDays(d, 1)) {
    if (occursOn(event, d)) result.push(d);
  }
  return result;
}

const RRULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Regra RRULE (RFC 5545) equivalente, usada na sincronização com o Google Calendar. */
export function toRRule(event: RecurringLike): string[] {
  const until = event.recurrenceUntil ? `;UNTIL=${event.recurrenceUntil.replace(/-/g, "")}T235959Z` : "";
  const rules: string[] = [];
  switch (event.recurrence as Recurrence) {
    case "daily":
      rules.push(`RRULE:FREQ=DAILY${until}`);
      break;
    case "weekdays":
      rules.push(`RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR${until}`);
      break;
    case "weekly": {
      const days = event.recurrenceDays.length > 0 ? event.recurrenceDays : [weekdayOf(event.date)];
      rules.push(`RRULE:FREQ=WEEKLY;BYDAY=${[...days].sort().map((d) => RRULE_DAYS[d]).join(",")}${until}`);
      break;
    }
    case "monthly":
      rules.push(`RRULE:FREQ=MONTHLY${until}`);
      break;
    default:
      return [];
  }
  if (event.exceptions.length > 0) {
    rules.push(`EXDATE;VALUE=DATE:${event.exceptions.map((d) => d.replace(/-/g, "")).join(",")}`);
  }
  return rules;
}
