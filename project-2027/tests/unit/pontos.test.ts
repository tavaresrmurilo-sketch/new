import { describe, expect, it } from "vitest";
import { bestDays, COUNTED_DAYS, DAY_MAX, EMPTY_RECORD, MAX_TRAINING_RUN, POINT_RULES, positionOf, scoreDay, type DayRecord, type PointKey } from "@/lib/points/engine";
import { drawNickname, isDrawnNickname, NICKNAME_COMBINATIONS } from "@/lib/points/nickname";

const day = (patch: Partial<DayRecord>): DayRecord => ({ ...EMPTY_RECORD, waterGoalMl: 2000, ...patch });
const part = (d: Partial<DayRecord>, key: PointKey) => scoreDay(day(d)).parts.find((p) => p.key === key)!.points;
const full: Partial<DayRecord> = { trainingDay: true, workout: true, waterMl: 2000, meals: 3, habitsDone: 4, sleepLogged: true, checkin: true, plannedAhead: true };

describe("pontos do dia", () => {
  it("um dia em branco não pontua e um dia completo chega ao teto", () => {
    expect(scoreDay(day({})).points).toBe(0);
    expect(scoreDay(day(full)).points).toBe(DAY_MAX);
    expect(DAY_MAX).toBe(100);
    expect(POINT_RULES.reduce((s, r) => s + r.max, 0)).toBe(DAY_MAX);
  });

  it("descansar vale exatamente o mesmo que treinar", () => {
    const training = part({ trainingDay: true, workout: true }, "rotina");
    expect(part({ trainingDay: true, rest: true }, "rotina")).toBe(training);
    expect(part({ trainingDay: false, rest: true }, "rotina")).toBe(training);
    // Dia sem treino na rotina: basta não estar em branco.
    expect(part({ trainingDay: false, waterMl: 200 }, "rotina")).toBe(training);
    expect(part({ trainingDay: false }, "rotina")).toBe(0);
    // Treinar num dia de folga não rende mais do que folgar.
    expect(part({ trainingDay: false, workout: true }, "rotina")).toBe(training);
    // Dia de treino sem treino e sem descanso marcado: nada a somar nessa parte.
    expect(part({ trainingDay: true, waterMl: 2000 }, "rotina")).toBe(0);
  });

  it("depois de seis dias seguidos de treino, só o descanso pontua", () => {
    expect(part({ trainingDay: true, workout: true, workoutRun: MAX_TRAINING_RUN - 1 }, "rotina")).toBe(25);
    expect(part({ trainingDay: true, workout: true, workoutRun: MAX_TRAINING_RUN }, "rotina")).toBe(0);
    expect(part({ trainingDay: true, workoutRun: MAX_TRAINING_RUN, waterMl: 200 }, "rotina")).toBe(25);
  });

  it("água: um degrau a cada terço da meta e nada além dela", () => {
    expect([0, 300, 667, 1334, 1999, 2000, 2500, 9000].map((ml) => part({ waterMl: ml }, "agua"))).toEqual([0, 0, 5, 10, 10, 15, 15, 15]);
    expect(part({ waterMl: 3000, waterGoalMl: 0 }, "agua")).toBe(0);
    expect(part({ waterMl: -500 }, "agua")).toBe(0);
  });

  it("refeições: conta registrar, até três; pular não soma", () => {
    expect([0, 1, 2, 3, 6].map((meals) => part({ meals }, "refeicoes"))).toEqual([0, 5, 10, 15, 15]);
  });

  it("hábitos e tarefas têm teto: criar dezenas deles não adianta", () => {
    expect(part({ habitsDone: 2, tasksDone: 1 }, "habitos")).toBe(15);
    expect(part({ habitsDone: 40, tasksDone: 40 }, "habitos")).toBe(20);
  });

  it("sono e check-in pontuam pelo registro, e o dia planejado só com algum cuidado no dia", () => {
    expect(part({ sleepLogged: true }, "autocuidado")).toBe(10);
    expect(part({ sleepLogged: true, checkin: true }, "autocuidado")).toBe(15);
    expect(part({ plannedAhead: true }, "planejamento")).toBe(0);
    expect(part({ plannedAhead: true, checkin: true }, "planejamento")).toBe(10);
  });

  it("nenhum valor absurdo passa do teto nem fica negativo", () => {
    const wild = scoreDay({ ...EMPTY_RECORD, workout: true, waterMl: 1e12, waterGoalMl: 1, meals: Infinity, habitsDone: NaN, tasksDone: 1e9, sleepLogged: true, checkin: true, plannedAhead: true });
    expect(wild.points).toBeLessThanOrEqual(DAY_MAX);
    for (const p of wild.parts) {
      expect(p.points).toBeGreaterThanOrEqual(0);
      expect(p.points).toBeLessThanOrEqual(p.max);
    }
  });

  it("a conta não conhece carga, volume, peso, calorias nem minutos de treino", () => {
    // Se alguém acrescentar um desses campos, este teste precisa ser revisto de propósito.
    expect(Object.keys(EMPTY_RECORD).sort()).toEqual(
      ["checkin", "habitsDone", "meals", "plannedAhead", "rest", "sleepLogged", "tasksDone", "trainingDay", "waterGoalMl", "waterMl", "workout", "workoutRun"].sort(),
    );
    expect(POINT_RULES.map((r) => r.how).join(" ")).not.toMatch(/\b(?:kg|carga|emagre\w*|jejum|perder)\b/i);
  });
});

describe("semana, mês e posição", () => {
  it("a semana conta os cinco melhores dias: duas folgas não tiram pontos", () => {
    const everyDay = [80, 80, 80, 80, 80, 80, 80];
    const withRest = [80, 0, 80, 80, 0, 80, 80];
    expect(bestDays(everyDay, COUNTED_DAYS.semana)).toBe(400);
    expect(bestDays(withRest, COUNTED_DAYS.semana)).toBe(400);
    expect(COUNTED_DAYS.semana).toBeLessThan(7);
    expect(COUNTED_DAYS.mes).toBeLessThan(28);
  });

  it("empates dividem a posição", () => {
    const totals = [300, 280, 280, 100];
    expect(totals.map((t) => positionOf(t, totals))).toEqual([1, 2, 2, 4]);
  });
});

describe("apelido do ranking", () => {
  it("só sai do sorteio, sem nenhum texto da pessoa", () => {
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const drawn = Array.from({ length: 500 }, () => drawNickname(pick));
    for (const name of drawn) expect(isDrawnNickname(name), name).toBe(true);
    expect(new Set(drawn).size).toBeGreaterThan(480);
    expect(NICKNAME_COMBINATIONS).toBeGreaterThan(50_000);
  });

  it("recusa qualquer outro texto", () => {
    for (const bad of ["", "Marina", "Tucano da Serra", "Tucano da Serra 5", "Tucano da Serra 421", "tucano da Serra 42", "Tucano da Serra 42 ligue 99999", "<b>Tucano</b> da Serra 42"]) {
      expect(isDrawnNickname(bad), bad).toBe(false);
    }
  });
});
