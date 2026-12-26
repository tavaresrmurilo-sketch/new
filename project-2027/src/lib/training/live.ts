/**
 * Regras da tela do treino ao vivo: qual é a série da vez, que séries acompanham a carga digitada,
 * os botões de ajuste, o texto do que foi feito e a comparação com a última vez. Funções puras.
 */
import { decimalText } from "@/lib/number";
import { formatSeconds } from "@/lib/training/completion";

/** O que foi registrado numa série. */
export type DoneSet = { reps: number | null; loadKg: number | null; durationSec: number | null };

export const MAX_LOAD_KG = 500;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** "57,5 kg" (com até duas casas: há anilhas de 1,25 kg). */
export function kgText(kg: number): string {
  return `${decimalText(kg, 2)} kg`;
}

/**
 * Séries feitas em poucas palavras, juntando as que têm a mesma carga: "57,5 kg × 9, 8, 7",
 * "40 kg × 10; 45 kg × 8, 8", "12, 10, 10 repetições", "3 × 40 s". Vazio quando não há números.
 */
export function setsText(sets: readonly DoneSet[], timed: boolean): string {
  if (timed) {
    const times = sets.map((s) => (s.durationSec ? formatSeconds(s.durationSec) : "—"));
    if (times.every((t) => t === "—")) return "";
    return times.length > 1 && times.every((t) => t === times[0]) ? `${times.length} × ${times[0]}` : times.join(", ");
  }
  const groups: Array<{ load: number; reps: Array<number | null> }> = [];
  for (const s of sets) {
    const load = s.loadKg && s.loadKg > 0 ? s.loadKg : 0;
    const last = groups[groups.length - 1];
    if (last && last.load === load) last.reps.push(s.reps);
    else groups.push({ load, reps: [s.reps] });
  }
  return groups
    .map(({ load, reps }) => {
      const known = reps.some((r) => r !== null);
      const list = reps.map((r) => r ?? "—").join(", ");
      if (load > 0) return known ? `${kgText(load)} × ${list}` : kgText(load);
      if (!known) return "";
      return `${list} ${reps.length === 1 && reps[0] === 1 ? "repetição" : "repetições"}`;
    })
    .filter(Boolean)
    .join("; ");
}

type LiveExercise = { key: string; sets: ReadonlyArray<{ id: string }> };

/**
 * Série da vez: primeiro o que falta no exercício em que a pessoa está, depois os seguintes e, por
 * último, o que ficou para trás (aparelho ocupado, por exemplo). null = tudo feito.
 */
export function nextUp<E extends LiveExercise>(exercises: readonly E[], isDone: (setId: string) => boolean, currentKey: string | null): { exercise: E; set: E["sets"][number]; index: number } | null {
  const start = Math.max(0, exercises.findIndex((e) => e.key === currentKey));
  for (let i = 0; i < exercises.length; i++) {
    const index = (start + i) % exercises.length;
    const exercise = exercises[index]!;
    const set = exercise.sets.find((s) => !isDone(s.id));
    if (set) return { exercise, set, index };
  }
  return null;
}

/**
 * Séries que acompanham a carga trocada em uma delas: as seguintes, ainda por fazer, enquanto
 * tiverem a mesma carga. Numa pirâmide (cargas diferentes série a série), nada muda sozinho.
 */
export function loadFollowers(setIds: readonly string[], editedId: string, loadOf: (setId: string) => string, isDone: (setId: string) => boolean): string[] {
  const before = loadOf(editedId).trim();
  const out: string[] = [];
  for (const id of setIds.slice(setIds.indexOf(editedId) + 1)) {
    if (isDone(id)) continue;
    if (loadOf(id).trim() !== before) break;
    out.push(id);
  }
  return out;
}

/** Quanto o botão − ou + muda: 1 kg até 20 kg (halteres e polias leves); daí em diante, 2,5 kg. */
export function loadStep(kg: number | null, direction: 1 | -1): number {
  const from = kg ?? 0;
  return (direction === 1 ? from < 20 : from <= 20) ? 1 : 2.5;
}

export function stepLoad(kg: number | null, direction: 1 | -1): number {
  return Math.min(MAX_LOAD_KG, Math.max(0, round2((kg ?? 0) + direction * loadStep(kg, direction))));
}

/**
 * Carga da última vez, oferecida como atalho quando é diferente da que está na tela. Menor de 18
 * anos: só quando é menor que a da tela (o app nunca oferece aumento de carga a adolescentes).
 */
export function repeatOffer(lastKg: number | null | undefined, onScreenKg: number | null, minor: boolean): number | null {
  if (!lastKg || lastKg <= 0 || lastKg === onScreenKg) return null;
  return minor && lastKg > (onScreenKg ?? 0) ? null : lastKg;
}

/** Repetições: de 1 em 1. */
export function stepReps(reps: number | null, direction: 1 | -1): number {
  return Math.min(500, Math.max(0, (reps ?? 0) + direction));
}

/** Tempo: 5 s nas séries curtas; 1 min quando a ficha fala em minutos. */
export function stepSeconds(seconds: number | null, unit: "s" | "min", direction: 1 | -1): number {
  const step = unit === "min" ? 60 : 5;
  return Math.min(36_000, Math.max(step, (seconds ?? 0) + direction * step));
}

export type Comparison = { kind: "mais" | "menos" | "igual"; text: string };

const total = (sets: readonly DoneSet[], field: keyof DoneSet) => sets.reduce((sum, s) => sum + (s[field] ?? 0), 0);
const top = (sets: readonly DoneSet[], field: keyof DoneSet) => Math.max(0, ...sets.map((s) => s[field] ?? 0));

/**
 * Este treino comparado à última vez do mesmo exercício. Mostra uma diferença só, a primeira que
 * houver: carga (ou tempo da melhor série), número de séries e total de repetições (ou de tempo).
 * null quando não há com o que comparar.
 */
export function compareWithLast(now: readonly DoneSet[], last: readonly DoneSet[], timed: boolean): Comparison | null {
  if (now.length === 0 || last.length === 0) return null;
  const diff = (n: number, text: (abs: number) => string): Comparison | null => (n === 0 ? null : { kind: n > 0 ? "mais" : "menos", text: `${n > 0 ? "+" : "−"}${text(Math.abs(n))}` });
  const best = timed
    ? diff(top(now, "durationSec") - top(last, "durationSec"), (s) => formatSeconds(s))
    : diff(round2(top(now, "loadKg") - top(last, "loadKg")), (kg) => kgText(kg));
  return (
    best ??
    diff(now.length - last.length, (n) => `${n} ${n === 1 ? "série" : "séries"}`) ??
    (timed
      ? diff(total(now, "durationSec") - total(last, "durationSec"), (s) => `${formatSeconds(s)} no total`)
      : diff(total(now, "reps") - total(last, "reps"), (n) => `${n} ${n === 1 ? "repetição" : "repetições"}`)) ?? { kind: "igual", text: "igual" }
  );
}
