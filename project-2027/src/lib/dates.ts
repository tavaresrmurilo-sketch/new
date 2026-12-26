/**
 * Datas do app trabalham com strings "YYYY-MM-DD" e horários "HH:MM" no fuso do usuário
 * (padrão America/Sao_Paulo). Assim a rotina segue o relógio de parede, sem surpresas de UTC.
 */

export const DEFAULT_TZ = "America/Sao_Paulo";

export type ZonedNow = {
  date: string;
  time: string;
  minutes: number;
  weekday: number;
  hour: number;
};

/** Montar o formatador custa bem mais que usar, e cada tela converte dezenas de horários: um por fuso basta. */
const formatterByZone = new Map<string, Intl.DateTimeFormat>();
/** Na prática são poucos fusos. O teto existe porque o nome vem da conta e pode ser escrito de muitos jeitos. */
const MAX_ZONES = 50;

function formatterFor(tz: string): Intl.DateTimeFormat {
  let fmt = formatterByZone.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    if (formatterByZone.size >= MAX_ZONES) formatterByZone.clear();
    formatterByZone.set(tz, fmt);
  }
  return fmt;
}

function partsInTz(date: Date, tz: string) {
  const map: Record<string, string> = {};
  for (const p of formatterFor(tz).formatToParts(date)) map[p.type] = p.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

export function zonedNow(tz: string = DEFAULT_TZ, now: Date = new Date()): ZonedNow {
  const p = partsInTz(now, tz);
  const date = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  return {
    date,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
    minutes: p.hour * 60 + p.minute,
    weekday: weekdayOf(date),
    hour: p.hour,
  };
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseDate(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d };
}

function toUtcMs(date: string): number {
  const { y, m, d } = parseDate(date);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): string {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  return fromUtcMs(toUtcMs(date)) === date;
}

export function addDays(date: string, days: number): string {
  return fromUtcMs(toUtcMs(date) + days * 86_400_000);
}

export function addMonths(date: string, months: number): string {
  const { y, m, d } = parseDate(date);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return fromUtcMs(target.getTime());
}

/** Diferença em dias (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / 86_400_000);
}

/** 0 = domingo ... 6 = sábado. */
export function weekdayOf(date: string): number {
  return new Date(toUtcMs(date)).getUTCDay();
}

/** Início da semana (segunda-feira). */
export function startOfWeek(date: string): string {
  const wd = weekdayOf(date);
  const delta = wd === 0 ? -6 : 1 - wd;
  return addDays(date, delta);
}

export function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

export function startOfMonth(date: string): string {
  const { y, m } = parseDate(date);
  return `${y}-${pad(m)}-01`;
}

export function endOfMonth(date: string): string {
  const { y, m } = parseDate(date);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${pad(m)}-${pad(last)}`;
}

/** Grade do calendário mensal começando na segunda-feira (6 semanas). */
export function monthGrid(date: string): string[] {
  const first = startOfMonth(date);
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(normalized / 60))}:${pad(normalized % 60)}`;
}

export function isValidTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

/** Minutos de sono entre a hora de deitar e a de acordar (atravessando a meia-noite). */
export function sleepDurationMinutes(bedtime: string, wakeTime: string): number {
  const bed = timeToMinutes(bedtime);
  const wake = timeToMinutes(wakeTime);
  const diff = wake - bed;
  return diff > 0 ? diff : diff + 1440;
}

/** Deslocamento (em minutos) do fuso em relação ao UTC em um instante. */
export function tzOffsetMinutes(at: Date, tz: string): number {
  const p = partsInTz(at, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** Converte data + hora locais (no fuso informado) para o instante UTC correspondente. */
export function zonedToUtc(date: string, time: string, tz: string = DEFAULT_TZ): Date {
  const { y, m, d } = parseDate(date);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh || 0, mm || 0);
  const offset1 = tzOffsetMinutes(new Date(guess), tz);
  let result = guess - offset1 * 60000;
  const offset2 = tzOffsetMinutes(new Date(result), tz);
  if (offset2 !== offset1) result = guess - offset2 * 60000;
  return new Date(result);
}

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAY_LONG = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MONTH_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function weekdayShort(weekday: number): string {
  return WEEKDAY_SHORT[weekday] ?? "";
}

export function weekdayLong(weekday: number): string {
  return WEEKDAY_LONG[weekday] ?? "";
}

/** "sábado, 5 de dezembro" */
export function formatDateLong(date: string): string {
  const { m, d } = parseDate(date);
  return `${weekdayLong(weekdayOf(date))}, ${d} de ${MONTH_LONG[m - 1]}`;
}

/** "5 de dezembro de 2026" */
export function formatDateFull(date: string): string {
  const { y, m, d } = parseDate(date);
  return `${d} de ${MONTH_LONG[m - 1]} de ${y}`;
}

/** "05/12" */
export function formatDateShort(date: string): string {
  const { m, d } = parseDate(date);
  return `${pad(d)}/${pad(m)}`;
}

/** "05/12/2026" */
export function formatDateBr(date: string): string {
  const { y, m, d } = parseDate(date);
  return `${pad(d)}/${pad(m)}/${y}`;
}

/** "5 dez" */
export function formatDayMonth(date: string): string {
  const { m, d } = parseDate(date);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

/** "dezembro de 2026" */
export function formatMonthYear(date: string): string {
  const { y, m } = parseDate(date);
  return `${MONTH_LONG[m - 1]} de ${y}`;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${pad(m)}`;
}

export function relativeDayLabel(date: string, today: string): string {
  const diff = diffDays(today, date);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  if (diff === -1) return "Ontem";
  if (diff > 1 && diff < 7) return weekdayLong(weekdayOf(date)).replace(/^./, (c) => c.toUpperCase());
  return formatDateShort(date);
}

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function capitalize(text: string): string {
  return text.replace(/^./, (c) => c.toUpperCase());
}
