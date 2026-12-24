import { describe, expect, it } from "vitest";
import { guessMeasure, guessMuscleGroup, matchExercise, normalizeExerciseName } from "@/lib/training/exercise-match";
import { parseWorkoutText } from "@/lib/training/sheet-parser";
import { describeScheme, parseSchemeInput, schemeOf, summarizeScheme } from "@/lib/training/set-scheme";

describe("séries uma a uma", () => {
  it("fichas antigas viram séries iguais; as novas guardam cada série", () => {
    expect(schemeOf({ sets: 3, reps: "10", targetLoadKg: 20 })).toEqual([
      { reps: "10", loadKg: 20 },
      { reps: "10", loadKg: 20 },
      { reps: "10", loadKg: 20 },
    ]);
    const custom = [
      { reps: "12", loadKg: 20 },
      { reps: "10", loadKg: 22.5 },
      { reps: "8", loadKg: 25 },
    ];
    expect(schemeOf({ sets: 3, reps: "10", targetLoadKg: 20, setScheme: custom })).toEqual(custom);
    expect(summarizeScheme(custom)).toEqual({ sets: 3, reps: "12/10/8", targetLoadKg: 20 });
    expect(describeScheme(custom)).toBe("3 × 12/10/8 · 20/22,5/25 kg");
    expect(describeScheme(schemeOf({ sets: 4, reps: "10", targetLoadKg: 30 }))).toBe("4 × 10 · 30 kg");
    expect(describeScheme(schemeOf({ sets: 3, reps: "30s", targetLoadKg: null }))).toBe("3 × 30s");
  });

  it("entrada do formulário: limites, vírgula decimal e séries sem repetição recusadas", () => {
    expect(parseSchemeInput(JSON.stringify([{ reps: " 8 a 10 ", loadKg: "22,5" }, { reps: "8", loadKg: "" }]))).toEqual([
      { reps: "8-10", loadKg: 22.5 },
      { reps: "8", loadKg: null },
    ]);
    expect(parseSchemeInput(JSON.stringify(Array.from({ length: 20 }, () => ({ reps: "10", loadKg: 10 }))))!.length).toBe(12);
    expect(parseSchemeInput(JSON.stringify([{ reps: "", loadKg: 10 }]))).toBeNull();
    expect(parseSchemeInput(JSON.stringify([{ reps: "10", loadKg: 9999 }]))).toEqual([{ reps: "10", loadKg: null }]);
    expect(parseSchemeInput("não é json")).toBeNull();
  });
});

describe("nome do exercício → biblioteca", () => {
  const library = [
    { id: "1", name: "Supino reto com barra" },
    { id: "2", name: "Puxada frontal" },
    { id: "3", name: "Rosca direta com halteres" },
    { id: "4", name: "Leg press 45°" },
    { id: "5", name: "Levantamento terra romeno com halteres" },
    { id: "6", name: "Crucifixo na máquina (peck deck)" },
    { id: "7", name: "Elevação lateral" },
  ];

  it("reconhece variações comuns das fichas", () => {
    expect(matchExercise("SUPINO RETO C/ BARRA", library)?.id).toBe("1");
    expect(matchExercise("Supino reto", library)?.id).toBe("1");
    expect(matchExercise("Puxada frente", library)?.id).toBe("2");
    expect(matchExercise("Leg press 45º", library)?.id).toBe("4");
    expect(matchExercise("Stiff com halteres", library)?.id).toBe("5");
    expect(matchExercise("Voador", library)?.id).toBe("6");
    expect(matchExercise("Elevação lateral halteres", library)?.id).toBe("7");
  });

  it("não troca o exercício da ficha por outro parecido", () => {
    expect(matchExercise("Rosca direta barra W", library)).toBeNull(); // barra × halteres
    expect(matchExercise("Remada cavalinho", library)).toBeNull();
    expect(matchExercise("Tríceps testa", library)).toBeNull();
    expect(normalizeExerciseName("Supino c/ halter")).toEqual(["supino", "halteres"]);
    // Uma palavra só e ambígua: não liga a nenhum (a demonstração poderia ser de outra variação).
    expect(matchExercise("Supino", [...library, { id: "8", name: "Supino com halteres" }])).toBeNull();
  });

  it("exercício novo ganha grupo muscular e forma de registro prováveis", () => {
    expect(guessMuscleGroup("Remada cavalinho")).toEqual({ muscleGroup: "costas", category: "forca" });
    expect(guessMuscleGroup("Tríceps testa")).toEqual({ muscleGroup: "bracos", category: "forca" });
    expect(guessMuscleGroup("Esteira inclinada")).toEqual({ muscleGroup: "cardio", category: "aerobico" });
    expect(guessMuscleGroup("Abdominal infra")).toEqual({ muscleGroup: "core", category: "core" });
    expect(guessMeasure(["30s", "45s"])).toBe("tempo");
    expect(guessMeasure(["10", "8-10"])).toBe("reps");
  });
});

describe("leitura de fichas em texto", () => {
  it("formatos comuns de apps e fichas de academia", () => {
    const { sheets, unrecognized } = parseWorkoutText(`
TREINO A - Peito e tríceps (segunda e quinta)
1. Supino reto c/ barra 4x10 30kg desc 90s
2) Supino inclinado halteres - 3 x 12/10/8 - 14/16/18 kg - descanso 1'30
• Crucifixo máquina 3 séries de 12 repetições, carga 40, intervalo 60s obs: segurar 2s no alto
Tríceps corda 4x15 25 kg
Prancha 3x30s

Treino B: Costas e bíceps
Puxada frente | 4 | 10 | 50 | 60
Remada cavalinho 4x8-10 40kg
Obs: manter a coluna neutra
Rosca direta barra W 3x12 cada 15kg
Esteira 20 min
`);
    expect(unrecognized).toEqual([]);
    expect(sheets.map((s) => s.name)).toEqual(["Treino A", "Treino B"]);
    const [a, b] = sheets as [(typeof sheets)[0], (typeof sheets)[0]];
    expect(a.focus).toBe("Peito e tríceps");
    expect(a.weekdays).toEqual([1, 4]);
    expect(a.exercises.map((e) => e.name)).toEqual(["Supino reto c/ barra", "Supino inclinado halteres", "Crucifixo máquina", "Tríceps corda", "Prancha"]);

    expect(a.exercises[0]).toMatchObject({ restSeconds: 90, notes: "" });
    expect(a.exercises[0]!.scheme).toEqual(Array.from({ length: 4 }, () => ({ reps: "10", loadKg: 30 })));
    expect(a.exercises[1]!.scheme).toEqual([
      { reps: "12", loadKg: 14 },
      { reps: "10", loadKg: 16 },
      { reps: "8", loadKg: 18 },
    ]);
    expect(a.exercises[1]!.restSeconds).toBe(90);
    expect(a.exercises[2]).toMatchObject({ restSeconds: 60, notes: "segurar 2s no alto" });
    expect(a.exercises[2]!.scheme).toEqual(Array.from({ length: 3 }, () => ({ reps: "12", loadKg: 40 })));
    expect(a.exercises[4]!.scheme).toEqual(Array.from({ length: 3 }, () => ({ reps: "30s", loadKg: null })));

    expect(b.exercises.map((e) => e.name)).toEqual(["Puxada frente", "Remada cavalinho", "Rosca direta barra W", "Esteira"]);
    expect(b.exercises[0]).toMatchObject({ restSeconds: 60 });
    expect(b.exercises[0]!.scheme).toEqual(Array.from({ length: 4 }, () => ({ reps: "10", loadKg: 50 })));
    expect(b.exercises[1]).toMatchObject({ notes: "manter a coluna neutra" });
    expect(b.exercises[1]!.scheme[0]).toEqual({ reps: "8-10", loadKg: 40 });
    expect(b.exercises[2]).toMatchObject({ notes: "cada" });
    expect(b.exercises[3]!.scheme).toEqual([{ reps: "20 min", loadKg: null }]);
  });

  it("OCR: nome numa linha e números na seguinte; sem cabeçalho vira o Treino A; o que não é exercício aparece para revisão", () => {
    const { sheets, unrecognized } = parseWorkoutText(`Academia Corpo em Forma
Agachamento livre
4x10 40kg
Cadeira extensora 3x15 35kg
Bom treino!`);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.name).toBe("Treino A");
    expect(sheets[0]!.exercises.map((e) => e.name)).toEqual(["Agachamento livre", "Cadeira extensora"]);
    expect(sheets[0]!.exercises[0]!.scheme[0]).toEqual({ reps: "10", loadKg: 40 });
    // Nome da academia, aluno e datas não são exercícios: não aparecem para conferir.
    expect(unrecognized).toEqual([{ text: "Bom treino!", line: 4 }]);
  });

  it("faixa com unidade de tempo mantém a unidade (a prancha continua em segundos)", () => {
    const { sheets } = parseWorkoutText("Treino X\nPrancha 3x20-30s\nPrancha lateral 3 x 20 a 30 seg\nBicicleta 1x20-30 min\nAgachamento 4x8-12 40kg");
    const [x] = sheets as [(typeof sheets)[0]];
    expect(x.exercises.map((e) => e.scheme[0]!.reps)).toEqual(["20-30s", "20-30s", "20-30 min", "8-12"]);
    expect(x.exercises[3]!.scheme[0]).toEqual({ reps: "8-12", loadKg: 40 });
  });

  it("repetições sem o número de séries usam 3 e ficam marcadas para conferir", () => {
    const { sheets } = parseWorkoutText("Elevação lateral 12 repetições 8kg");
    expect(sheets[0]!.exercises[0]).toMatchObject({ name: "Elevação lateral", doubt: "Número de séries não encontrado: confira (usamos 3)." });
    expect(sheets[0]!.exercises[0]!.scheme).toHaveLength(3);
  });
});
