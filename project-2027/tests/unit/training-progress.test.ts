import { describe, expect, it } from "vitest";
import { bestSet, estimatedOneRepMax, recoveryRecommendations, summarizeSets } from "@/lib/training/progress";

const sets = [
  { exerciseId: "a", reps: 10, loadKg: 20, completed: true },
  { exerciseId: "a", reps: 8, loadKg: 25, completed: true },
  { exerciseId: "b", reps: 12, loadKg: null, completed: true },
  { exerciseId: "b", reps: 12, loadKg: 10, completed: false },
];

describe("treino de força", () => {
  it("1RM estimado (Epley) só como referência", () => {
    expect(estimatedOneRepMax(20, 10)).toBe(26.7);
    expect(estimatedOneRepMax(40, 1)).toBe(40);
    expect(estimatedOneRepMax(0, 10)).toBe(0);
  });

  it("resume só as séries concluídas", () => {
    expect(summarizeSets(sets)).toEqual({ completedSets: 3, totalReps: 30, volumeKg: 400, exercises: 2 });
  });

  it("melhor série pelo 1RM estimado", () => {
    expect(bestSet(sets)).toEqual({ loadKg: 25, reps: 8, e1rm: 31.7 });
  });
});

describe("recomendações de recuperação", () => {
  const base = { daysSinceLastSession: 1, consecutiveTrainingDays: 1, lastEffort: 6, soreness: 2, sleepMinutes: 540, pain: false, isGymDay: true, isRestDay: false };

  it("dor bloqueia o treino de força", () => {
    const r = recoveryRecommendations({ ...base, pain: true });
    expect(r).toHaveLength(1);
    expect(r[0].tone).toBe("danger");
  });

  it("alerta para dias seguidos, esforço alto e pouco sono", () => {
    const r = recoveryRecommendations({ ...base, consecutiveTrainingDays: 4, lastEffort: 9, sleepMinutes: 360 });
    expect(r.map((x) => x.tone)).toEqual(["warn", "warn", "warn"]);
  });

  it("tudo certo em dia de academia", () => {
    expect(recoveryRecommendations(base)[0].tone).toBe("ok");
  });
});
