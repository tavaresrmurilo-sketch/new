/**
 * Sugestões conservadoras de progressão, calculadas só a partir dos registros da pessoa.
 *
 * Regras (explícitas e testadas):
 * - Sem registro anterior, sem meta legível ou exercício aeróbico longo: nenhuma sugestão.
 * - Última sessão com esforço 9–10: manter a carga.
 * - Repetições abaixo da faixa: manter a carga; abaixo da faixa em duas sessões seguidas com a
 *   mesma carga: reduzir cerca de 10%.
 * - Faixa completa em todas as séries:
 *   - adultos: subir cerca de 2,5% (mínimo 0,5 kg, máximo 2,5 kg) e voltar ao início da faixa;
 *   - 65 anos ou mais: só depois de completar a faixa em duas sessões seguidas, e no máximo 1 kg;
 *   - menores de 18 (ou idade não informada): não sugerimos aumento de carga — a orientação é
 *     confirmar a técnica com o professor.
 * - Dentro da faixa: manter a carga e buscar uma repetição a mais por série.
 * - Exercícios por tempo (até 3 min): +5 s (ou +10 s a partir de 60 s) depois de sustentar a meta
 *   em todas as séries.
 * O app nunca sugere carga máxima nem testes de 1RM.
 */
import type { AgeGroup } from "@/lib/profile-options";
import { formatKg } from "@/lib/training/progress";

export type Target = { kind: "reps"; min: number; max: number } | { kind: "tempo"; seconds: number };

/** Meta da ficha: "10" → 10–10; "8-10" ou "8 a 10" → 8–10; "30s" → 30 s; "1 min" → 60 s. */
export function parseTarget(raw: string | null | undefined, measure: string): Target | null {
  const text = (raw ?? "").toLowerCase().trim();
  if (!text) return null;
  if (measure === "tempo") {
    const min = text.match(/(\d+(?:[.,]\d+)?)\s*min/);
    if (min) return { kind: "tempo", seconds: Math.round(Number(min[1].replace(",", ".")) * 60) };
    const sec = text.match(/(\d{1,4})/);
    return sec && Number(sec[1]) > 0 ? { kind: "tempo", seconds: Number(sec[1]) } : null;
  }
  const range = text.match(/(\d{1,3})\s*(?:-|–|—|a|até)\s*(\d{1,3})/);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (a > 0 && b > 0) return { kind: "reps", min: Math.min(a, b), max: Math.max(a, b) };
  }
  const single = text.match(/(\d{1,3})/);
  return single && Number(single[1]) > 0 ? { kind: "reps", min: Number(single[1]), max: Number(single[1]) } : null;
}

export type HistorySet = { reps: number | null; loadKg: number | null; durationSec: number | null };
/** Uma sessão anterior do exercício (só séries concluídas), da mais recente para a mais antiga. */
export type HistorySession = { date: string; effort: number | null; sets: HistorySet[] };

export type ProgressionInput = {
  measure: string;
  /** Meta atual (da ficha ou do treino), ex.: "8-10". */
  target: string | null;
  history: HistorySession[];
  ageGroup: AgeGroup | null;
};

export type SuggestionKind = "subir_carga" | "subir_reps" | "subir_tempo" | "manter" | "reduzir";

export type Suggestion = {
  kind: SuggestionKind;
  /** Carga sugerida para as próximas séries (quando o exercício usa carga). */
  loadKg: number | null;
  reps: number | null;
  seconds: number | null;
  /** Frase curta para a tela de treino. */
  title: string;
  /** Por que a sugestão foi feita. */
  detail: string;
};

/** Aerobicos longos (caminhada de 20 min, intervalados) ficam de fora: progressão é outra conversa. */
const MAX_TIMED_SECONDS = 180;

const floorToHalf = (x: number) => Math.floor(x * 2 + 1e-9) / 2;
const roundToHalf = (x: number) => Math.round(x * 2) / 2;

/** Aumento conservador: ~2,5% arredondado para baixo em 0,5 kg, entre 0,5 e `cap` kg. */
export function loadIncrement(loadKg: number, cap = 2.5): number {
  return Math.min(cap, Math.max(0.5, floorToHalf(loadKg * 0.025)));
}

const kg = (v: number) => formatKg(v);
const repsText = (n: number) => `${n} ${n === 1 ? "repetição" : "repetições"}`;

export function suggestProgression(input: ProgressionInput): Suggestion | null {
  const last = input.history[0];
  if (!last) return null;
  const target = parseTarget(input.target, input.measure);
  if (!target) return null;
  const tired = last.effort !== null && last.effort >= 9;

  if (target.kind === "tempo") {
    if (target.seconds > MAX_TIMED_SECONDS) return null;
    const durations = last.sets.map((s) => s.durationSec ?? 0).filter((d) => d > 0);
    if (durations.length === 0) return null;
    if (tired) return keep(null, null, target.seconds, "A última sessão foi muito intensa (esforço 9–10): mantenha o tempo e foque na postura.");
    if (durations.every((d) => d >= target.seconds)) {
      const next = target.seconds + (target.seconds >= 60 ? 10 : 5);
      return {
        kind: "subir_tempo",
        loadKg: null,
        reps: null,
        seconds: next,
        title: `Tente ${next} s`,
        detail: `Você sustentou ${target.seconds} s em todas as séries da última vez. Aumente aos poucos, sem perder a postura.`,
      };
    }
    return keep(null, null, target.seconds, `Sustente ${target.seconds} s em todas as séries antes de aumentar o tempo.`);
  }

  const withReps = last.sets.filter((s) => (s.reps ?? 0) > 0);
  if (withReps.length === 0) return null;
  const topLoad = Math.max(0, ...withReps.map((s) => s.loadKg ?? 0));
  const { min, max } = target;

  // Sem carga (peso corporal): progride em repetições ou na variação do exercício.
  if (topLoad <= 0) {
    const reps = withReps.map((s) => s.reps ?? 0);
    if (tired) return keep(null, max, null, "A última sessão foi muito intensa (esforço 9–10): repita o mesmo volume com boa técnica.");
    if (reps.some((r) => r < min)) return keep(null, min, null, `Complete ${repsText(min)} em todas as séries; se precisar, use uma variação mais fácil.`);
    if (reps.every((r) => r >= max)) {
      return {
        kind: "subir_reps",
        loadKg: null,
        reps: max + 1,
        seconds: null,
        title: `Tente ${repsText(max + 1)}`,
        detail: "Você completou a faixa em todas as séries. Some uma repetição por série ou passe para uma variação um pouco mais difícil.",
      };
    }
    const next = Math.min(max, Math.min(...reps) + 1);
    return {
      kind: "subir_reps",
      loadKg: null,
      reps: next,
      seconds: null,
      title: `Busque ${repsText(next)}`,
      detail: `Some uma repetição por série até chegar a ${max}.`,
    };
  }

  const atTop = withReps.filter((s) => (s.loadKg ?? 0) === topLoad);
  const reps = atTop.map((s) => s.reps ?? 0);
  if (tired) return keep(topLoad, null, null, `A última sessão foi muito intensa (esforço 9–10): repita ${kg(topLoad)} e foque na técnica.`);

  if (reps.some((r) => r < min)) {
    const prev = input.history[1];
    const prevAtSameLoad = prev?.sets.filter((s) => (s.reps ?? 0) > 0 && (s.loadKg ?? 0) === topLoad) ?? [];
    const shortAgain = prevAtSameLoad.length > 0 && prevAtSameLoad.some((s) => (s.reps ?? 0) < min);
    if (shortAgain) {
      const lower = roundToHalf(topLoad * 0.9);
      if (lower > 0 && lower < topLoad) {
        return {
          kind: "reduzir",
          loadKg: lower,
          reps: min,
          seconds: null,
          title: `Reduza para ${kg(lower)}`,
          detail: `Nas duas últimas sessões, as repetições ficaram abaixo de ${min} com ${kg(topLoad)}. Uma carga um pouco menor ajuda a completar a faixa com técnica.`,
        };
      }
    }
    return keep(topLoad, min, null, `Mantenha ${kg(topLoad)} até completar ${repsText(min)} em todas as séries.`);
  }

  if (reps.every((r) => r >= max)) {
    if (input.ageGroup === null || input.ageGroup === "adolescente") {
      return keep(
        topLoad,
        max,
        null,
        `Você completou a faixa com ${kg(topLoad)}. Para menores de 18 anos, o app não sugere aumento de carga: confirme a técnica com seu professor antes de aumentar.`,
      );
    }
    if (input.ageGroup === "idoso") {
      const prev = input.history[1];
      const prevAtSameLoad = prev?.sets.filter((s) => (s.reps ?? 0) > 0 && (s.loadKg ?? 0) === topLoad) ?? [];
      const twice = prevAtSameLoad.length > 0 && prevAtSameLoad.every((s) => (s.reps ?? 0) >= max);
      if (!twice) return keep(topLoad, max, null, `Você completou a faixa com ${kg(topLoad)}. Repita mais uma sessão; se ficar confortável de novo, aumente bem pouco.`);
      return raise(topLoad, loadIncrement(topLoad, 1), min, "Você completou a faixa em duas sessões seguidas.");
    }
    return raise(topLoad, loadIncrement(topLoad), min, "Você completou a faixa em todas as séries.");
  }

  const next = Math.min(max, Math.min(...reps) + 1);
  return {
    kind: "subir_reps",
    loadKg: topLoad,
    reps: next,
    seconds: null,
    title: `${kg(topLoad)} × ${next}`,
    detail: `Mantenha ${kg(topLoad)} e busque uma repetição a mais por série, até ${max}. Depois, a carga sobe um pouco.`,
  };
}

function keep(loadKg: number | null, reps: number | null, seconds: number | null, detail: string): Suggestion {
  return {
    kind: "manter",
    loadKg,
    reps,
    seconds,
    title: loadKg ? `Mantenha ${kg(loadKg)}` : seconds ? `Mantenha ${seconds} s` : "Mantenha o volume",
    detail,
  };
}

function raise(current: number, increment: number, reps: number, why: string): Suggestion {
  const next = roundToHalf(current + increment);
  return {
    kind: "subir_carga",
    loadKg: next,
    reps,
    seconds: null,
    title: `Suba para ${kg(next)}`,
    detail: `${why} Aumente ${kg(increment)} (cerca de 2,5%) e volte para ${repsText(reps)}. Se a técnica piorar, volte para ${kg(current)}.`,
  };
}
