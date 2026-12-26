import { describe, expect, it } from "vitest";
import {
  addLoose,
  appendPages,
  canJoin,
  changeExercise,
  checksOf,
  emptyExercise,
  emptySheet,
  isPending,
  joinRepeated,
  moveExercise,
  problemOf,
  removeExercise,
  schemeOfDraft,
  toDraft,
  toPayload,
  twinOf,
  type DraftSheet,
} from "@/lib/training/sheet-draft";
import { parseImportDraft } from "@/lib/client/import-draft";
import { parseWorkoutText } from "@/lib/training/sheet-parser";
import { reviewReading } from "@/lib/training/sheet-review";
import { sheetVocabulary } from "@/lib/training/sheet-words";

const vocabulary = sheetVocabulary([]);
const draft = (text: string) => toDraft(reviewReading(parseWorkoutText(text), null, vocabulary));
const names = (d: DraftSheet[]) => d.map((s) => s.exercises.map((e) => e.name));

const SHEETS = "Treino A - Peito\nSupino reto 2x15 20kg desc 60s\nCrucifixo 3x12 12kg\nSupino reto 3x10/8/6 30/32,5/35kg\n\nTreino B - Costas\nPuxada frontal 4x10 50kg";

describe("rascunho da importação", () => {
  it("vai para o servidor exatamente como foi lido", () => {
    expect(toPayload(draft(SHEETS)).sheets[0]).toEqual({
      name: "Treino A",
      focus: "Peito",
      weekdays: [],
      reminderTime: "",
      exercises: [
        { name: "Supino reto", scheme: Array(2).fill({ reps: "15", loadKg: 20 }), restSeconds: 60, notes: "" },
        { name: "Crucifixo", scheme: Array(3).fill({ reps: "12", loadKg: 12 }), restSeconds: null, notes: "" },
        { name: "Supino reto", scheme: [{ reps: "10", loadKg: 30 }, { reps: "8", loadKg: 32.5 }, { reps: "6", loadKg: 35 }], restSeconds: null, notes: "" },
      ],
    });
  });

  it("a série que faltar repete a última informada; carga vazia continua sem carga", () => {
    expect(schemeOfDraft({ sets: "4", reps: "12/10", loads: "20/22,5" })).toEqual([
      { reps: "12", loadKg: 20 },
      { reps: "10", loadKg: 22.5 },
      { reps: "10", loadKg: 22.5 },
      { reps: "10", loadKg: 22.5 },
    ]);
    expect(schemeOfDraft({ sets: "", reps: "10", loads: "" })).toEqual([{ reps: "10", loadKg: null }]);
  });

  it("situação de cada exercício: segura, repetida, com dúvida e conferida", () => {
    let d = draft(SHEETS);
    expect(checksOf(d[0]!).map((c) => c.kind)).toEqual(["ok", "ok", "repetido"]);
    const [first, second, third] = d[0]!.exercises;
    d = changeExercise(d, second!.key, { doubts: [{ field: "carga", text: "“12” não ficou nítido." }] });
    expect(checksOf(d[0]!).filter(isPending)).toHaveLength(2);
    d = changeExercise(d, second!.key, { checked: true });
    d = changeExercise(d, third!.key, { twice: true });
    expect(checksOf(d[0]!).map((c) => c.kind)).toEqual(["ok", "conferido", "ok"]);
    expect(first!.checked).toBe(false);
  });

  it("junta as séries do repetido às do primeiro, na ordem da ficha, sem perder nenhuma", () => {
    const d = draft(SHEETS);
    const [first, , again] = d[0]!.exercises;
    expect(canJoin(first!, again!)).toBe(true);
    const joined = joinRepeated(d, again!.key);
    expect(names(joined)[0]).toEqual(["Supino reto", "Crucifixo"]);
    expect(schemeOfDraft(joined[0]!.exercises[0]!)).toEqual([...schemeOfDraft(first!), ...schemeOfDraft(again!)]);
    expect(joined[0]!.exercises[0]!.rest).toBe("60");
  });

  it("não junta quando passaria do máximo de séries", () => {
    const d = draft("Treino A\nSupino reto 12x10 20kg\nCrucifixo 3x12\nSupino reto 12x8 25kg");
    const [first, , again] = d[0]!.exercises;
    expect(canJoin(first!, again!)).toBe(false);
    expect(joinRepeated(d, again!.key)).toEqual(d);
  });

  it("remove e passa exercícios de uma ficha para outra", () => {
    const d = draft(SHEETS);
    const second = d[0]!.exercises[1]!.key;
    expect(names(removeExercise(d, second))).toEqual([["Supino reto", "Supino reto"], ["Puxada frontal"]]);
    expect(names(moveExercise(d, second, d[1]!.key))).toEqual([["Supino reto", "Supino reto"], ["Puxada frontal", "Crucifixo"]]);
    expect(moveExercise(d, second, "não existe")).toEqual(d);
  });

  it("linha não reconhecida entra como exercício no lugar em que estava, marcada para conferir", () => {
    const text = "Treino A\nSupino reto 4x10 30kg\n3) Voador máquina:\nTríceps corda 3x15 25kg";
    const { sheets, unrecognized } = parseWorkoutText(text);
    expect(unrecognized).toEqual([{ text: "Voador máquina:", line: 2 }]);
    const { draft: d, key } = addLoose(toDraft(reviewReading({ sheets, unrecognized }, null, vocabulary)), unrecognized[0]!);
    expect(names(d)).toEqual([["Supino reto", "Voador máquina", "Tríceps corda"]]);
    expect(d[0]!.exercises[1]!.key).toBe(key);
    expect(checksOf(d[0]!).map((c) => c.kind)).toEqual(["ok", "duvida", "ok"]);
  });

  it("página lida depois: com título é outra ficha; sem título continua a última", () => {
    const d = draft(SHEETS);
    const more = draft("Remada baixa 3x12 45kg");
    expect(names(appendPages(d, more, { titled: false, lines: 7, pages: 1 }))[1]).toEqual(["Puxada frontal", "Remada baixa"]);
    const other = appendPages(d, draft("Treino C\nLeg press 4x10 120kg"), { titled: true, lines: 7, pages: 1 });
    expect(other.map((s) => s.name)).toEqual(["Treino A", "Treino B", "Treino C"]);
    expect(other[2]!.exercises[0]!.line).toBe(8);
  });

  it("ficha igual a outra da importação ou a uma já salva é apontada até a pessoa decidir", () => {
    const d = draft("Treino A\nSupino reto 4x10\nCrucifixo 3x12\n\nTreino B\nCrucifixo 3x12\nSupino reto 4x10");
    expect(twinOf(d, 0, [])).toBeNull();
    expect(twinOf(d, 1, [])).toMatchObject({ where: "importacao", name: "Treino A" });
    const saved = [{ id: "ficha-1", name: "Peito de segunda", exercises: ["Crucifixo", "Supino reto"] }];
    expect(twinOf(d, 0, saved)).toEqual({ where: "salva", name: "Peito de segunda", id: "ficha-1" });
    expect(twinOf([{ ...d[0]!, keep: true }], 0, saved)).toBeNull();
  });

  it("diz o que impede de salvar e onde está", () => {
    const d = draft(SHEETS);
    expect(problemOf(d)).toBeNull();
    expect(problemOf([])?.text).toBe("Nenhuma ficha para salvar.");
    expect(problemOf([{ ...d[0]!, name: " " }])?.text).toBe("Dê um nome à 1ª ficha.");
    const [sheet] = d;
    const nameless = { ...sheet!, exercises: [sheet!.exercises[0]!, emptyExercise()] };
    expect(problemOf([nameless])).toEqual({ text: "Falta o nome do exercício 2 da ficha “Treino A”.", sheet: sheet!.key, exercise: nameless.exercises[1]!.key });
    expect(problemOf(changeExercise(d, sheet!.exercises[1]!.key, { reps: " / " }))?.text).toBe("Confira as repetições de “Crucifixo” (ex.: 10, 8-12 ou 30s).");
    expect(problemOf(Array.from({ length: 9 }, () => sheet!))?.text).toMatch(/até 8 fichas de uma vez/);
  });

  it("ficha nova usa a próxima letra livre", () => {
    expect(emptySheet(draft(SHEETS)).name).toBe("Treino C");
    expect(emptySheet([]).name).toBe("Treino A");
  });
});

describe("importação guardada no aparelho", () => {
  const state = { from: "texto", sheets: draft(SHEETS), loose: [], original: SHEETS, legibility: null, lines: 7, pages: 0 };
  const kept = (over: object) => JSON.stringify({ v: 1, at: 1_000, state, ...over });

  it("volta como estava, por até três dias", () => {
    expect(parseImportDraft(kept({}), 1_000 + 2 * 86_400_000)?.state).toEqual(state);
    expect(parseImportDraft(kept({}), 1_000 + 4 * 86_400_000)).toBeNull();
  });

  it("ignora o que está vazio, estragado ou é de outra versão", () => {
    for (const raw of [null, "", "{", "null", kept({ v: 2 }), kept({ state: { ...state, sheets: [] } }), kept({ state: null })]) expect(parseImportDraft(raw, 2_000)).toBeNull();
  });
});
