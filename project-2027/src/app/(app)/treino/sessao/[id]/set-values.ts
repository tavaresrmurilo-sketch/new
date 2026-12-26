/** Séries do treino ao vivo como estão na tela: textos dos campos, limites e o que vai para o servidor. */
import { completionValues, durationFromText, durationText, isTimedExercise, targetOf } from "@/lib/training/completion";
import { kgText, type DoneSet } from "@/lib/training/live";
import type { ExerciseDetails } from "@/lib/training/options";
import type { PreviousBest } from "@/lib/training/records";

export type LoggerSet = {
  id: string;
  setNumber: number;
  targetReps: string | null;
  /** Carga planejada na ficha para esta série (a realizada fica em loadKg). */
  targetLoadKg: number | null;
  reps: number | null;
  loadKg: number | null;
  durationSec: number | null;
  restSeconds: number;
  completed: boolean;
};

export type LoggerExercise = {
  key: string;
  exerciseId: string;
  /** Posição no treino (as séries de um exercício ficam agrupadas por posição). */
  position: number;
  name: string;
  /** Rótulo do grupo muscular (para exibir) e a chave (para buscar substitutos). */
  muscleGroup: string;
  muscleGroupKey: string;
  category: string;
  equipment: string;
  measure: string;
  details: ExerciseDetails;
  notes: string;
  /** Últimos treinos com este exercício, do mais recente para o mais antigo. */
  recent: Array<{ date: string; effort: number | null; sets: DoneSet[] }>;
  /** Melhores marcas antes deste treino (null = sem registro ou sem aviso de recorde). */
  best: PreviousBest | null;
  sets: LoggerSet[];
};

/** Campos da série como estão na tela. `duration` fica na unidade da ficha do exercício (min ou s). */
export type Values = { reps: string; loadKg: string; duration: string };
export type Entry = { values: Values; completed: boolean };
export type Unit = "s" | "min";
/** O que vai para o servidor (tempo já em segundos). */
export type Payload = { id: string; reps: string; loadKg: string; durationSec: string; completed: boolean };

export const numberText = (n: number | null) => (n === null || n === undefined ? "" : String(n).replace(".", ","));
export const numberOf = (text: string): number | null => {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) ? n : null;
};

/** Mesmos limites do servidor: campo vazio ou um número dentro da faixa. */
function withinLimit(text: string, max: number): boolean {
  if (!text.trim()) return true;
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= max;
}

const LIMITS = { reps: 500, loadKg: 500, durationSec: 36_000 } as const;

/** Série que o servidor aceita. Valor fora do limite fica no aparelho, em destaque, até ser corrigido. */
export const acceptable = (p: Payload) => withinLimit(p.reps, LIMITS.reps) && withinLimit(p.loadKg, LIMITS.loadKg) && withinLimit(p.durationSec, LIMITS.durationSec);

/** Tempo digitado (na unidade da ficha) → segundos, em texto; "x" quando não é um número. */
export function secondsText(text: string, unit: Unit): string {
  const clean = text.trim();
  if (!clean) return "";
  const n = Number(clean.replace(",", "."));
  return Number.isFinite(n) ? String(Math.round(unit === "min" ? n * 60 : n)) : "x";
}

export function invalidOf(values: Values, unit: Unit): { reps: boolean; loadKg: boolean; duration: boolean } {
  return {
    reps: !withinLimit(values.reps, LIMITS.reps),
    loadKg: !withinLimit(values.loadKg, LIMITS.loadKg),
    duration: !withinLimit(secondsText(values.duration, unit), LIMITS.durationSec),
  };
}

/** O que ficou guardado no aparelho de volta para a tela (ao reabrir o treino). */
export function entryFromPayload(p: Payload, unit: Unit): Entry {
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const seconds = Number(text(p.durationSec));
  return {
    values: { reps: text(p.reps), loadKg: text(p.loadKg), duration: text(p.durationSec) && Number.isFinite(seconds) ? durationText(seconds, unit) : "" },
    completed: p.completed === true,
  };
}

/** Colunas da tabela de séries (cabeçalho e linhas). Mais estreitas nas telas de 320 px. */
export const setGrid = (timed: boolean) =>
  timed ? "grid-cols-[2rem_4rem_1fr_3rem] max-[359px]:grid-cols-[1.25rem_3rem_1fr_2.75rem]" : "grid-cols-[2rem_4rem_1fr_1fr_3rem] max-[359px]:grid-cols-[1.25rem_3rem_1fr_1fr_2.75rem]";

/** Como o exercício é registrado: por tempo (e em que unidade) ou por repetições. */
export function timingOf(exercise: Pick<LoggerExercise, "measure" | "sets">): { timed: boolean; unit: Unit } {
  const first = exercise.sets[0]?.targetReps ?? null;
  if (!isTimedExercise(exercise.measure, first)) return { timed: false, unit: "s" };
  const target = targetOf(exercise.measure, first);
  return { timed: true, unit: target.field === "tempo" ? target.unit : "s" };
}

export function entryFrom(set: LoggerSet, unit: Unit): Entry {
  return { values: { reps: numberText(set.reps), loadKg: numberText(set.loadKg), duration: durationText(set.durationSec, unit) }, completed: set.completed };
}

/** Os textos da tela como números (para somar, comparar e mostrar). */
export function doneSetOf(values: Values, unit: Unit): DoneSet {
  return { reps: numberOf(values.reps), loadKg: numberOf(values.loadKg), durationSec: durationFromText(values.duration, unit) };
}

/** Ao marcar como feita: o que ficou em branco vem da ficha (faixa "8-12" → 8; "20 min" → 20). Nunca bloqueia. */
export function completedValues(exercise: LoggerExercise, set: LoggerSet, values: Values, unit: Unit): Values {
  const filled = completionValues(targetOf(exercise.measure, set.targetReps), doneSetOf(values, unit));
  return { reps: values.reps || numberText(filled.reps), loadKg: values.loadKg, duration: values.duration || durationText(filled.durationSec, unit) };
}

export function plannedLabel(set: LoggerSet, timed: boolean): string {
  if (timed) return set.targetReps ?? "sem meta";
  return `${set.targetLoadKg ? kgText(set.targetLoadKg) : "sem carga"} × ${set.targetReps ?? "—"}`;
}

/** "Leg press, série 2 · 80 kg × 12": a próxima série, com a carga que está na tela. */
export function describeNext(exercise: LoggerExercise, set: LoggerSet, values: Values): string {
  const { timed } = timingOf(exercise);
  const load = numberOf(values.loadKg);
  const plan = timed ? (set.targetReps ?? "") : `${load ? `${kgText(load)} × ` : ""}${set.targetReps ?? "—"}`;
  return `${exercise.name}, série ${set.setNumber}${plan ? ` · ${plan}` : ""}`;
}

/** "3 × 8-12 · 20 kg" a partir das séries planejadas. */
export function plannedSummary(exercise: LoggerExercise, timed: boolean): string {
  const reps = exercise.sets.map((s) => s.targetReps || "—");
  const sameReps = reps.every((r) => r === reps[0]);
  const loads = exercise.sets.map((s) => s.targetLoadKg);
  const sameLoad = loads.every((l) => l === loads[0]);
  const parts = [`${exercise.sets.length} × ${sameReps ? reps[0] : reps.join("/")}`];
  if (!timed && loads.some((l) => l !== null)) parts.push(sameLoad ? kgText(loads[0]!) : `${loads.map((l) => (l === null ? "—" : numberText(l))).join("/")} kg`);
  return parts.join(" · ");
}
