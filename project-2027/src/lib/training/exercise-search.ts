import { normalizeText } from "@/lib/nutrition/ingredients";
import { CATEGORY_LABEL, MUSCLE_GROUP_LABEL, type ExerciseCategory, type MuscleGroup } from "./exercise-library";

/**
 * Busca de exercícios por nome em português (com ou sem acentos), usada pelo assistente para
 * explicar um exercício ou montar uma ficha só com exercícios que existem na biblioteca.
 */

export type SearchableExercise = { name: string; muscleGroup: string; category: string; equipment: string };

const STOP = new Set(["de", "da", "do", "das", "dos", "com", "e", "o", "a", "na", "no", "em", "para", "pra", "um", "uma"]);

const words = (text: string) => normalizeText(text).split(" ").filter((w) => w && !STOP.has(w));

/** Plural simples → singular, para "agachamentos" achar "agachamento". */
const stem = (w: string) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);

/** A versão mais comum de cada movimento: "agachamento" sozinho não é o búlgaro. */
const USUAL = new Set(
  ["Agachamento com barra", "Supino reto com barra", "Remada curvada com halteres", "Tríceps na polia", "Afundo alternado com halteres", "Prancha frontal", "Flexão de braços", "Elevação lateral", "Bicicleta ergométrica", "Corrida leve"].map((n) => normalizeText(n)),
);

export function exerciseScore(e: SearchableExercise, query: string): number {
  const q = normalizeText(query);
  if (!q) return 0;
  const name = normalizeText(e.name);
  if (name === q) return 100;
  const qWords = words(query).map(stem);
  if (qWords.length === 0) return 0;
  const nameWords = words(e.name).map(stem);
  const extra = [
    ...words(MUSCLE_GROUP_LABEL[e.muscleGroup as MuscleGroup] ?? e.muscleGroup),
    ...words(CATEGORY_LABEL[e.category as ExerciseCategory] ?? e.category),
    ...words(e.equipment),
  ].map(stem);
  let inName = 0;
  let inExtra = 0;
  for (const w of qWords) {
    if (nameWords.some((n) => n === w || (w.length >= 4 && n.startsWith(w)))) inName++;
    else if (extra.some((n) => n === w || (w.length >= 4 && n.startsWith(w)))) inExtra++;
  }
  if (inName + inExtra === 0) return 0;
  const coverage = (inName + inExtra) / qWords.length;
  let score = 50 * coverage + 10 * inName;
  if (name.startsWith(q)) score += USUAL.has(name) ? 25 : 20;
  // Nomes mais curtos ganham por pouco em empate ("Prancha" antes de "Prancha lateral").
  score -= Math.min(5, nameWords.length - inName);
  return Math.max(1, Math.round(score));
}

/** Exercícios mais parecidos com a busca, do mais ao menos relevante. */
export function searchExercises<T extends SearchableExercise>(pool: readonly T[], query: string, limit = 8): T[] {
  return pool
    .map((e) => ({ e, score: exerciseScore(e, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name, "pt-BR"))
    .slice(0, limit)
    .map((r) => r.e);
}

/**
 * O exercício que a busca descreve, quando a correspondência é forte o bastante. Entre nomes
 * parecidos, `mine` (o que está nas fichas da pessoa, por exemplo) desempata.
 */
export function bestExerciseMatch<T extends SearchableExercise>(pool: readonly T[], query: string, mine?: (e: T) => boolean): T | null {
  const [first] = pool
    .map((e) => ({ e, score: exerciseScore(e, query) }))
    .filter((r) => r.score >= 50)
    .map((r) => ({ ...r, score: r.score + (r.score < 100 && mine?.(r.e) ? 8 : 0) }))
    .sort((a, b) => b.score - a.score);
  return first?.e ?? null;
}
