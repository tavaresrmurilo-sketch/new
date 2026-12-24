import { guessMuscleGroup, normalizeExerciseName } from "./exercise-match";
import { strip } from "./sheet-columns";
import type { TextLine, Word } from "./sheet-layout";
import type { ParsedExercise, ParsedSheet, ParseResult } from "./sheet-parser";
import { secondsOf } from "./sheet-parser";
import { nearWord, type Vocabulary } from "./sheet-words";

/**
 * O que a pessoa precisa conferir numa ficha importada: o que faltou no texto, o que o leitor de
 * imagem não viu com clareza, valores fora do comum e exercícios repetidos.
 */
export type Field = "nome" | "series" | "carga" | "descanso";
/** Lugar na página lida, nas medidas dela. */
export type Spot = { x0: number; x1: number; y0: number; y1: number };
export type Doubt = { field: Field | null; text: string; spot?: Spot };
/** Trecho da foto de onde o exercício saiu (null no texto colado e no PDF com texto). */
export type Strip = Spot & { page: number; /** Altura da letra nesse trecho. */ size: number };
export type ReviewedExercise = ParsedExercise & { doubts: Doubt[]; strip: Strip | null };
export type ReviewedSheet = Omit<ParsedSheet, "exercises"> & { exercises: ReviewedExercise[] };

/** Abaixo destas certezas (0 a 100) o leitor de imagem costuma errar: medido com fichas de resposta conhecida. */
const SURE_NUMBER = 80;
const SURE_NAME = 60;

/** Da linha de base ao retângulo da palavra: as letras sobem mais do que descem. */
const spotOf = (w: Word): Spot => ({ x0: w.x0, x1: w.x1, y0: w.y - 0.95 * w.size, y1: w.y + 0.3 * w.size });

/** Faixa da foto com as linhas do exercício, com uma folga em volta. */
function stripOf(lines: TextLine[]): Strip | null {
  const page = lines[0]?.page;
  if (page === undefined) return null;
  const words = lines.filter((l) => l.page === page).flatMap((l) => l.words);
  if (words.length === 0 || words.every((w) => w.confidence === undefined)) return null;
  const size = Math.max(...words.map((w) => w.size));
  const spots = words.map(spotOf);
  const y0 = Math.min(...spots.map((s) => s.y0)) - 0.35 * size;
  // Um exercício espalhado pela página (várias linhas) mostra só o começo.
  return { page, size, x0: Math.min(...spots.map((s) => s.x0)) - size, x1: Math.max(...spots.map((s) => s.x1)) + size, y0, y1: Math.min(y0 + 6 * size, Math.max(...spots.map((s) => s.y1)) + 0.35 * size) };
}

const number = (text: string) => Number(text.replace(",", ".").replace(/[^\d.]/g, ""));

/** De que campo da ficha é um número lido ("45s" é o descanso; "20kg", a carga; "3x12", as séries). */
function fieldOf(text: string, e: ParsedExercise): Field | null {
  const t = strip(text).replace(/\s+/g, "");
  const loads = e.scheme.map((s) => s.loadKg);
  const reps = e.scheme.map((s) => strip(s.reps).replace(/\s+/g, ""));
  if (/\dx\d/.test(t)) return "series";
  if (/kg$/.test(t)) return "carga";
  if (/(?:s|seg|min|['":]\d*"?)$|min\d/.test(t) && secondsOf(t) === e.restSeconds) return "descanso";
  if (reps.includes(t) || number(t) === e.scheme.length) return "series";
  if (loads.includes(number(t)) || t.split("/").every((p) => loads.includes(number(p)))) return "carga";
  if (e.restSeconds !== null && (number(t) === e.restSeconds || secondsOf(t) === e.restSeconds)) return "descanso";
  return reps.some((r) => t.includes(r)) ? "series" : null;
}

/** O que o leitor de imagem não viu com clareza nas palavras de que o exercício foi feito. */
function unclear(e: ParsedExercise, words: Word[], vocabulary: Vocabulary): Doubt[] {
  const name = strip(e.name).split(/[^\p{L}\d]+/u);
  const notes = strip(e.notes);
  const doubts: Doubt[] = [];
  for (const w of words) {
    if (w.confidence === undefined) continue;
    const tokens = strip(w.text).split(/[^\p{L}\d]+/u).filter(Boolean);
    if (/\d/.test(w.text)) {
      if (w.confidence < SURE_NUMBER) doubts.push({ field: fieldOf(w.text, e), text: `“${w.text}” não ficou nítido.`, spot: spotOf(w) });
      continue;
    }
    // Não virou nome nem observação: era um valor que o leitor não entendeu ("1'" lido como "v").
    if (w.confidence < SURE_NAME && tokens.length > 0 && w.text.length <= 4 && !tokens.some((t) => name.includes(t) || notes.includes(t))) {
      doubts.push({ field: e.restSeconds === null ? "descanso" : null, text: `“${w.text}” não ficou nítido.`, spot: spotOf(w) });
      continue;
    }
    for (const t of tokens) {
      if (t.length < 3 || !name.includes(t) || vocabulary.words.has(t)) continue;
      const near = nearWord(t, vocabulary);
      if (near) doubts.push({ field: "nome", text: `“${t}” pode ser “${near}”.`, spot: spotOf(w) });
      else if (w.confidence < SURE_NAME) doubts.push({ field: "nome", text: `“${t}” não ficou nítido.`, spot: spotOf(w) });
    }
  }
  return doubts;
}

/** Valores que quase nunca aparecem numa ficha: costumam ser erro de leitura ou de digitação. */
export function unusual(e: Pick<ParsedExercise, "name" | "scheme" | "restSeconds">): Doubt[] {
  const doubts: Doubt[] = [];
  const minutes = (s: number) => (s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)} min ${s % 60} s`);
  if (e.restSeconds !== null && e.restSeconds > 300) doubts.push({ field: "descanso", text: `Descanso de ${minutes(e.restSeconds)} é muito longo.` });
  else if (e.restSeconds !== null && e.restSeconds > 0 && e.restSeconds < 10) doubts.push({ field: "descanso", text: `Descanso de ${e.restSeconds} s é muito curto.` });
  const heaviest = Math.max(0, ...e.scheme.map((s) => s.loadKg ?? 0));
  const small = ["bracos", "ombros", "core"].includes(guessMuscleGroup(e.name).muscleGroup);
  if (heaviest > (small ? 120 : 400)) doubts.push({ field: "carga", text: `Carga de ${String(heaviest).replace(".", ",")} kg é fora do comum para este exercício.` });
  else if (heaviest > 50 && /halter/i.test(e.name)) doubts.push({ field: "carga", text: `${String(heaviest).replace(".", ",")} kg em cada halter é fora do comum.` });
  const backwards = e.scheme.find((s) => {
    const m = s.reps.match(/^(\d+)\s*(?:-|a)\s*(\d+)$/);
    return m && Number(m[2]) < Number(m[1]);
  });
  if (backwards) doubts.push({ field: "series", text: `“${backwards.reps}” repetições parece incompleto.` });
  if (e.scheme.length > 8) doubts.push({ field: "series", text: `${e.scheme.length} séries é mais que o comum.` });
  else if (e.scheme.some((s) => /^\d+$/.test(s.reps) && Number(s.reps) > 60)) doubts.push({ field: "series", text: `${e.scheme.find((s) => Number(s.reps) > 60)!.reps} repetições é mais que o comum.` });
  return doubts;
}

/** Exercícios que costumam mesmo vir sem carga. */
const BODYWEIGHT = /prancha|isometr|flex[aã]o|barra fixa|paralelas|\bmerg|abdominal|burpee|polichinelo|corda|corrida|caminhada|esteira|bicicleta|escada|along|mobilidade|salto|escalador|step|ponte|hiperextens/i;

/** Numa foto, um valor pode sumir: a ficha quase toda tem carga (ou descanso) e só este ficou sem. */
function missing(e: ParsedExercise, all: ParsedExercise[]): Doubt[] {
  const most = (has: (x: ParsedExercise) => boolean) => all.length >= 3 && all.filter(has).length >= 0.6 * all.length;
  const loaded = (x: ParsedExercise) => x.scheme.some((s) => s.loadKg !== null);
  const doubts: Doubt[] = [];
  if (!loaded(e) && !BODYWEIGHT.test(e.name) && !e.scheme.every((s) => /s$|min/.test(s.reps)) && most(loaded)) doubts.push({ field: "carga", text: "Nenhuma carga foi lida: confira na ficha." });
  if (e.restSeconds === null && most((x) => x.restSeconds !== null)) doubts.push({ field: "descanso", text: "Nenhum descanso foi lido: confira na ficha." });
  return doubts;
}

/** Junta as dúvidas de cada exercício. `lines` são as linhas de onde o texto saiu, com a certeza de cada palavra. */
export function reviewReading(result: ParseResult, lines: TextLine[] | null, vocabulary: Vocabulary): ReviewedSheet[] {
  return result.sheets.map((sheet) => ({
    ...sheet,
    exercises: sheet.exercises.map((e) => {
      const from = lines ? e.lines.flatMap((n) => lines[n] ?? []) : [];
      const words = from.flatMap((l) => l.words);
      const own: Doubt[] = e.doubt ? [{ field: /séries|repetições/i.test(e.doubt) ? "series" : null, text: e.doubt }] : [];
      const photo = words.some((w) => w.confidence !== undefined);
      const all = [...own, ...unusual(e), ...unclear(e, words, vocabulary), ...(photo ? missing(e, sheet.exercises) : [])];
      return { ...e, doubts: all.filter((d, i) => all.findIndex((x) => x.text === d.text) === i).slice(0, 4), strip: stripOf(from) };
    }),
  }));
}

/* ------------------------------ Repetidos ------------------------------ */

/** Mesmo exercício escrito de outro jeito: sem acentos, "c/ barra" e "com barra", ordem das palavras. */
export const exerciseKey = (name: string) => [...new Set(normalizeExerciseName(name))].sort().join(" ");

/** Posição do primeiro exercício igual a cada um, dentro da mesma ficha (null quando não repete). */
export function repeatsIn(names: string[]): Array<number | null> {
  const first = new Map<string, number>();
  return names.map((name, i) => {
    const key = exerciseKey(name);
    if (key.length < 3) return null;
    const at = first.get(key);
    if (at === undefined) first.set(key, i);
    return at ?? null;
  });
}

/**
 * Duas fichas com praticamente os mesmos exercícios (a mesma página fotografada duas vezes, ou já
 * importada). Em fichas curtas, uma linha perdida numa das leituras não esconde a repetição.
 */
export function sameSheet(a: string[], b: string[]): boolean {
  const A = new Set(a.map(exerciseKey));
  const B = new Set(b.map(exerciseKey));
  const [less, more] = [Math.min(A.size, B.size), Math.max(A.size, B.size)];
  if (less < 2) return false;
  const shared = [...A].filter((k) => B.has(k)).length;
  return shared >= 0.8 * more || (shared === less && less >= 3 && more - less === 1);
}
