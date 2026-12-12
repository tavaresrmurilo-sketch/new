import { describe, expect, it } from "vitest";
import { computeDailyProgress } from "@/lib/daily-progress";

const base = { waterMl: 1000, waterGoalMl: 2000, habitsDone: 1, habitsTarget: 4, mealsDone: 2, mealsPlanned: 4, workout: "pendente" as const, workoutTime: "18:00" };

describe("progresso do dia", () => {
  it("combina água, hábitos, refeições e treino em média simples", () => {
    const p = computeDailyProgress(base);
    expect(p.parts.map((x) => x.key)).toEqual(["agua", "habitos", "refeicoes", "treino"]);
    expect(p.overall).toBeCloseTo((0.5 + 0.25 + 0.5 + 0) / 4);
    expect(p.completed).toBe(0);
    expect(p.parts.find((x) => x.key === "agua")?.detail).toBe("1 de 2 L");
    expect(p.parts.find((x) => x.key === "treino")?.detail).toBe("Previsto para 18:00");
  });

  it("sem treino previsto (ou em descanso), o treino não pesa no dia", () => {
    expect(computeDailyProgress({ ...base, workout: "livre" }).parts.some((x) => x.key === "treino")).toBe(false);
    expect(computeDailyProgress({ ...base, workout: "descanso" }).parts).toHaveLength(3);
  });

  it("metas cumpridas ficam marcadas e o excesso não passa de 100%", () => {
    const p = computeDailyProgress({ ...base, waterMl: 3500, habitsDone: 4, mealsDone: 4, workout: "feito" });
    expect(p.overall).toBe(1);
    expect(p.completed).toBe(4);
    expect(p.parts.find((x) => x.key === "agua")?.detail).toBe("3,5 de 2 L");
  });

  it("sem metas aplicáveis, não inventa progresso", () => {
    const p = computeDailyProgress({ waterMl: 0, waterGoalMl: 0, habitsDone: 0, habitsTarget: 0, mealsDone: 0, mealsPlanned: 0, workout: "livre" });
    expect(p.parts).toHaveLength(0);
    expect(p.overall).toBeNull();
  });
});
