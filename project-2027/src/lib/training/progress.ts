/** Cálculos de treino de força: volume, 1RM estimado (só referência) e resumos. */
import { decimalText } from "@/lib/number";

export type SetLike = {
  exerciseId: string;
  reps: number | null;
  loadKg: number | null;
  durationSec?: number | null;
  completed: boolean;
};

/** 1RM estimado pela fórmula de Epley — referência de progresso, nunca um teste de carga máxima. */
export function estimatedOneRepMax(loadKg: number, reps: number): number {
  if (!(loadKg > 0) || !(reps > 0)) return 0;
  if (reps === 1) return loadKg;
  return Math.round(loadKg * (1 + reps / 30) * 10) / 10;
}

export function setVolume(set: Pick<SetLike, "reps" | "loadKg">): number {
  return set.reps && set.loadKg ? set.reps * set.loadKg : 0;
}

export type SessionSummary = {
  completedSets: number;
  totalReps: number;
  volumeKg: number;
  exercises: number;
};

export function summarizeSets(sets: SetLike[]): SessionSummary {
  const done = sets.filter((s) => s.completed);
  return {
    completedSets: done.length,
    totalReps: done.reduce((a, s) => a + (s.reps ?? 0), 0),
    volumeKg: Math.round(done.reduce((a, s) => a + setVolume(s), 0)),
    exercises: new Set(done.map((s) => s.exerciseId)).size,
  };
}

export type BestSet = { loadKg: number; reps: number; e1rm: number };

/** Melhor série (maior 1RM estimado) entre as séries concluídas. */
export function bestSet(sets: SetLike[]): BestSet | null {
  let best: BestSet | null = null;
  for (const s of sets) {
    if (!s.completed || !s.loadKg || !s.reps) continue;
    const e1rm = estimatedOneRepMax(s.loadKg, s.reps);
    if (!best || e1rm > best.e1rm) best = { loadKg: s.loadKg, reps: s.reps, e1rm };
  }
  return best;
}

/**
 * Duração automática do treino, em segundos: do início até a última série feita (quem esquece de
 * tocar em "Concluir" não fica com um treino de horas). Se o treino foi aberto muito antes da
 * primeira série (mais de 30 min), conta a partir de 5 min antes dela. Sem séries feitas, vai até
 * a conclusão. Entre 1 minuto e 5 horas.
 */
export function sessionDurationSec(startedAt: Date, completedAts: readonly Date[], finishedAt: Date): number {
  const times = completedAts.map((d) => d.getTime()).filter((t) => Number.isFinite(t)).sort((a, b) => a - b);
  let start = startedAt.getTime();
  let end = finishedAt.getTime();
  if (times.length > 0) {
    const first = times[0];
    if (first - start > 30 * 60_000) start = first - 5 * 60_000;
    end = Math.min(end, times[times.length - 1]);
  }
  return Math.min(5 * 3600, Math.max(60, Math.round((end - start) / 1000)));
}

/** "57,5 kg". Múltiplos de 250 g aparecem inteiros (anilha de 1,25 kg); médias, com uma casa. */
export function formatKg(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${decimalText(value, Number.isInteger(value * 4) ? 2 : 1)} kg`;
}

export type RecoveryInput = {
  daysSinceLastSession: number | null;
  consecutiveTrainingDays: number;
  lastEffort: number | null; // percepção de esforço 1–10 da última sessão
  soreness: number | null;
  sleepMinutes: number | null;
  pain: boolean;
  isGymDay: boolean;
  isRestDay: boolean;
};

/** Recomendações de recuperação baseadas apenas nos registros da pessoa (regras simples e explícitas). */
export function recoveryRecommendations(input: RecoveryInput): Array<{ tone: "ok" | "warn" | "danger" | "info"; text: string }> {
  const out: Array<{ tone: "ok" | "warn" | "danger" | "info"; text: string }> = [];
  if (input.pain) {
    out.push({ tone: "danger", text: "Dor registrada hoje: evite o treino de força e procure um profissional de saúde se a dor continuar." });
    return out;
  }
  if (input.isRestDay) {
    out.push({ tone: "info", text: "Hoje é dia de descanso planejado. Mobilidade leve e boa alimentação aceleram a recuperação." });
  }
  if (input.consecutiveTrainingDays >= 3) {
    out.push({ tone: "warn", text: `Você treinou ${input.consecutiveTrainingDays} dias seguidos. Inclua um dia de descanso para o corpo se adaptar.` });
  }
  if (input.lastEffort !== null && input.lastEffort >= 9) {
    out.push({ tone: "warn", text: "A última sessão foi muito intensa (esforço 9–10). Hoje, mantenha cargas e foque na técnica." });
  }
  if (input.soreness !== null && input.soreness >= 4) {
    out.push({ tone: "warn", text: "Dor muscular alta: troque por mobilidade e recuperação ativa ou reduza o volume do treino." });
  }
  if (input.sleepMinutes !== null && input.sleepMinutes < 7 * 60) {
    out.push({ tone: "warn", text: "Menos de 7 h de sono: evite aumentar cargas hoje e priorize dormir cedo." });
  }
  if (input.isGymDay && out.length === 0) {
    out.push({ tone: "ok", text: "Tudo certo para treinar. Aqueça bem e progrida só com técnica perfeita." });
  }
  if (!input.isGymDay && !input.isRestDay && out.length === 0) {
    out.push({ tone: "info", text: "Dia sem treino marcado: uma caminhada leve ou 10 minutos de alongamento já mantêm o corpo em movimento." });
  }
  return out;
}
