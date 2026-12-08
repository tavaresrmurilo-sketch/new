import { describe, expect, it } from "vitest";
import { DEFAULT_MEAL_TIMES, daySchedule, nextMeal, slotForNow } from "@/lib/nutrition/slots";

describe("horários das refeições", () => {
  it("dia sem academia não tem pré e pós-treino", () => {
    const slots = daySchedule(DEFAULT_MEAL_TIMES, false).map((s) => s.slot);
    expect(slots).not.toContain("pre_treino");
    expect(slots).not.toContain("pos_treino");
    expect(slots).toContain("lanche_tarde");
    expect(slots).not.toContain("ceia"); // desativada por padrão
  });

  it("dia de academia troca o lanche da tarde pelo pré-treino quando os horários coincidem", () => {
    const schedule = daySchedule(DEFAULT_MEAL_TIMES, true);
    const slots = schedule.map((s) => s.slot);
    expect(slots).toContain("pre_treino");
    expect(slots).toContain("pos_treino");
    expect(slots).not.toContain("lanche_tarde");
    // em ordem de horário
    expect(schedule.map((s) => s.minutes)).toEqual([...schedule.map((s) => s.minutes)].sort((a, b) => a - b));
  });

  it("próxima refeição considera a atual até 45 min depois do horário", () => {
    const schedule = daySchedule(DEFAULT_MEAL_TIMES, false);
    expect(nextMeal(schedule, 12 * 60 + 40)?.slot).toBe("almoco"); // almoço 12:30
    expect(nextMeal(schedule, 13 * 60 + 30)?.slot).toBe("lanche_tarde");
    expect(nextMeal(schedule, 23 * 60)).toBeNull();
  });

  it("refeição mais próxima do horário atual", () => {
    const schedule = daySchedule(DEFAULT_MEAL_TIMES, false);
    expect(slotForNow(schedule, 7 * 60)).toBe("cafe_da_manha");
    expect(slotForNow(schedule, 19 * 60)).toBe("jantar");
    expect(slotForNow([], 10 * 60)).toBe("lanche_tarde");
  });
});
