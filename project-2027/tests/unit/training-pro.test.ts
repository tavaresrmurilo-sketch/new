import { describe, expect, it } from "vitest";
import { buildSkeleton, BODY, GROUND_Y, poseAt, solveJoint } from "@/lib/training/demo-geometry";
import { DEMO_PATTERNS, demoPatternFor } from "@/lib/training/demo-patterns";
import {
  availableEquipment,
  canDoWith,
  findSubstitutes,
  missingEquipment,
  needsNoEquipment,
  parseEquipment,
  sanitizeEquipment,
} from "@/lib/training/equipment";
import { EXERCISE_LIBRARY } from "@/lib/training/exercise-library";
import { sessionDurationSec } from "@/lib/training/progress";
import { loadIncrement, parseTarget, suggestProgression, type HistorySession } from "@/lib/training/progression";
import { detectRecords, formatRecord, parseStoredRecords, type PreviousBest, type RecordSet } from "@/lib/training/records";

describe("equipamentos", () => {
  it("lê alternativas e itens obrigatórios do texto livre", () => {
    expect(parseEquipment("Halteres e banco")).toEqual([["halteres", "banco"]]);
    expect(parseEquipment("Halter ou kettlebell")).toEqual([["halteres"], ["kettlebell"]]);
    expect(parseEquipment("Barra fixa ou máquina assistida")).toEqual([["barra_fixa"], ["maquinas"]]);
    expect(parseEquipment("Bicicleta ergométrica ou bicicleta")).toEqual([["cardio"], ["bicicleta"]]);
    expect(parseEquipment("Banco (opcional: halter ou barra)")).toEqual([["banco"]]);
    expect(parseEquipment("Peso corporal")).toEqual([[]]);
    expect(parseEquipment("Rua, parque ou esteira")).toEqual([[], [], ["cardio"]]);
  });

  it("decide o que dá para fazer com o que a pessoa tem", () => {
    const casa = new Set<never>();
    expect(canDoWith("Peso corporal", casa)).toBe(true);
    expect(canDoWith("Banco ou cadeira firme", casa)).toBe(true);
    expect(canDoWith("Halteres e banco", casa)).toBe(false);
    expect(missingEquipment("Halteres e banco", new Set(["halteres"] as const))).toEqual(["banco"]);
    expect(needsNoEquipment("Parede ou cadeira para apoio")).toBe(true);
    expect(needsNoEquipment("Máquina leg press")).toBe(false);
  });

  it("todo exercício da biblioteca tem equipamento reconhecido (ou nenhum)", () => {
    for (const ex of EXERCISE_LIBRARY) {
      const alts = parseEquipment(ex.equipment);
      expect(alts.length, ex.slug).toBeGreaterThan(0);
      // Equipamento de academia cobre tudo, menos piscina e bicicleta de rua.
      const gym = availableEquipment([], "academia").tags;
      if (!/piscina/i.test(ex.equipment)) expect(canDoWith(ex.equipment, gym), ex.slug).toBe(true);
    }
  });

  it("usa o padrão do local de treino quando a pessoa não informou", () => {
    expect(availableEquipment([], "casa")).toEqual({ tags: new Set(), informed: false });
    expect(availableEquipment([], "academia").tags.has("maquinas")).toBe(true);
    expect(availableEquipment(["halteres", "xyz", "halteres"], "casa")).toEqual({ tags: new Set(["halteres"]), informed: true });
    expect(sanitizeEquipment(["piscina", "banco", "invalido"])).toEqual(["banco", "piscina"]);
  });
});

describe("substituição de exercícios", () => {
  const pool = EXERCISE_LIBRARY.map((e) => ({ ...e, id: e.slug }));
  const byId = (id: string) => pool.find((p) => p.id === id)!;

  it("sugere exercícios do mesmo grupo muscular, possíveis em casa primeiro", () => {
    const subs = findSubstitutes(byId("supino-reto-barra"), pool, new Set(), 5);
    expect(subs.length).toBeGreaterThan(0);
    expect(subs.every((s) => s.muscleGroup === "peito")).toBe(true);
    expect(subs[0].doable).toBe(true);
    expect(subs.map((s) => s.id)).not.toContain("supino-reto-barra");
    // O que exige equipamento que falta vem depois e diz o que falta.
    const firstBlocked = subs.findIndex((s) => !s.doable);
    if (firstBlocked >= 0) {
      expect(subs.slice(firstBlocked).every((s) => !s.doable)).toBe(true);
      expect(subs[firstBlocked].missing.length).toBeGreaterThan(0);
    }
  });

  it("pernas e glúteos podem se substituir; peito não vira perna", () => {
    const subs = findSubstitutes(byId("leg-press"), pool, null, 20);
    expect(subs.every((s) => s.muscleGroup === "pernas" || s.muscleGroup === "gluteos")).toBe(true);
    expect(subs.some((s) => s.muscleGroup === "pernas")).toBe(true);
  });
});

describe("progressão conservadora", () => {
  const session = (load: number | null, reps: number[], effort: number | null = 7, date = "2026-12-01"): HistorySession => ({
    date,
    effort,
    sets: reps.map((r) => ({ reps: r, loadKg: load, durationSec: null })),
  });

  it("lê metas de repetições e de tempo", () => {
    expect(parseTarget("8-10", "reps")).toEqual({ kind: "reps", min: 8, max: 10 });
    expect(parseTarget("8 a 12", "reps")).toEqual({ kind: "reps", min: 8, max: 12 });
    expect(parseTarget("10", "reps")).toEqual({ kind: "reps", min: 10, max: 10 });
    expect(parseTarget("8 cada lado", "reps")).toEqual({ kind: "reps", min: 8, max: 8 });
    expect(parseTarget("30s", "tempo")).toEqual({ kind: "tempo", seconds: 30 });
    expect(parseTarget("1 min", "tempo")).toEqual({ kind: "tempo", seconds: 60 });
    expect(parseTarget("máximo", "reps")).toBeNull();
    expect(parseTarget("", "reps")).toBeNull();
  });

  it("aumento pequeno: ~2,5%, mínimo 0,5 kg e máximo 2,5 kg", () => {
    expect(loadIncrement(10)).toBe(0.5);
    expect(loadIncrement(40)).toBe(1);
    expect(loadIncrement(60)).toBe(1.5);
    expect(loadIncrement(200)).toBe(2.5);
    expect(loadIncrement(100, 1)).toBe(1);
  });

  it("adulto que completou a faixa: sobe a carga e volta ao início da faixa", () => {
    const s = suggestProgression({ measure: "reps", target: "8-10", history: [session(40, [10, 10, 10])], ageGroup: "adulto" });
    expect(s).toMatchObject({ kind: "subir_carga", loadKg: 41, reps: 8 });
    expect(s?.title).toBe("Suba para 41 kg");
  });

  it("dentro da faixa: mantém a carga e busca uma repetição a mais", () => {
    expect(suggestProgression({ measure: "reps", target: "8-10", history: [session(40, [9, 8, 8])], ageGroup: "adulto" })).toMatchObject({
      kind: "subir_reps",
      loadKg: 40,
      reps: 9,
    });
  });

  it("abaixo da faixa uma vez: mantém; duas vezes seguidas: reduz cerca de 10%", () => {
    expect(suggestProgression({ measure: "reps", target: "8-10", history: [session(40, [8, 7, 6])], ageGroup: "adulto" })).toMatchObject({ kind: "manter", loadKg: 40 });
    expect(
      suggestProgression({ measure: "reps", target: "8-10", history: [session(40, [8, 7, 6]), session(40, [7, 6, 6], 8, "2026-11-28")], ageGroup: "adulto" }),
    ).toMatchObject({ kind: "reduzir", loadKg: 36, reps: 8 });
  });

  it("esforço 9–10 na última sessão: mantém a carga", () => {
    expect(suggestProgression({ measure: "reps", target: "8-10", history: [session(40, [10, 10, 10], 9)], ageGroup: "adulto" })).toMatchObject({ kind: "manter", loadKg: 40 });
  });

  it("menores de 18 (ou idade não informada) nunca recebem sugestão de aumento de carga", () => {
    for (const ageGroup of ["adolescente", null] as const) {
      const s = suggestProgression({ measure: "reps", target: "8-10", history: [session(20, [10, 10, 10])], ageGroup });
      expect(s?.kind).toBe("manter");
      expect(s?.loadKg).toBe(20);
      expect(s?.detail).toMatch(/professor/);
    }
  });

  it("65 anos ou mais: só sobe depois de duas sessões completas, no máximo 1 kg", () => {
    const once = suggestProgression({ measure: "reps", target: "10-12", history: [session(60, [12, 12])], ageGroup: "idoso" });
    expect(once?.kind).toBe("manter");
    const twice = suggestProgression({ measure: "reps", target: "10-12", history: [session(60, [12, 12]), session(60, [12, 12], 6, "2026-11-28")], ageGroup: "idoso" });
    expect(twice).toMatchObject({ kind: "subir_carga", loadKg: 61, reps: 10 });
  });

  it("peso corporal: progride em repetições", () => {
    expect(suggestProgression({ measure: "reps", target: "10-12", history: [session(null, [12, 12, 12])], ageGroup: "adolescente" })).toMatchObject({ kind: "subir_reps", reps: 13 });
    expect(suggestProgression({ measure: "reps", target: "10-12", history: [session(null, [11, 10])], ageGroup: "adulto" })).toMatchObject({ kind: "subir_reps", reps: 11 });
  });

  it("exercícios por tempo: +5 s depois de sustentar a meta; aeróbicos longos ficam de fora", () => {
    const timed = (secs: number[]): HistorySession => ({ date: "2026-12-01", effort: 6, sets: secs.map((d) => ({ reps: null, loadKg: null, durationSec: d })) });
    expect(suggestProgression({ measure: "tempo", target: "30s", history: [timed([30, 32, 30])], ageGroup: "adulto" })).toMatchObject({ kind: "subir_tempo", seconds: 35 });
    expect(suggestProgression({ measure: "tempo", target: "60s", history: [timed([60, 60])], ageGroup: "idoso" })).toMatchObject({ kind: "subir_tempo", seconds: 70 });
    expect(suggestProgression({ measure: "tempo", target: "30s", history: [timed([30, 25])], ageGroup: "adulto" })?.kind).toBe("manter");
    expect(suggestProgression({ measure: "tempo", target: "20 min", history: [timed([1200])], ageGroup: "adulto" })).toBeNull();
  });

  it("sem histórico ou sem meta legível: nenhuma sugestão", () => {
    expect(suggestProgression({ measure: "reps", target: "8-10", history: [], ageGroup: "adulto" })).toBeNull();
    expect(suggestProgression({ measure: "reps", target: "até a falha", history: [session(40, [10])], ageGroup: "adulto" })).toBeNull();
  });
});

describe("recordes pessoais", () => {
  const set = (exerciseId: string, reps: number | null, loadKg: number | null, extra: Partial<RecordSet> = {}): RecordSet => ({
    exerciseId,
    name: exerciseId === "a" ? "Supino" : exerciseId === "b" ? "Flexão" : "Prancha",
    measure: exerciseId === "c" ? "tempo" : "reps",
    reps,
    loadKg,
    durationSec: null,
    completed: true,
    ...extra,
  });
  const previous = new Map<string, PreviousBest>([
    ["a", { maxLoad: 60, maxBodyweightReps: null, maxDuration: null }],
    ["b", { maxLoad: null, maxBodyweightReps: 12, maxDuration: null }],
    ["c", { maxLoad: null, maxBodyweightReps: null, maxDuration: 45 }],
  ]);

  it("detecta maior carga, mais repetições e maior tempo", () => {
    const records = detectRecords(
      [set("a", 5, 62.5), set("a", 8, 60), set("b", 14, null), set("c", null, null, { durationSec: 50 }), set("a", 3, 70, { completed: false })],
      previous,
    );
    expect(records).toEqual([
      { exerciseId: "b", name: "Flexão", kind: "repeticoes", value: 14, previous: 12 },
      { exerciseId: "c", name: "Prancha", kind: "tempo", value: 50, previous: 45 },
      { exerciseId: "a", name: "Supino", kind: "carga", value: 62.5, previous: 60 },
    ]);
    expect(formatRecord(records[2])).toBe("62,5 kg (antes: 60 kg)");
    // Uma corrida se lê em minutos.
    expect(formatRecord({ kind: "tempo", value: 1650, previous: 1500 })).toBe("27 min 30 s (antes: 25 min)");
  });

  it("igualar a marca ou fazer o exercício pela primeira vez não é recorde", () => {
    expect(detectRecords([set("a", 8, 60), set("b", 12, null), set("novo", 10, 100)], previous)).toEqual([]);
  });

  it("lê com segurança o que foi salvo no banco", () => {
    expect(parseStoredRecords([{ exerciseId: "a", name: "Supino", kind: "carga", value: 62.5, previous: 60 }, { kind: "x" }, null, "texto"])).toHaveLength(1);
    expect(parseStoredRecords(null)).toEqual([]);
  });
});

describe("demonstrações animadas", () => {
  it("cada exercício com demonstração existe na biblioteca e cada movimento é usado", () => {
    const slugs = new Set(EXERCISE_LIBRARY.map((e) => e.slug));
    const used = new Set<string>();
    for (const ex of EXERCISE_LIBRARY) {
      const pattern = demoPatternFor(ex.slug);
      if (pattern) {
        expect(DEMO_PATTERNS[pattern], ex.slug).toBeDefined();
        used.add(pattern);
      }
    }
    expect([...used].sort()).toEqual(Object.keys(DEMO_PATTERNS).sort());
    expect(demoPatternFor("nao-existe")).toBeNull();
    expect(demoPatternFor(null)).toBeNull();
    expect(slugs.size).toBe(EXERCISE_LIBRARY.length);
  });

  it("cinemática inversa mantém o comprimento dos segmentos", () => {
    const knee = solveJoint([0, 0], [10, 50], 36, 36, -1);
    expect(Math.hypot(knee[0], knee[1])).toBeCloseTo(36, 5);
    expect(Math.hypot(10 - knee[0], 50 - knee[1])).toBeCloseTo(36, 5);
  });

  it("em todo o movimento, coxa, canela, braço e antebraço têm o tamanho certo e nada passa do chão", () => {
    for (const [key, pattern] of Object.entries(DEMO_PATTERNS)) {
      for (let i = 0; i <= 20; i++) {
        const pose = poseAt(pattern, i / 20);
        const sk = buildSkeleton(pose);
        sk.legs.forEach((leg, n) => {
          expect(Math.hypot(leg.knee[0] - sk.hip[0], leg.knee[1] - sk.hip[1]), key).toBeCloseTo(BODY.thigh, 3);
          expect(Math.hypot(leg.ankle[0] - leg.knee[0], leg.ankle[1] - leg.knee[1]), key).toBeCloseTo(BODY.shin, 2);
          // O padrão foi desenhado dentro do alcance: o pé quase não precisa ser ajustado.
          expect(Math.hypot(leg.ankle[0] - pose.feet[n][0], leg.ankle[1] - pose.feet[n][1]), key).toBeLessThan(1.5);
          for (const p of [leg.knee, leg.ankle, leg.toe]) expect(p[1], key).toBeLessThanOrEqual(GROUND_Y + 1);
        });
        sk.arms.forEach((arm, n) => {
          expect(Math.hypot(arm.elbow[0] - sk.shoulder[0], arm.elbow[1] - sk.shoulder[1]), key).toBeCloseTo(BODY.upper, 3);
          expect(Math.hypot(arm.hand[0] - arm.elbow[0], arm.hand[1] - arm.elbow[1]), key).toBeCloseTo(BODY.fore, 2);
          if (!pose.armAngles) expect(Math.hypot(arm.hand[0] - pose.hands[n][0], arm.hand[1] - pose.hands[n][1]), key).toBeLessThan(1.5);
          expect(arm.elbow[1], key).toBeLessThanOrEqual(GROUND_Y + 1);
          expect(Number.isFinite(arm.elbow[0]) && Number.isFinite(arm.elbow[1]), key).toBe(true);
        });
      }
    }
  });
});

describe("duração automática do treino", () => {
  const at = (min: number) => new Date(Date.UTC(2026, 11, 12, 10, 0) + min * 60_000);

  it("vai do início até a última série feita, mesmo se a conclusão for bem depois", () => {
    expect(sessionDurationSec(at(0), [at(5), at(40), at(52)], at(180))).toBe(52 * 60);
  });

  it("treino aberto muito antes da primeira série conta a partir de 5 min antes dela", () => {
    expect(sessionDurationSec(at(0), [at(60), at(100)], at(101))).toBe(45 * 60);
  });

  it("sem séries feitas usa a conclusão; mínimo de 1 min e máximo de 5 h", () => {
    expect(sessionDurationSec(at(0), [], at(30))).toBe(30 * 60);
    expect(sessionDurationSec(at(0), [at(0)], at(0))).toBe(60);
    expect(sessionDurationSec(at(0), [at(10), at(400)], at(401))).toBe(5 * 3600);
  });
});
