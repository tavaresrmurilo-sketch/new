/**
 * Evolução dos treinos (módulo puro): junta os registros de cada treino em dias, semanas ou meses e
 * calcula cargas, repetições, frequência e desempenho. Só com o que a pessoa registrou.
 */
import { addDays, addMonths, diffDays, eachDay, endOfMonth, formatDateShort, formatDayMonth, formatMonthYear, startOfMonth, startOfWeek, weekdayLong, weekdayOf, weekdayShort } from "@/lib/dates";
import { decimalText } from "@/lib/number";
import { formatKg } from "./progress";

/** Um exercício num treino concluído, já somado pelo banco. */
export type ExerciseDay = {
  sessionId: string;
  date: string;
  exerciseId: string;
  name: string;
  /** Séries previstas (todas as linhas do treino) e feitas. */
  planned: number;
  sets: number;
  reps: number;
  volumeKg: number;
  /** Melhores marcas do treino: maior carga, força estimada, repetições numa série e tempo numa série. */
  bestLoad: number | null;
  e1rm: number | null;
  bestReps: number | null;
  bestSeconds: number | null;
};

export type Bucket = { start: string; end: string; label: string; full: string };
export type BucketSize = "dia" | "semana" | "mes";
export const EACH: Record<BucketSize, string> = { dia: "por dia", semana: "por semana", mes: "por mês" };

/** Divide um período em dias, semanas (de segunda a domingo) ou meses, sem passar das pontas dele. */
export function bucketsOf(start: string, end: string, size: BucketSize): Bucket[] {
  if (size === "dia") return eachDay(start, end).map((d) => ({ start: d, end: d, label: weekdayShort(weekdayOf(d)), full: formatDateShort(d) }));
  const out: Bucket[] = [];
  if (size === "semana") {
    for (let w = startOfWeek(start); w <= end; w = addDays(w, 7)) {
      const [from, to] = [w < start ? start : w, addDays(w, 6) > end ? end : addDays(w, 6)];
      out.push({ start: from, end: to, label: formatDayMonth(from), full: `Semana de ${formatDateShort(from)}` });
    }
    return out;
  }
  for (let m = startOfMonth(start); m <= end; m = addMonths(m, 1)) {
    const name = formatMonthYear(m);
    out.push({ start: m < start ? start : m, end: endOfMonth(m) > end ? end : endOfMonth(m), label: name.slice(0, 3), full: name.replace(/^./, (c) => c.toUpperCase()) });
  }
  return out;
}

/** Os recortes da tela de evolução dos treinos. */
export const RANGES = [
  { key: "12s", label: "12 semanas", title: "Últimas 12 semanas" },
  { key: "6m", label: "6 meses", title: "Últimos 6 meses" },
  { key: "1a", label: "1 ano", title: "Último ano" },
  { key: "tudo", label: "Tudo", title: "Desde o começo" },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];

/** Do recorte escolhido aos pedaços dos gráficos: semanas até 6 meses; daí em diante, meses. `since`: primeiro treino. */
export function rangeOf(key: RangeKey, today: string, since: string | null): { start: string; size: BucketSize; buckets: Bucket[] } {
  const week = startOfWeek(today);
  const weeksBack = (n: number) => addDays(week, -7 * (n - 1));
  const all = key === "tudo" ? (since ?? today) : null;
  const size: BucketSize = key === "1a" || (all !== null && all < weeksBack(26)) ? "mes" : "semana";
  const start = all !== null ? (size === "mes" ? startOfMonth(all) : all < weeksBack(12) ? startOfWeek(all) : weeksBack(12)) : key === "1a" ? startOfMonth(addMonths(startOfMonth(today), -11)) : weeksBack(key === "6m" ? 26 : 12);
  return { start, size, buckets: bucketsOf(start, size === "mes" ? endOfMonth(today) : addDays(week, 6), size) };
}

export const bucketIndex = (buckets: Bucket[], date: string): number => buckets.findIndex((b) => date >= b.start && date <= b.end);

export type TrainingBucket = Bucket & { sessions: number; sets: number; reps: number; volumeKg: number };

/** Treinos, séries, repetições e volume de cada pedaço do período. */
export function trainingByBucket(rows: ExerciseDay[], sessions: Array<{ id: string; date: string }>, buckets: Bucket[]): TrainingBucket[] {
  const out = buckets.map((b) => ({ ...b, sessions: 0, sets: 0, reps: 0, volumeKg: 0 }));
  for (const s of sessions) {
    const i = bucketIndex(buckets, s.date);
    if (i >= 0) out[i]!.sessions += 1;
  }
  for (const r of rows) {
    const i = bucketIndex(buckets, r.date);
    if (i < 0) continue;
    out[i]!.sets += r.sets;
    out[i]!.reps += r.reps;
    out[i]!.volumeKg += r.volumeKg;
  }
  return out.map((b) => ({ ...b, volumeKg: Math.round(b.volumeKg) }));
}

/** Semanas inteiras já encerradas: quantas tiveram pelo menos `goal` treinos. `since`: a pessoa começou no app neste dia. */
export function weeksWith(goal: number, buckets: Array<Bucket & { sessions: number | null }>, today: string, since: string): { hit: number; of: number } {
  const whole = buckets.filter((b) => b.sessions !== null && b.start >= since && b.end < today && diffDays(b.start, b.end) === 6);
  return { hit: whole.filter((b) => b.sessions! >= goal).length, of: whole.length };
}

/** Treinos em cada dia da semana (0 = domingo). */
export function byWeekday(sessions: Array<{ date: string }>): number[] {
  const days = Array<number>(7).fill(0);
  for (const s of sessions) days[weekdayOf(s.date)]! += 1;
  return days;
}

/** "segunda (12), quarta (11) e sexta (9)": os dias em que a pessoa mais treina; null com poucos treinos ou sem dias preferidos. */
export function favoriteDays(counts: number[]): string | null {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total < 6) return null;
  // Um dia conta quando recebe pelo menos a sua parte justa dos treinos (1 em cada 7).
  const top = counts.map((n, day) => ({ n, day })).filter((d) => d.n > 0 && d.n >= total / 7);
  if (top.length > 4) return null;
  const words = top.sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7)).map((d) => `${weekdayLong(d.day).split("-")[0]!.toLowerCase()} (${d.n})`);
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(", ")} e ${words.at(-1)}`;
}

/** Como a melhor marca de um exercício é medida: com carga, pela força estimada; sem carga, por repetições ou tempo. */
export type MarkKind = "forca" | "repeticoes" | "tempo";
export type Mark = { kind: MarkKind; value: number };

function kindOf(rows: ExerciseDay[]): MarkKind | null {
  if (rows.some((r) => r.e1rm)) return "forca";
  if (rows.some((r) => r.bestReps)) return "repeticoes";
  return rows.some((r) => r.bestSeconds) ? "tempo" : null;
}

const markOf = (r: ExerciseDay, kind: MarkKind): number | null => (kind === "forca" ? r.e1rm : kind === "repeticoes" ? r.bestReps : r.bestSeconds) || null;

export type ExerciseTrend = {
  exerciseId: string;
  name: string;
  sessions: number;
  sets: number;
  reps: number;
  kind: MarkKind | null;
  /** A melhor marca e a maior carga em cada treino, da mais antiga à mais recente. */
  marks: Array<{ date: string; value: number }>;
  loads: Array<{ date: string; value: number }>;
};

/** Os exercícios do período, dos mais treinados aos menos, com a história de cada um. */
export function trendsOf(rows: ExerciseDay[]): ExerciseTrend[] {
  const groups = new Map<string, ExerciseDay[]>();
  for (const r of rows) if (r.sets > 0) groups.set(r.exerciseId, [...(groups.get(r.exerciseId) ?? []), r]);
  return [...groups.values()]
    .map((list): ExerciseTrend => {
      const days = [...list].sort((a, b) => a.date.localeCompare(b.date));
      const kind = kindOf(days);
      return {
        exerciseId: days[0]!.exerciseId,
        name: days[0]!.name,
        sessions: days.length,
        sets: days.reduce((a, d) => a + d.sets, 0),
        reps: days.reduce((a, d) => a + d.reps, 0),
        kind,
        marks: kind === null ? [] : onePerDay(days.flatMap((d) => (markOf(d, kind) === null ? [] : [{ date: d.date, value: markOf(d, kind)! }]))),
        loads: onePerDay(days.flatMap((d) => (d.bestLoad ? [{ date: d.date, value: d.bestLoad }] : []))),
      };
    })
    .sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name, "pt-BR"));
}

/** Dois treinos no mesmo dia: vale a melhor marca do dia. */
function onePerDay(points: Array<{ date: string; value: number }>): Array<{ date: string; value: number }> {
  const best = new Map<string, number>();
  for (const p of points) best.set(p.date, Math.max(best.get(p.date) ?? 0, p.value));
  return [...best].map(([date, value]) => ({ date, value }));
}

export type Change = { exerciseId: string; name: string; kind: MarkKind; from: number; to: number; percent: number };

const percent = (from: number, to: number) => Math.round((to / from - 1) * 1000) / 10;

const UNIT: Record<Change["kind"], (v: number) => string> = {
  forca: (v) => formatKg(v),
  repeticoes: (v) => String(v),
  tempo: (v) => (v >= 120 ? `${decimalText(v / 60, 1)} min` : `${v} s`),
};
const WHAT: Record<Change["kind"], string> = { forca: "Força estimada", repeticoes: "Repetições numa série", tempo: "Tempo numa série" };

/** "Força estimada: 52 kg → 56 kg". */
export const changeDetail = (c: Change) => `${WHAT[c.kind]}: ${UNIT[c.kind](c.from)} → ${UNIT[c.kind](c.to)}`;

/** Do primeiro ao último treino do período, a mudança da melhor marca de cada exercício. */
export function changesWithin(trends: ExerciseTrend[]): Change[] {
  return trends.flatMap((t) => {
    if (t.kind === null || t.marks.length < 2) return [];
    const [from, to] = [t.marks[0]!.value, t.marks.at(-1)!.value];
    return [{ exerciseId: t.exerciseId, name: t.name, kind: t.kind, from, to, percent: percent(from, to) }];
  });
}

export type Plateau = { exerciseId: string; name: string; since: string; sessions: number };

/**
 * Exercícios parados: ainda treinados (nas últimas 4 semanas), com a melhor marca há 3 semanas ou
 * mais e pelo menos 3 treinos depois dela sem passar disso.
 */
export function plateausOf(trends: ExerciseTrend[], today: string): Plateau[] {
  return trends.flatMap((t) => {
    const last = t.marks.at(-1);
    if (!last || diffDays(last.date, today) > 28) return [];
    const best = Math.max(...t.marks.map((m) => m.value));
    const at = t.marks.findIndex((m) => m.value === best);
    const after = t.marks.length - 1 - at;
    return after >= 3 && diffDays(t.marks[at]!.date, last.date) >= 21 ? [{ exerciseId: t.exerciseId, name: t.name, since: t.marks[at]!.date, sessions: after }] : [];
  });
}

/** A melhor marca de cada exercício neste período, comparada à do período anterior (na mesma medida). */
export function changesBetween(current: ExerciseTrend[], previous: ExerciseTrend[]): Change[] {
  const before = new Map(previous.map((t) => [t.exerciseId, t]));
  const best = (t: ExerciseTrend) => Math.max(...t.marks.map((m) => m.value));
  return current.flatMap((t) => {
    const old = before.get(t.exerciseId);
    if (t.kind === null || !old || old.kind !== t.kind || t.marks.length === 0 || old.marks.length === 0) return [];
    return [{ exerciseId: t.exerciseId, name: t.name, kind: t.kind, from: best(old), to: best(t), percent: percent(best(old), best(t)) }];
  });
}

/**
 * Desempenho médio: 100 é o começo do período; 105 quer dizer que, em média, as melhores marcas estão
 * 5% acima. Cada exercício é comparado só com ele mesmo, entra na conta a partir do primeiro registro
 * e, quando não é treinado numa semana, mantém a última marca (trocar de ficha não derruba a linha).
 */
export function performanceIndex(trends: ExerciseTrend[], buckets: Bucket[]): Array<number | null> {
  const known = new Map<string, number>();
  let level = 100;
  let started = false;
  const lastUsed = Math.max(-1, ...trends.flatMap((t) => t.marks.map((m) => bucketIndex(buckets, m.date))));
  return buckets.map((b, i) => {
    if (i > lastUsed) return null;
    const marks = trends.flatMap((t) => {
      const inside = t.marks.filter((m) => m.date >= b.start && m.date <= b.end);
      return inside.length ? [{ id: t.exerciseId, value: Math.max(...inside.map((m) => m.value)) }] : [];
    });
    const change = marks.reduce((sum, m) => sum + (known.has(m.id) ? Math.log(m.value / known.get(m.id)!) : 0), 0);
    if (known.size > 0) level *= Math.exp(change / known.size);
    for (const m of marks) known.set(m.id, m.value);
    if (marks.length > 0) started = true;
    return started ? Math.round(level * 10) / 10 : null;
  });
}

/** Séries feitas do total previsto nos treinos concluídos (%). */
export function completionRate(rows: ExerciseDay[]): number | null {
  const planned = rows.reduce((a, r) => a + r.planned, 0);
  return planned === 0 ? null : Math.round((rows.reduce((a, r) => a + r.sets, 0) / planned) * 100);
}
