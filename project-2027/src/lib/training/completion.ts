/**
 * Conclusão de séries: como cada série é registrada (repetições ou tempo) e quais valores entram
 * quando a pessoa marca a série como feita sem digitar nada. Vale para qualquer meta de ficha de
 * instrutor: "10", "8-12", "8 a 12", "falha", "máx", "30s", "20-30s", "30s cada lado", "20 min",
 * "1,5 min", "1:30". Funções puras, usadas na tela e no servidor.
 */

export type CompletionTarget =
  /** Repetições: `value` é o número da ficha (numa faixa, o menor); null em "falha", "máx"... */
  | { field: "reps"; value: number | null }
  /** Tempo: em segundos; `unit` diz como mostrar ("min" quando a ficha fala em minutos). */
  | { field: "tempo"; seconds: number | null; unit: "s" | "min" };

const MINUTES = /(\d+(?:[.,]\d+)?)\s*(?:-|–|a|até)?\s*(?:\d+(?:[.,]\d+)?)?\s*(?:min|minutos?)\b/;
const HOURS = /(\d+(?:[.,]\d+)?)\s*(?:h|horas?)\b/;
const SECONDS = /(\d{1,4})\s*(?:-|–|a|até)?\s*(?:\d{1,4})?\s*(?:s|seg|segundos?)\b/;
const CLOCK = /\b(\d{1,2}):([0-5]\d)\b/;
const FIRST_NUMBER = /(\d{1,4})/;

const toNumber = (text: string) => Number(text.replace(",", "."));

/** Repetições ou tempo, pelo tipo do exercício ou pela própria meta (ex.: "20 min" na esteira). */
export function targetOf(measure: string, raw: string | null | undefined): CompletionTarget {
  const text = (raw ?? "").toLowerCase().trim();
  const hours = text.match(HOURS);
  if (hours) return { field: "tempo", seconds: Math.round(toNumber(hours[1]!) * 3600), unit: "min" };
  const minutes = text.match(MINUTES);
  if (minutes) return { field: "tempo", seconds: Math.round(toNumber(minutes[1]!) * 60), unit: "min" };
  const clock = text.match(CLOCK);
  if (clock) return { field: "tempo", seconds: Number(clock[1]) * 60 + Number(clock[2]), unit: "s" };
  const seconds = text.match(SECONDS);
  if (seconds) return { field: "tempo", seconds: Number(seconds[1]), unit: "s" };
  const first = text.match(FIRST_NUMBER);
  const value = first && Number(first[1]) > 0 ? Number(first[1]) : null;
  if (measure === "tempo") return { field: "tempo", seconds: value, unit: "s" };
  return { field: "reps", value };
}

export type SetNumbers = { reps: number | null; loadKg: number | null; durationSec: number | null };

/**
 * Valores registrados ao marcar a série como feita: o que a pessoa digitou fica; o que ficou em
 * branco vem da ficha quando dá para saber (numa faixa como "8-12", o menor número). Sem número
 * na ficha ("falha", "máx"), a série é marcada mesmo assim, sem inventar valores.
 */
export function completionValues(target: CompletionTarget, current: SetNumbers): SetNumbers {
  if (target.field === "tempo") return { ...current, durationSec: current.durationSec ?? target.seconds };
  return { ...current, reps: current.reps ?? target.value };
}

/** Exercício registrado por tempo: o tipo é "tempo" ou a meta da 1ª série é de tempo. */
export function isTimedExercise(measure: string, firstTarget: string | null | undefined): boolean {
  return measure === "tempo" || targetOf(measure, firstTarget).field === "tempo";
}

/** Segundos → texto do campo na unidade da ficha ("20" min, "1,5" min ou "45" s). */
export function durationText(seconds: number | null, unit: "s" | "min"): string {
  if (seconds === null || seconds === undefined) return "";
  if (unit === "s") return String(seconds);
  const minutes = Math.round((seconds / 60) * 100) / 100;
  return String(minutes).replace(".", ",");
}

/** Texto do campo (na unidade da ficha) → segundos. Vazio ou inválido → null. */
export function durationFromText(text: string, unit: "s" | "min"): number | null {
  const n = toNumber(text.trim());
  if (!text.trim() || !Number.isFinite(n) || n <= 0) return null;
  return Math.round(unit === "min" ? n * 60 : n);
}

/** Série registrada por tempo: exercício de tempo ou só a duração preenchida (esteira de uma ficha). */
export function isTimedSet(measure: string, set: { reps: number | null; durationSec: number | null }): boolean {
  return measure === "tempo" || (set.durationSec !== null && set.durationSec > 0 && set.reps === null);
}

/** Duração para exibir: "45 s", "20 min", "1 min 30 s". */
export function formatSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds <= 0) return "—";
  if (seconds < 60) return `${seconds} s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return sec === 0 ? `${min} min` : `${min} min ${sec} s`;
}
