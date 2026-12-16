import { describe, expect, it } from "vitest";
import { addDays, eachDay } from "@/lib/dates";
import {
  achievements,
  consistencyStreak,
  dailyMissions,
  dayIntensity,
  EMPTY_DAY,
  levelFor,
  levelThreshold,
  shareText,
  weeklyChallenges,
  xpFrom,
  type DayFacts,
  type Totals,
} from "@/lib/gamification/engine";

const TODAY = "2026-12-12"; // sábado
const zero: Totals = { workoutDays: 0, mobilityDays: 0, restDays: 0, waterDays: 0, habitChecks: 0, checkins: 0, sleepLogs: 0, diaryDays: 0, records: 0, validReferrals: 0 };
const day = (patch: Partial<DayFacts>): DayFacts => ({ ...EMPTY_DAY, ...patch });

describe("XP e níveis", () => {
  it("XP vem dos dias com cuidado registrado; descanso vale tanto quanto mobilidade", () => {
    expect(xpFrom(zero)).toBe(0);
    expect(xpFrom({ ...zero, workoutDays: 2, restDays: 1, mobilityDays: 1 })).toBe(2 * 50 + 20 + 20);
    expect(xpFrom({ ...zero, workoutDays: -3 })).toBe(0);
  });

  it("níveis com degraus crescentes", () => {
    expect([1, 2, 3, 4, 5].map(levelThreshold)).toEqual([0, 100, 300, 600, 1000]);
    expect(levelFor(0)).toMatchObject({ level: 1, title: "Primeiros passos", floor: 0, next: 100, progress: 0 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toMatchObject({ level: 2, title: "Em movimento" });
    expect(levelFor(650)).toMatchObject({ level: 4, title: "Constância" });
    expect(levelFor(650).progress).toBeCloseTo(50 / 400, 5);
  });
});

describe("constância e calendário", () => {
  it("sequência conta descanso e não quebra se hoje ainda não teve registro", () => {
    const days = new Map<string, DayFacts>([
      ["2026-12-09", day({ workout: true })],
      ["2026-12-10", day({ rest: true })],
      ["2026-12-11", day({ water: true })],
    ]);
    expect(consistencyStreak(days, TODAY)).toBe(3);
    days.set(TODAY, day({ checkin: true }));
    expect(consistencyStreak(days, TODAY)).toBe(4);
    days.delete("2026-12-10");
    expect(consistencyStreak(days, TODAY)).toBe(2);
  });

  it("intensidade do dia de 0 a 4", () => {
    expect(dayIntensity(undefined)).toBe(0);
    expect(dayIntensity(day({ rest: true }))).toBe(1);
    expect(dayIntensity(day({ workout: true, water: true, habits: 2, sleepLogged: true }))).toBe(4);
  });
});

describe("conquistas", () => {
  it("desbloqueia por marcos e mostra o progresso das que faltam; nenhuma fala de peso ou dieta", () => {
    const start = addDays(TODAY, -83);
    const days = new Map<string, DayFacts>();
    for (const d of eachDay(addDays(TODAY, -6), TODAY)) days.set(d, day({ water: true }));
    const list = achievements({ ...zero, workoutDays: 12, restDays: 2, records: 1 }, days, start, TODAY);
    const get = (k: string) => list.find((a) => a.key === k)!;
    expect(get("primeiro_treino").unlocked).toBe(true);
    expect(get("dez_treinos").unlocked).toBe(true);
    expect(get("cinquenta_treinos")).toMatchObject({ unlocked: false, current: 12, target: 50 });
    expect(get("agua_7").unlocked).toBe(true);
    expect(get("descanso")).toMatchObject({ unlocked: false, current: 2 });
    expect(get("recorde").unlocked).toBe(true);
    const text = list.map((a) => `${a.title} ${a.description}`).join(" ").toLowerCase();
    expect(text).not.toMatch(/peso|emagre|caloria|dieta|jejum|todos os dias/);
  });

  it("equilíbrio: 4 semanas completas com 2+ dias de movimento e 1+ dia sem treino", () => {
    const start = addDays(TODAY, -83);
    const days = new Map<string, DayFacts>();
    // Segundas e quartas de treino nas 4 últimas semanas completas (terminadas no domingo 06/12).
    for (let w = 0; w < 4; w++) {
      const monday = addDays("2026-11-09", w * 7);
      days.set(monday, day({ workout: true }));
      days.set(addDays(monday, 2), day({ workout: true }));
    }
    expect(achievements(zero, days, start, TODAY).find((a) => a.key === "equilibrio")!.unlocked).toBe(true);
  });
});

describe("desafios da semana e missões do dia", () => {
  it("três desafios diferentes por semana, que mudam de uma semana para outra", () => {
    const a = weeklyChallenges(new Map(), TODAY);
    const b = weeklyChallenges(new Map(), addDays(TODAY, 7));
    expect(a).toHaveLength(3);
    expect(new Set(a.map((c) => c.key)).size).toBe(3);
    expect(a.map((c) => c.key)).not.toEqual(b.map((c) => c.key));
    expect(a.every((c) => c.current === 0 && !c.done)).toBe(true);
  });

  it("o progresso conta só os dias da semana atual", () => {
    const days = new Map<string, DayFacts>();
    for (const d of eachDay("2026-12-07", TODAY)) days.set(d, day({ workout: true, mobility: true, water: true, checkin: true, sleepOk: true, rest: true, diary: true, habits: 1, habitsTarget: 1 }));
    days.set("2026-12-06", day({ workout: true })); // domingo da semana passada
    expect(weeklyChallenges(days, TODAY).every((c) => c.done)).toBe(true);
  });

  it("missões seguem o plano do dia: treino, descanso ou dia livre", () => {
    expect(dailyMissions(day({}), { gymDay: true, restDay: false })[0]).toMatchObject({ key: "treino", done: false });
    expect(dailyMissions(day({ rest: true }), { gymDay: true, restDay: true })[0]).toMatchObject({ key: "descanso", done: true });
    expect(dailyMissions(day({ mobility: true }), { gymDay: false, restDay: false })[0]).toMatchObject({ key: "mover", done: true });
    expect(dailyMissions(day({ habitsTarget: 2, habits: 2 }), { gymDay: false, restDay: false })[2]).toMatchObject({ key: "habitos", done: true });
    expect(dailyMissions(day({}), { gymDay: false, restDay: false })[2]).toMatchObject({ key: "checkin" });
  });

  it("texto de compartilhamento sem dados de saúde detalhados", () => {
    expect(shareText(levelFor(650), 12, 3)).toBe("Nível 4 (Constância) no PROJECT 2027 · 12 dias seguidos cuidando de mim · 3 conquistas.");
    expect(shareText(levelFor(0), 1, 0)).toBe("Nível 1 (Primeiros passos) no PROJECT 2027.");
  });
});
