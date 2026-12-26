import "server-only";
import { getExerciseDays, getExerciseHistory } from "@/lib/data/evolution";
import { getDoneSessions, getExerciseOptions, getLoggedExercises, getRecentExerciseSessions } from "@/lib/data/training";
import { getFirstTrainingDay, getMuscleWork, getTrainingTotals, type TrainingTotals } from "@/lib/data/training-history";
import { changesWithin, plateausOf, trendsOf, type Change, type ExerciseDay, type Plateau } from "@/lib/training/evolution";
import { MUSCLE_GROUP_LABEL, type MuscleGroup } from "@/lib/training/exercise-library";
import { bestExerciseMatch, exerciseScore } from "@/lib/training/exercise-search";
import { setsText } from "@/lib/training/live";
import { parseStoredRecords, RECORD_LABEL } from "@/lib/training/records";
import type { PastSpan } from "./past-span";

/** O que está registrado sobre os treinos feitos: usado nas respostas do app e nas ferramentas da IA. */
export type FoundExercise = { id: string; name: string; muscleGroup: string; others: string[] };

/** O exercício de que a pessoa fala, entre os que ela já fez (no empate, o mais treinado); senão, o nome dele na biblioteca. */
export async function findDone(userId: string, said: string): Promise<{ done: FoundExercise | null; known: string | null }> {
  const [pool, logged] = await Promise.all([getExerciseOptions(userId), getLoggedExercises(userId)]);
  const sessions = new Map(logged.map((e) => [e.id, e.sessions]));
  const mine = pool.filter((e) => sessions.has(e.id)).sort((a, b) => sessions.get(b.id)! - sessions.get(a.id)!);
  const match = bestExerciseMatch(mine, said);
  if (!match) return { done: null, known: bestExerciseMatch(pool, said)?.name ?? null };
  const score = exerciseScore(match, said);
  const alike = score < 100 ? mine.filter((e) => e.id !== match.id && exerciseScore(e, said) >= Math.max(50, score - 12)) : [];
  return { done: { id: match.id, name: match.name, muscleGroup: match.muscleGroup, others: alike.slice(0, 2).map((e) => e.name) }, known: match.name };
}

export type ExerciseStory = { found: FoundExercise; all: ExerciseDay[]; within: ExerciseDay[]; change: Change | null; plateau: Plateau | null };

export const insideSpan = (date: string, span: Pick<PastSpan, "start" | "end">) => (!span.start || date >= span.start) && date <= span.end;

/** A história de um exercício no período (ou inteira); só `known` quando a pessoa nunca o fez. */
export async function exerciseStory(userId: string, today: string, said: string, span: PastSpan | null): Promise<ExerciseStory | { known: string | null }> {
  const { done, known } = await findDone(userId, said);
  if (!done) return { known };
  const all = (await getExerciseHistory(userId, done.id)).filter((r) => r.sets > 0);
  const within = span ? all.filter((r) => insideSpan(r.date, span)) : all;
  const trends = trendsOf(within);
  return { found: done, all, within, change: changesWithin(trends)[0] ?? null, plateau: plateausOf(trends, today)[0] ?? null };
}

const MEASURE: Record<Change["kind"], string> = { forca: "força estimada (kg)", repeticoes: "repetições numa série", tempo: "segundos numa série" };
const changeOut = (c: Change) => ({ exercicio: c.name, medida: MEASURE[c.kind], de: c.from, para: c.to, variacaoPct: c.percent });
const totalsOut = (t: TrainingTotals) => ({ treinos: t.sessions, series: t.sets, repeticoes: t.reps, volumeKg: t.volumeKg, minutos: Math.round(t.seconds / 60) });

/** Resumo dos treinos de um período, para a IA responder com números de verdade. */
export async function trainingFacts(userId: string, today: string, span: { start: string; end: string }, before: { start: string; end: string }) {
  const first = await getFirstTrainingDay(userId);
  if (first === null) return { primeiroTreino: null, observacao: "Ainda não há treinos concluídos." };
  const compare = first <= before.start ? before : null;
  const [totals, work, rows, sessions] = await Promise.all([
    getTrainingTotals(userId, compare ? [span, compare] : [span]),
    getMuscleWork(userId, span, null),
    getExerciseDays(userId, span.start, span.end),
    getDoneSessions(userId),
  ]);
  const trends = trendsOf(rows);
  const changes = changesWithin(trends).sort((a, b) => b.percent - a.percent);
  const inside = sessions.filter((s) => insideSpan(s.date, span));
  return {
    periodo: { inicio: span.start, fim: span.end },
    primeiroTreino: first,
    total: totalsOut(totals[0]!),
    periodoAnterior: compare ? { inicio: compare.start, fim: compare.end, ...totalsOut(totals[1]!) } : null,
    seriesPorGrupo: Object.fromEntries(work.filter((w) => w.sets > 0).map((w) => [MUSCLE_GROUP_LABEL[w.group as MuscleGroup] ?? w.group, w.sets])),
    ultimaVezPorGrupo: Object.fromEntries(work.map((w) => [MUSCLE_GROUP_LABEL[w.group as MuscleGroup] ?? w.group, w.last])),
    marcasQueSubiram: changes.filter((c) => c.percent > 0).slice(0, 5).map(changeOut),
    marcasQueCairam: changes.filter((c) => c.percent < 0).reverse().slice(0, 5).map(changeOut),
    parados: plateausOf(trends, today).slice(0, 5).map((p) => ({ exercicio: p.name, melhorMarcaEm: p.since, treinosDepois: p.sessions })),
    recordes: [...inside].reverse().flatMap((s) => parseStoredRecords(s.records).map((r) => ({ exercicio: r.name, tipo: RECORD_LABEL[r.kind], valor: r.value, antes: r.previous, data: s.date }))).slice(0, 8),
    datas: inside.slice(-20).map((s) => s.date),
  };
}

/** A evolução de um exercício, treino a treino (os mais recentes), para a IA. */
export async function exerciseFacts(userId: string, today: string, said: string) {
  const story = await exerciseStory(userId, today, said, null);
  if (!("found" in story)) return { encontrado: false, exercicioNaBiblioteca: story.known, observacao: "A pessoa ainda não registrou séries desse exercício." };
  const { found, all, change, plateau } = story;
  const recent = (await getRecentExerciseSessions(userId, [found.id], 6)).get(found.id) ?? [];
  return {
    encontrado: true,
    nome: found.name,
    grupo: MUSCLE_GROUP_LABEL[found.muscleGroup as MuscleGroup] ?? found.muscleGroup,
    treinos: all.length,
    primeiroRegistro: all[0]?.date ?? null,
    maiorCargaKg: Math.max(0, ...all.map((r) => r.bestLoad ?? 0)) || null,
    mudanca: change ? changeOut(change) : null,
    parado: plateau ? { melhorMarcaEm: plateau.since, treinosDepois: plateau.sessions } : null,
    ultimosTreinos: recent.map((s) => ({ data: s.date, series: setsText(s.sets, s.sets.some((x) => Boolean(x.durationSec) && !x.reps)) })),
    outrosParecidos: found.others,
  };
}
