import { describe, expect, it } from "vitest";
import type { TextLine, Word } from "@/lib/training/sheet-layout";
import { parseWorkoutText } from "@/lib/training/sheet-parser";
import { exerciseKey, repeatsIn, reviewReading, sameSheet, unusual } from "@/lib/training/sheet-review";
import { fixWord, nearWord, sheetVocabulary } from "@/lib/training/sheet-words";

const vocabulary = sheetVocabulary(["Supino reto com barra", "Remada curvada", "Tríceps corda", "Cadeira extensora", "Puxada frontal"]);

/** Linhas como o leitor de imagem devolve: "texto@certeza", uma palavra por espaço. */
function lines(...rows: string[]): TextLine[] {
  return rows.map((row, i) => {
    let x = 40;
    const words = row.split(" ").map((w): Word => {
      const [text, sure] = w.split("@");
      const word = { text: text!, x0: x, x1: x + text!.length * 12, y: 100 + i * 40, size: 24, confidence: sure ? Number(sure) : 96 };
      x = word.x1 + 12;
      return word;
    });
    return { text: words.map((w) => w.text).join(" "), words, page: 0 };
  });
}
const review = (read: TextLine[]) => reviewReading(parseWorkoutText(read.map((l) => l.text).join("\n")), read, vocabulary)[0]!.exercises;

describe("o que precisa ser conferido numa ficha lida de uma foto", () => {
  it("leitura nítida não gera dúvida", () => {
    const [a, b] = review(lines("Treino A", "Supino reto 4x10 30kg", "Remada curvada 3x12 40kg"));
    expect(a!.doubts).toEqual([]);
    expect(b!.doubts).toEqual([]);
  });

  it("número pouco nítido vira dúvida no campo certo, com o lugar dele na foto", () => {
    const [a, b, c] = review(lines("Treino A", "Supino reto 4x10@55 30kg", "Remada curvada 3x12 40kg@61", "Tríceps corda 3x15 25kg 45s@70"));
    expect(a!.doubts).toMatchObject([{ field: "series", text: "“4x10” não ficou nítido." }]);
    expect(b!.doubts).toMatchObject([{ field: "carga", text: "“40kg” não ficou nítido." }]);
    expect(c!.doubts).toMatchObject([{ field: "descanso", text: "“45s” não ficou nítido." }]);
    const spot = a!.doubts[0]!.spot!;
    expect(spot.x0).toBeGreaterThan(a!.strip!.x0);
    expect(spot.x1).toBeLessThan(a!.strip!.x1);
    expect(a!.strip).toMatchObject({ page: 0, size: 24 });
  });

  it("nome parecido com um exercício conhecido sugere a grafia, sem trocar sozinho", () => {
    const [a] = review(lines("Treino A", "Remada curvata 3x12 40kg", "Supino reto 4x10 30kg"));
    expect(a!.name).toBe("Remada curvata");
    expect(a!.doubts).toMatchObject([{ field: "nome", text: "“curvata” pode ser “curvada”." }]);
  });

  it("um valor que sumiu só de um exercício é apontado; exercício de peso do corpo, não", () => {
    const read = review(lines("Treino A", "Supino reto 4x10 30kg", "Remada curvada 3x12 40kg", "Cadeira extensora 3x12", "Tríceps corda 3x15 25kg", "Barra fixa 3x8"));
    expect(read.map((e) => e.doubts.map((d) => d.text))).toEqual([[], [], ["Nenhuma carga foi lida: confira na ficha."], [], []]);
  });

  it("texto colado não é julgado pela nitidez, só pelo que está escrito", () => {
    const [a, b] = reviewReading(parseWorkoutText("Treino A\nSupino reto 4x10 30kg\nCadeira extensora 3x12"), null, vocabulary)[0]!.exercises;
    expect([a!.doubts, b!.doubts, a!.strip, b!.strip]).toEqual([[], [], null, null]);
  });

  it("valores fora do comum são apontados, sem serem mudados", () => {
    const of = (text: string) => unusual(parseWorkoutText(text).sheets[0]!.exercises[0]!).map((d) => d.text);
    expect(of("Rosca direta 3x12 300kg")).toEqual(["Carga de 300 kg é fora do comum para este exercício."]);
    expect(of("Leg press 4x10 300kg")).toEqual([]);
    expect(of("Supino com halteres 4x10 80kg")).toEqual(["80 kg em cada halter é fora do comum."]);
    expect(of("Supino reto 4x10 30kg descanso 5s")).toEqual(["Descanso de 5 s é muito curto."]);
    expect(of("Supino reto 4x10 30kg descanso 450s")).toEqual(["Descanso de 7 min 30 s é muito longo."]);
    expect(of("Supino reto 12x10 30kg")).toEqual(["12 séries é mais que o comum."]);
  });
});

describe("exercícios e fichas repetidos", () => {
  it("reconhece o mesmo exercício escrito de outro jeito e não confunde os parecidos", () => {
    expect(exerciseKey("Rosca direta c/ barra")).toBe(exerciseKey("ROSCA DIRETA COM BARRA"));
    expect(repeatsIn(["Supino reto", "Supino inclinado", "Tríceps corda", "supino  réto", "Tríceps testa"])).toEqual([null, null, null, 0, null]);
  });

  it("aponta fichas com os mesmos exercícios, mas não as que dividem um ou outro", () => {
    const a = ["Supino reto", "Crucifixo", "Tríceps corda", "Tríceps testa", "Flexão"];
    expect(sameSheet(a, [...a].reverse())).toBe(true);
    expect(sameSheet(a, a.slice(0, 4))).toBe(true);
    expect(sameSheet(a, ["Supino reto", "Puxada", "Remada", "Rosca direta", "Rosca martelo"])).toBe(false);
    expect(sameSheet(["Prancha"], ["Prancha"])).toBe(false);
    // Ficha curta em que uma das leituras perdeu uma linha: ainda é a mesma.
    expect(sameSheet(["Supino reto", "Tríceps corda", "Rosca direta", "Voador"], ["Rosca direta", "Supino reto", "Tríceps corda"])).toBe(true);
    expect(sameSheet(["Supino reto", "Tríceps corda", "Rosca direta", "Voador"], ["Rosca direta", "Supino reto", "Leg press"])).toBe(false);
    expect(sameSheet(["Supino reto", "Tríceps corda", "Rosca direta"], ["Rosca direta", "Supino reto"])).toBe(false);
  });
});

describe("vocabulário de exercícios usado para ler fotos", () => {
  it("conserta só o que a leitura trocou por letras parecidas", () => {
    // Letras de desenho igual ("rn" e "m") e palavras coladas: sempre. Uma letra diferente: só na dúvida.
    expect(fixWord("Rernada", 95, vocabulary)).toBe("Remada");
    expect(fixWord("Supinoreto", 95, vocabulary)).toBe("Supino reto");
    expect(fixWord("Extensara", 50, vocabulary)).toBe("Extensora");
    expect(fixWord("Extensara", 95, vocabulary)).toBe("Extensara");
    expect(fixWord("CURVADO", 50, vocabulary)).toBe("CURVADO");
    expect(fixWord("Marinheiro", 50, vocabulary)).toBe("Marinheiro");
  });

  it("sugere a palavra conhecida mais próxima", () => {
    expect(nearWord("extensora", vocabulary)).toBeNull();
    expect(nearWord("extensara", vocabulary)).toBe("extensora");
    expect(nearWord("marinheiro", vocabulary)).toBeNull();
  });
});
