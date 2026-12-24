import { describe, expect, it } from "vitest";
import { DEFAULT_MEAL_TIMES, daySchedule, followWorkout, nextMeal, slotForNow } from "@/lib/nutrition/slots";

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

describe("pré e pós-treino acompanham o horário do treino", () => {
  const app = { gymTime: "16:00", gymDurationMin: 75 };
  const times = (from: typeof app, to: typeof app, meals = DEFAULT_MEAL_TIMES) => {
    const next = followWorkout(meals, from, to);
    return [next.pre_treino.time, next.pos_treino.time];
  };

  it("1 h antes e 30 min depois do fim, sem virar o dia", () => {
    expect(times(app, app)).toEqual(["15:00", "17:45"]);
    expect(times(app, { gymTime: "18:30", gymDurationMin: 70 })).toEqual(["17:30", "20:10"]);
    expect(times(app, { gymTime: "06:30", gymDurationMin: 60 })).toEqual(["05:30", "08:00"]);
    expect(times(app, { gymTime: "00:30", gymDurationMin: 30 })).toEqual(["00:00", "01:30"]);
    expect(times(app, { gymTime: "23:00", gymDurationMin: 60 })).toEqual(["22:00", "23:45"]);
  });

  it("segue uma nova mudança, mas não mexe no que a pessoa escolheu nem nas outras refeições", () => {
    const evening = { gymTime: "18:30", gymDurationMin: 70 };
    const moved = followWorkout(DEFAULT_MEAL_TIMES, app, evening);
    expect(times(evening, { gymTime: "07:00", gymDurationMin: 60 }, moved)).toEqual(["06:00", "08:30"]);
    const own = { ...DEFAULT_MEAL_TIMES, pre_treino: { time: "17:00", enabled: false } };
    expect(followWorkout(own, app, evening)).toEqual({ ...own, pos_treino: { time: "20:10", enabled: true } });
  });
});
