import type { LooseLine } from "./sheet-parser";
import { repeatsIn, sameSheet, type Doubt, type ReviewedExercise, type ReviewedSheet, type Strip } from "./sheet-review";
import { cleanLoad, MAX_SETS, parseSchemeInput, type SetSchemeEntry } from "./set-scheme";

/**
 * Rascunho de uma importação: o que foi lido, em campos que a pessoa confere e corrige antes de salvar.
 * Nada aqui vai para o servidor até ela tocar em “Salvar”.
 */
export type DraftExercise = {
  key: string;
  name: string;
  sets: string;
  /** "10" ou "12/10/8" (uma por série). */
  reps: string;
  /** "20" ou "20/22,5/25". */
  loads: string;
  /** Vazio: a ficha não diz, e vale o descanso padrão. */
  rest: string;
  notes: string;
  doubts: Doubt[];
  /** A pessoa olhou as dúvidas e disse que está certo (ou corrigiu). */
  checked: boolean;
  /** Repetido de propósito na mesma ficha. */
  twice: boolean;
  /** Linha do texto original, para encaixar no lugar certo o que for adicionado depois. */
  line: number | null;
  strip: Strip | null;
};
export type DraftSheet = { key: string; name: string; focus: string; weekdays: number[]; time: string; exercises: DraftExercise[]; /** Igual a outra ficha, mas é para importar assim mesmo. */ keep: boolean };

export const DEFAULT_REST = 60;
export const MAX_SHEETS = 8;
export const MAX_EXERCISES = 40;

let counter = 0;
/** Chave única também entre rascunhos guardados em momentos diferentes. */
const newKey = () => `${Date.now().toString(36)}-${++counter}`;
const kg = (n: number) => String(n).replace(".", ",");
const compact = (list: string[]) => (list.every((v) => v === list[0]) ? (list[0] ?? "") : list.join("/"));

function fieldsOf(scheme: SetSchemeEntry[]): Pick<DraftExercise, "sets" | "reps" | "loads"> {
  return { sets: String(scheme.length), reps: compact(scheme.map((s) => s.reps)), loads: compact(scheme.map((s) => (s.loadKg === null ? "" : kg(s.loadKg)))) };
}

const draftOf = (e: ReviewedExercise): DraftExercise => ({
  key: newKey(),
  name: e.name,
  ...fieldsOf(e.scheme),
  rest: e.restSeconds === null ? "" : String(e.restSeconds),
  notes: e.notes,
  doubts: e.doubts,
  checked: false,
  twice: false,
  line: e.lines[0] ?? null,
  strip: e.strip,
});

export const toDraft = (sheets: ReviewedSheet[]): DraftSheet[] =>
  sheets.map((s) => ({ key: newKey(), name: s.name, focus: s.focus, weekdays: s.weekdays, time: "", exercises: s.exercises.map(draftOf), keep: false }));

export const emptyExercise = (): DraftExercise => ({ key: newKey(), name: "", sets: "3", reps: "10", loads: "", rest: "", notes: "", doubts: [], checked: false, twice: false, line: null, strip: null });

/** Ficha nova com a próxima letra livre. */
export function emptySheet(others: DraftSheet[]): DraftSheet {
  const taken = new Set(others.map((s) => s.name.trim().toLowerCase()));
  const letter = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((l) => !taken.has(`treino ${l.toLowerCase()}`)) ?? "A";
  return { key: newKey(), name: `Treino ${letter}`, focus: "", weekdays: [], time: "", exercises: [emptyExercise()], keep: false };
}

/** As séries do rascunho, uma a uma: o que faltar repete a última informada. */
export function schemeOfDraft(e: Pick<DraftExercise, "sets" | "reps" | "loads">): SetSchemeEntry[] {
  const count = Math.min(MAX_SETS, Math.max(1, Number(e.sets) || 1));
  const reps = e.reps.split("/").map((r) => r.trim()).filter(Boolean);
  const loads = e.loads.split("/").map((l) => l.trim());
  return Array.from({ length: count }, (_, i) => ({ reps: reps[i] ?? reps[reps.length - 1] ?? "", loadKg: cleanLoad(loads[i] ?? loads[loads.length - 1] ?? "") }));
}

/** O que o servidor recebe: exatamente o que está na revisão. */
export const toPayload = (draft: DraftSheet[]) => ({
  sheets: draft.map((s) => ({
    name: s.name,
    focus: s.focus,
    weekdays: s.weekdays,
    reminderTime: s.time,
    exercises: s.exercises.map((e) => ({ name: e.name, scheme: schemeOfDraft(e), restSeconds: e.rest === "" ? null : Math.min(600, Math.max(0, Number(e.rest) || 0)), notes: e.notes })),
  })),
});

/* ------------------------------ Conferência ------------------------------ */

export type Check =
  | { kind: "ok" }
  | { kind: "conferido" }
  | { kind: "duvida"; doubts: Doubt[] }
  /** Repete o exercício de número `of` da mesma ficha. */
  | { kind: "repetido"; of: number; doubts: Doubt[] };

/** Situação de cada exercício da ficha: leitura segura, dúvida a conferir ou repetido. */
export function checksOf(sheet: DraftSheet): Check[] {
  const repeats = repeatsIn(sheet.exercises.map((e) => e.name));
  return sheet.exercises.map((e, i): Check => {
    const doubts = e.checked ? [] : e.doubts;
    const of = repeats[i];
    if (of !== null && of !== undefined && !e.twice) return { kind: "repetido", of, doubts };
    if (doubts.length > 0) return { kind: "duvida", doubts };
    return { kind: e.doubts.length > 0 ? "conferido" : "ok" };
  });
}

export const isPending = (check: Check) => check.kind === "duvida" || check.kind === "repetido";

export type SavedSheet = { id: string; name: string; exercises: string[] };
export type Twin = { where: "importacao" | "salva"; name: string; id: string };

/** Ficha igual a esta: outra desta importação (vale a primeira) ou uma já salva na conta. */
export function twinOf(draft: DraftSheet[], index: number, saved: SavedSheet[]): Twin | null {
  const sheet = draft[index]!;
  if (sheet.keep) return null;
  const names = sheet.exercises.map((e) => e.name);
  const earlier = draft.slice(0, index).find((s) => sameSheet(s.exercises.map((e) => e.name), names));
  if (earlier) return { where: "importacao", name: earlier.name, id: earlier.key };
  const known = saved.find((s) => sameSheet(s.exercises, names));
  return known ? { where: "salva", name: known.name, id: known.id } : null;
}

export type Problem = { text: string; sheet: string | null; exercise: string | null };

/** O que impede salvar, dito de um jeito que a pessoa consegue resolver. */
export function problemOf(draft: DraftSheet[]): Problem | null {
  if (draft.length === 0) return { text: "Nenhuma ficha para salvar.", sheet: null, exercise: null };
  if (draft.length > MAX_SHEETS) return { text: `Dá para salvar até ${MAX_SHEETS} fichas de uma vez. Remova ${draft.length - MAX_SHEETS} e importe o restante depois.`, sheet: draft[MAX_SHEETS]!.key, exercise: null };
  for (const [i, s] of draft.entries()) {
    if (!s.name.trim()) return { text: `Dê um nome à ${i + 1}ª ficha.`, sheet: s.key, exercise: null };
    if (s.exercises.length === 0) return { text: `A ficha “${s.name}” está sem exercícios.`, sheet: s.key, exercise: null };
    if (s.exercises.length > MAX_EXERCISES) return { text: `A ficha “${s.name}” tem ${s.exercises.length} exercícios, e o máximo é ${MAX_EXERCISES}. Divida em duas fichas.`, sheet: s.key, exercise: null };
    for (const [n, e] of s.exercises.entries()) {
      if (e.name.trim().length < 2) return { text: `Falta o nome do exercício ${n + 1} da ficha “${s.name}”.`, sheet: s.key, exercise: e.key };
      if (!parseSchemeInput(schemeOfDraft(e))) return { text: `Confira as repetições de “${e.name}” (ex.: 10, 8-12 ou 30s).`, sheet: s.key, exercise: e.key };
    }
  }
  return null;
}

/* ------------------------------ Alterações ------------------------------ */

const inSheet = (draft: DraftSheet[], key: string, change: (exercises: DraftExercise[]) => DraftExercise[]) => draft.map((s) => (s.exercises.some((e) => e.key === key) ? { ...s, exercises: change(s.exercises) } : s));

export const changeExercise = (draft: DraftSheet[], key: string, patch: Partial<DraftExercise>) => inSheet(draft, key, (list) => list.map((e) => (e.key === key ? { ...e, ...patch } : e)));

export const removeExercise = (draft: DraftSheet[], key: string) => inSheet(draft, key, (list) => list.filter((e) => e.key !== key));

/** Junta as séries do repetido às do primeiro ("Supino 2x15" e depois "Supino 4x10" viram 6 séries). */
export function joinRepeated(draft: DraftSheet[], key: string): DraftSheet[] {
  return inSheet(draft, key, (list) => {
    const at = list.findIndex((e) => e.key === key);
    const first = repeatsIn(list.map((e) => e.name))[at];
    if (first === null || first === undefined) return list;
    const [a, b] = [list[first]!, list[at]!];
    const scheme = [...schemeOfDraft(a), ...schemeOfDraft(b)];
    // Mais séries do que cabem num exercício: ficam separados.
    if (scheme.length > MAX_SETS) return list;
    const notes = [...new Set([a.notes.trim(), b.notes.trim()].filter(Boolean))].join(" · ").slice(0, 500);
    const joined: DraftExercise = { ...a, ...fieldsOf(scheme), rest: a.rest || b.rest, notes, doubts: [...a.doubts, ...b.doubts], checked: (a.checked || a.doubts.length === 0) && (b.checked || b.doubts.length === 0) };
    return list.flatMap((e, i) => (i === first ? [joined] : i === at ? [] : [e]));
  });
}

export const canJoin = (a: DraftExercise, b: DraftExercise) => schemeOfDraft(a).length + schemeOfDraft(b).length <= MAX_SETS;

/** Passa o exercício para o fim de outra ficha. */
export function moveExercise(draft: DraftSheet[], key: string, to: string): DraftSheet[] {
  const moved = draft.flatMap((s) => s.exercises).find((e) => e.key === key);
  if (!moved || !draft.some((s) => s.key === to)) return draft;
  return removeExercise(draft, key).map((s) => (s.key === to ? { ...s, exercises: [...s.exercises, moved] } : s));
}

/** Transforma uma linha não reconhecida em exercício, no lugar em que ela estava na ficha. */
export function addLoose(draft: DraftSheet[], loose: LooseLine): { draft: DraftSheet[]; key: string } {
  const name = loose.text.replace(/\s*\|\s*/g, " ").replace(/^[\s\d.)ºª°•*-]+(?=\p{L})/u, "").replace(/[\s:;,.-]+$/, "").slice(0, 80).trim();
  const added: DraftExercise = { ...emptyExercise(), name, line: loose.line, doubts: [{ field: "series", text: "Veio de uma linha não reconhecida: confira séries, repetições e carga." }] };
  // Logo depois do exercício que vinha antes dela na ficha.
  let after: { sheet: number; at: number; line: number } | null = null;
  for (const [s, sheet] of draft.entries()) for (const [i, e] of sheet.exercises.entries()) if (e.line !== null && e.line <= loose.line && (!after || e.line >= after.line)) after = { sheet: s, at: i, line: e.line };
  if (draft.length === 0) return { draft: [{ ...emptySheet([]), exercises: [added] }], key: added.key };
  const where = after ?? { sheet: 0, at: -1, line: -1 };
  return { draft: draft.map((s, i) => (i === where.sheet ? { ...s, exercises: s.exercises.toSpliced(where.at + 1, 0, added) } : s)), key: added.key };
}

/** Mais uma página lida depois: quando ela não tem título, os exercícios continuam a última ficha. */
export function appendPages(draft: DraftSheet[], more: DraftSheet[], { titled, lines, pages }: { titled: boolean; lines: number; pages: number }): DraftSheet[] {
  const shifted = more.map((s) => ({ ...s, exercises: s.exercises.map((e) => ({ ...e, line: e.line === null ? null : e.line + lines, strip: e.strip && { ...e.strip, page: e.strip.page + pages } })) }));
  const last = draft[draft.length - 1];
  if (titled || !last || !shifted[0]) return [...draft, ...shifted];
  return [...draft.slice(0, -1), { ...last, exercises: [...last.exercises, ...shifted[0].exercises] }, ...shifted.slice(1)];
}
