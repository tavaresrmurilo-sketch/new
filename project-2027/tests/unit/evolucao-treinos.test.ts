import { describe, expect, it } from "vitest";
import {
  bucketsOf,
  byWeekday,
  changeDetail,
  changesBetween,
  changesWithin,
  completionRate,
  favoriteDays,
  performanceIndex,
  plateausOf,
  rangeOf,
  trainingByBucket,
  trendsOf,
  weeksWith,
  type ExerciseDay,
} from "@/lib/training/evolution";

const day = (date: string, exerciseId: string, over: Partial<ExerciseDay> = {}): ExerciseDay => ({
  sessionId: `${date}-treino`,
  date,
  exerciseId,
  name: exerciseId,
  planned: 3,
  sets: 3,
  reps: 30,
  volumeKg: 1200,
  bestLoad: 40,
  e1rm: 50,
  bestReps: 10,
  bestSeconds: null,
  ...over,
});

describe("pedaços do período", () => {
  it("semanas de segunda a domingo, sem passar das pontas do mês", () => {
    const b = bucketsOf("2026-12-01", "2026-12-31", "semana"); // 1/12 é uma terça
    expect(b.map((x) => [x.start, x.end])).toEqual([
      ["2026-12-01", "2026-12-06"],
      ["2026-12-07", "2026-12-13"],
      ["2026-12-14", "2026-12-20"],
      ["2026-12-21", "2026-12-27"],
      ["2026-12-28", "2026-12-31"],
    ]);
  });

  it("dias e meses, com o nome por extenso", () => {
    expect(bucketsOf("2026-12-21", "2026-12-27", "dia").map((x) => x.label)).toEqual(["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]);
    const m = bucketsOf("2026-01-01", "2026-12-31", "mes");
    expect(m).toHaveLength(12);
    expect(m[1]).toEqual({ start: "2026-02-01", end: "2026-02-28", label: "fev", full: "Fevereiro de 2026" });
  });

  it("recortes da tela de evolução", () => {
    const today = "2026-12-24";
    expect(rangeOf("12s", today, null)).toMatchObject({ start: "2026-10-05", size: "semana" });
    expect(rangeOf("12s", today, null).buckets).toHaveLength(12);
    expect(rangeOf("6m", today, null).buckets).toHaveLength(26);
    expect(rangeOf("1a", today, null)).toMatchObject({ start: "2026-01-01", size: "mes" });
    expect(rangeOf("1a", today, null).buckets).toHaveLength(12);
    // "Tudo": quem começou há pouco vê semanas (no mínimo 12); quem treina há mais tempo, meses.
    expect(rangeOf("tudo", today, "2026-12-02").buckets).toHaveLength(12);
    expect(rangeOf("tudo", today, "2026-08-05")).toMatchObject({ start: "2026-08-03", size: "semana" });
    expect(rangeOf("tudo", today, "2025-03-18")).toMatchObject({ start: "2025-03-01", size: "mes" });
    expect(rangeOf("tudo", today, "2025-03-18").buckets.at(-1)).toMatchObject({ start: "2026-12-01", end: "2026-12-31" });
  });
});

describe("frequência e repetições", () => {
  const buckets = bucketsOf("2026-12-07", "2026-12-20", "semana");
  const rows = [day("2026-12-07", "supino"), day("2026-12-07", "remada", { reps: 24, sets: 2 }), day("2026-12-14", "supino", { reps: 33, volumeKg: 1320.4 })];
  const sessions = [{ id: "a", date: "2026-12-07" }, { id: "b", date: "2026-12-09" }, { id: "c", date: "2026-12-14" }, { id: "fora", date: "2026-11-30" }];

  it("soma treinos, séries, repetições e volume em cada pedaço (e ignora o que está fora)", () => {
    expect(trainingByBucket(rows, sessions, buckets)).toEqual([
      expect.objectContaining({ sessions: 2, sets: 5, reps: 54, volumeKg: 2400 }),
      expect.objectContaining({ sessions: 1, sets: 3, reps: 33, volumeKg: 1320 }),
    ]);
  });

  it("semanas com os treinos previstos: só as inteiras e já encerradas", () => {
    const b = trainingByBucket(rows, sessions, buckets);
    const since = "2026-01-01";
    expect(weeksWith(2, b, "2026-12-24", since)).toEqual({ hit: 1, of: 2 });
    expect(weeksWith(2, b, "2026-12-17", since)).toEqual({ hit: 1, of: 1 }); // a segunda semana ainda está em andamento
    expect(weeksWith(2, b, "2026-12-24", "2026-12-10")).toEqual({ hit: 0, of: 1 }); // começou no app no meio da primeira
    expect(weeksWith(1, bucketsOf("2026-12-01", "2026-12-06", "semana").map((x) => ({ ...x, sessions: 3 })), "2026-12-24", since).of).toBe(0); // semana cortada pelo começo do mês
    expect(weeksWith(1, b.map((x) => ({ ...x, sessions: null })), "2026-12-24", since).of).toBe(0);
  });

  it("dias da semana preferidos, na ordem da semana; sem treinos suficientes ou sem preferência, nada", () => {
    expect(byWeekday([{ date: "2026-12-20" }, { date: "2026-12-21" }, { date: "2026-12-28" }])).toEqual([1, 2, 0, 0, 0, 0, 0]);
    expect(favoriteDays([0, 12, 0, 11, 0, 9, 1])).toBe("segunda (12), quarta (11) e sexta (9)");
    expect(favoriteDays([6, 0, 0, 0, 0, 0, 0])).toBe("domingo (6)");
    expect(favoriteDays([0, 2, 0, 1, 0, 1, 0])).toBeNull();
    expect(favoriteDays([3, 3, 3, 3, 3, 3, 3])).toBeNull();
  });

  it("séries feitas do total previsto", () => {
    expect(completionRate([day("2026-12-07", "a", { planned: 4, sets: 3 }), day("2026-12-07", "b", { planned: 4, sets: 4 })])).toBe(88);
    expect(completionRate([])).toBeNull();
  });
});

describe("cargas e desempenho por exercício", () => {
  it("ordena pelos mais treinados e guarda a melhor marca de cada dia", () => {
    const t = trendsOf([
      day("2026-12-14", "supino", { sessionId: "2", e1rm: 55, bestLoad: 44 }),
      day("2026-12-07", "supino", { sessionId: "1", e1rm: 50, bestLoad: 40 }),
      day("2026-12-14", "supino", { sessionId: "3", e1rm: 53, bestLoad: 46 }), // segundo treino no mesmo dia
      day("2026-12-07", "remada", { e1rm: 30, bestLoad: 25 }),
    ]);
    expect(t.map((x) => x.exerciseId)).toEqual(["supino", "remada"]);
    expect(t[0]).toMatchObject({ sessions: 3, sets: 9, reps: 90, kind: "forca" });
    expect(t[0]!.marks).toEqual([
      { date: "2026-12-07", value: 50 },
      { date: "2026-12-14", value: 55 },
    ]);
    expect(t[0]!.loads.at(-1)).toEqual({ date: "2026-12-14", value: 46 });
  });

  it("sem carga, compara repetições; em exercícios de tempo, segundos; exercício só previsto não aparece", () => {
    const free = { bestLoad: null, e1rm: null, volumeKg: 0 };
    const t = trendsOf([
      day("2026-12-07", "barra", { ...free, bestReps: 6 }),
      day("2026-12-14", "barra", { ...free, bestReps: 8 }),
      day("2026-12-07", "prancha", { ...free, sets: 2, reps: 0, bestReps: null, bestSeconds: 40 }),
      day("2026-12-14", "prancha", { ...free, sets: 2, reps: 0, bestReps: null, bestSeconds: 60 }),
      day("2026-12-14", "pulado", { sets: 0, reps: 0 }),
    ]);
    expect(t.map((x) => [x.exerciseId, x.kind])).toEqual([
      ["barra", "repeticoes"],
      ["prancha", "tempo"],
    ]);
    expect(changesWithin(t).map((c) => [c.exerciseId, c.from, c.to, c.percent])).toEqual([
      ["barra", 6, 8, 33.3],
      ["prancha", 40, 60, 50],
    ]);
    expect(changeDetail(changesWithin(t)[0]!)).toBe("Repetições numa série: 6 → 8");
    expect(changeDetail({ ...changesWithin(t)[1]!, from: 90, to: 150 })).toBe("Tempo numa série: 90 s → 2,5 min");
  });

  it("entre dois períodos, só compara o mesmo exercício na mesma medida", () => {
    const before = trendsOf([day("2026-11-30", "supino", { e1rm: 50 }), day("2026-11-30", "agachamento", { bestLoad: null, e1rm: null, bestReps: 15 })]);
    const now = trendsOf([day("2026-12-07", "supino", { e1rm: 47.5 }), day("2026-12-07", "agachamento", { e1rm: 60 }), day("2026-12-07", "novo")]);
    expect(changesBetween(now, before)).toEqual([expect.objectContaining({ exerciseId: "supino", from: 50, to: 47.5, percent: -5 })]);
  });

  it("desempenho médio: parte de 100, sobe com as marcas e não muda ao trocar de ficha", () => {
    const buckets = bucketsOf("2026-11-02", "2026-11-29", "semana");
    const index = (rows: ExerciseDay[]) => performanceIndex(trendsOf(rows), buckets);
    // Um exercício: 10% a mais na segunda semana.
    expect(index([day("2026-11-02", "a", { e1rm: 100 }), day("2026-11-09", "a", { e1rm: 110 })])).toEqual([100, 110, null, null]);
    // Dois exercícios, só um evoluiu 21%: a média (geométrica) sobe 10%.
    expect(index([day("2026-11-02", "a", { e1rm: 100 }), day("2026-11-02", "b", { e1rm: 40 }), day("2026-11-09", "a", { e1rm: 121 }), day("2026-11-09", "b", { e1rm: 40 })])[1]).toBe(110);
    // Exercício novo e mais leve entra sem derrubar a linha; e quem não treinou numa semana mantém a marca.
    expect(index([day("2026-11-02", "a", { e1rm: 100 }), day("2026-11-16", "leve", { e1rm: 10 }), day("2026-11-23", "leve", { e1rm: 10 })])).toEqual([100, 100, 100, 100]);
    // Voltar à marca de antes volta a 100.
    expect(index([day("2026-11-02", "a", { e1rm: 100 }), day("2026-11-09", "a", { e1rm: 120 }), day("2026-11-16", "a", { e1rm: 100 })])[2]).toBe(100);
    expect(index([])).toEqual([null, null, null, null]);
  });

  it("parado: melhor marca há 3 semanas ou mais, com treinos depois dela, e o exercício ainda em uso", () => {
    const today = "2026-12-23";
    const marks = (values: Array<[string, number]>) => trendsOf(values.map(([date, e1rm]) => day(date, "supino", { e1rm })));
    const stuck: Array<[string, number]> = [["2026-11-16", 50], ["2026-11-23", 55], ["2026-11-30", 54], ["2026-12-07", 55], ["2026-12-16", 53]];
    expect(plateausOf(marks(stuck), today)).toEqual([{ exerciseId: "supino", name: "supino", since: "2026-11-23", sessions: 3 }]);
    // Passou da marca no último treino; poucos treinos depois dela; marca recente; exercício que saiu da ficha.
    expect(plateausOf(marks([...stuck, ["2026-12-21", 56]]), today)).toEqual([]);
    expect(plateausOf(marks(stuck.filter(([d]) => d !== "2026-12-07")), today)).toEqual([]);
    expect(plateausOf(marks([["2026-12-07", 55], ["2026-12-10", 50], ["2026-12-14", 50], ["2026-12-17", 50]]), today)).toEqual([]);
    expect(plateausOf(marks(stuck), "2027-02-20")).toEqual([]);
    expect(plateausOf([], today)).toEqual([]);
  });
});
