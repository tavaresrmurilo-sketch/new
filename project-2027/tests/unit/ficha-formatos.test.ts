import { describe, expect, it } from "vitest";
import { columnKind, readHeader, splitTitles } from "@/lib/training/sheet-columns";
import { layoutLines, layoutText, type Word } from "@/lib/training/sheet-layout";
import { headingOf, parseWorkoutText } from "@/lib/training/sheet-parser";
import { describeScheme } from "@/lib/training/set-scheme";

/** Cada exercício em uma linha: "nome · séries e cargas · descanso · observações". */
const read = (text: string) =>
  parseWorkoutText(text).sheets.map((s) => [s.name, ...s.exercises.map((e) => [e.name, describeScheme(e.scheme), e.restSeconds === null ? null : `${e.restSeconds} s`, e.notes || null].filter((x) => x !== null).join(" · "))]);

describe("formatos de ficha", () => {
  it("tabela com título nas colunas, em qualquer ordem", () => {
    expect(read("Treino A\nExercício | Séries | Repetições | Carga (kg) | Intervalo\nSupino reto | 4 | 10 | 30 | 90s\nTríceps corda | 3 | 12-15 | 25 | 1 min")).toEqual([["Treino A", "Supino reto · 4 × 10 · 30 kg · 90 s", "Tríceps corda · 3 × 12-15 · 25 kg · 60 s"]]);
    expect(read("Treino B\nCarga | Exercício | Descanso | Séries x Reps\n40 | Remada baixa | 60 | 3x12\n— | Barra fixa | 90 | 4x6")).toEqual([["Treino B", "Remada baixa · 3 × 12 · 40 kg · 60 s", "Barra fixa · 4 × 6 · 90 s"]]);
  });

  it("sinais que o PDF não sabe traduzir (letras de uma fonte própria) não atrapalham a tabela", () => {
    expect(read("Treino A\nExercícios | Séries | Rep. | CARGA \ue081KG\ue082\nPuxada supinada | 3 | 10\ue08812 | 40\nCadeira abdutora | 4 | 12 | 35\nTríceps coice | 2 | 8\ue08810 | 6")).toEqual([
      ["Treino A", "Puxada supinada · 3 × 10-12 · 40 kg", "Cadeira abdutora · 4 × 12 · 35 kg", "Tríceps coice · 2 × 8-10 · 6 kg"],
    ]);
  });

  it("um dado por linha e cartões de aplicativo", () => {
    expect(read("TREINO A - SUPERIORES\nExercício: Supino máquina\nSéries: 3\nRepetições: 12\nCarga: 35kg\nDescanso: 60s\nExercício: Prancha\nSéries: 3\nRepetições: 30 segundos\nCarga: -\nDescanso: 45s")).toEqual([
      ["Treino A", "Supino máquina · 3 × 12 · 35 kg · 60 s", "Prancha · 3 × 30s · 45 s"],
    ]);
    expect(read("Treino D\nGood morning\nSéries: 3 | Reps: 12 | Carga: 20 kg | Pausa: 60s\nAbdominal remador\nSéries: 3 | Reps: 20 | Carga: - | Pausa: 30s")).toEqual([["Treino D", "Good morning · 3 × 12 · 20 kg · 60 s", "Abdominal remador · 3 × 20 · 30 s"]]);
  });

  it("texto corrido de conversa, com marcadores e cargas por série", () => {
    expect(read("Treino A - Peito\n• Supino reto: 4x10 com 30kg, descansa 90s\n- Crucifixo 3x12/10/8 12/14/16kg\n3) Flexão 3 séries até a falha")).toEqual([["Treino A", "Supino reto · 4 × 10 · 30 kg · 90 s", "Crucifixo · 3 × 12/10/8 · 12/14/16 kg", "Flexão · 3 × falha"]]);
  });

  it("unidade na linha de baixo do número não vira segunda-feira", () => {
    expect(read("Treino A\nSupino reto 4x10 30kg descanso 60\nseg\nCrucifixo 3x10- 12 14\nkg")).toEqual([["Treino A", "Supino reto · 4 × 10 · 30 kg · 60 s", "Crucifixo · 3 × 10-12 · 14 kg"]]);
    expect(read("Seg\nSupino reto 4x10\nTer\nRemada curvada 4x10").map((s) => s[1])).toEqual(["Supino reto · 4 × 10", "Remada curvada · 4 × 10"]);
  });

  it("cada exercício guarda de que linhas saiu, e o que não foi entendido volta com a linha", () => {
    const { sheets, unrecognized } = parseWorkoutText("Academia Exemplo\nTreino A\nSupino reto\n4x10 30kg\nCrucifixo 3x12\nBeba bastante água hoje");
    expect(sheets[0]!.exercises.map((e) => [e.name, e.lines])).toEqual([
      ["Supino reto", [2, 3]],
      ["Crucifixo", [4]],
    ]);
    expect(unrecognized.map((u) => u.line)).toContain(5);
  });
});

describe("títulos das fichas", () => {
  it("reconhece letras, números, dias da semana e grupos musculares", () => {
    const of = (t: string) => {
      const h = headingOf(t);
      return h && [h.name, h.focus, h.weekdays];
    };
    expect(of("TREINO A - Peito e tríceps (seg e qui)")).toEqual(["Treino A", "Peito e tríceps", [1, 4]]);
    expect(of("Treino X - Teste")).toEqual(["Treino X", "Teste", []]);
    expect(of("Ficha 2: Costas")).toEqual(["Ficha 2", "Costas", []]);
    expect(of("Segunda-feira — Peito")).toEqual(["", "Peito", [1]]);
    expect(of("TREINO DE PERNAS")).toEqual(["", "PERNAS", []]);
  });

  it("não confunde com frases, séries e plurais", () => {
    for (const t of ["Séries: 3", "Treinos", "Fichas: A e B", "Treino a cada dois dias", "Série 1", "Supino reto 4x10", "Treino livre"]) expect(headingOf(t), t).toBeNull();
  });
});

describe("colunas da tabela", () => {
  it("entende os títulos comuns, abreviados ou com um erro de leitura", () => {
    expect(["Exercício", "Séries", "Rep.", "SxR", "Carga (kg)", "Intervalo", "Obs", "Descanco", "Repetiçõe"].map(columnKind)).toEqual(["nome", "series", "reps", "volume", "carga", "descanso", "obs", "descanso", "reps"]);
    expect(columnKind("Supino reto")).toBeNull();
  });

  it("só é cabeçalho quando as colunas fazem sentido juntas", () => {
    expect(readHeader(["Exercício", "Séries", "Reps", "Carga"])?.map((c) => c.kind)).toEqual(["nome", "series", "reps", "carga"]);
    expect(readHeader(["Supino reto", "4", "10", "30"])).toBeNull();
    expect(splitTitles("Exercício Séries Repetições Carga")?.map((c) => c.title)).toEqual(["Exercício", "Séries", "Repetições", "Carga"]);
  });
});

describe("linhas montadas a partir da posição das palavras na página", () => {
  const word = (text: string, x: number, y: number, size = 10): Word => ({ text, x0: x, x1: x + text.length * size * 0.5, y, size });
  const page = (words: Word[]) => [{ width: 600, height: 800, words }];

  it("junta o que está na mesma altura e separa as colunas", () => {
    const words = [word("30kg", 400, 100), word("Supino", 50, 100), word("reto", 84, 101), word("4x10", 250, 99), word("Crucifixo", 50, 120), word("3x12", 250, 120), word("12kg", 400, 120)];
    expect(layoutText(page(words))).toBe("Supino reto | 4x10 | 30kg\nCrucifixo | 3x12 | 12kg");
  });

  it("célula que quebrou em duas linhas no celular: “120” em cima de “seg”, “10-” em cima de “12”", () => {
    const head = ["Exercício", "Séries", "Reps", "Carga", "Desc."].map((t, i) => word(t, 40 + i * 100, 50));
    const rows = [
      [word("Remada", 40, 90), word("baixa", 76, 90), word("4", 140, 90), word("20", 240, 90), word("6", 340, 90), word("kg", 350, 90), word("120", 440, 84), word("seg", 440, 96)],
      [word("Levantamento", 40, 114), word("terra", 40, 126), word("5", 140, 120), word("10-", 240, 114), word("12", 240, 126), word("12", 340, 120), word("kg", 356, 120), word("45", 440, 114), word("seg", 440, 126)],
      [word("Puxada", 40, 150), word("alta", 76, 150), word("4", 140, 150), word("15", 240, 150), word("22,5", 340, 144), word("kg", 340, 156), word("30", 440, 144), word("seg", 440, 156)],
    ];
    expect(layoutText(page([...head, ...rows.flat()]))).toBe(
      ["Exercício | Séries | Reps | Carga | Desc.", "Remada baixa | 4 | 20 | 6 kg | 120 seg", "Levantamento terra | 5 | 10-12 | 12 kg | 45 seg", "Puxada alta | 4 | 15 | 22,5 kg | 30 seg"].join("\n"),
    );
  });

  it("texto que quebrou na margem de uma conversa volta para a linha de cima", () => {
    /** Uma linha com as palavras lado a lado, a partir de `x`. */
    const line = (text: string, y: number, x = 40) => {
      let at = x;
      return text.split(" ").map((t) => {
        const w = word(t, at, y);
        at = w.x1 + 3;
        return w;
      });
    };
    const text = layoutText(
      page([
        ...line("Treino A - Costas", 40),
        ...line("Remada articulada pegada", 56),
        ...line("neutra 4x10 90s", 72),
        ...line("Supino reto 5x10 60kg desc", 88),
        ...line("120 seg", 104),
        ...line("Rosca direta 3x12 30kg", 120),
        ...line("Pulldown 3x15 20kg desc 60", 136),
        ...line("seg", 152),
        ...line("Afundo 3x12", 168),
      ]),
    );
    expect(text.split("\n")).toEqual(["Treino A - Costas", "Remada articulada pegada neutra 4x10 90s", "Supino reto 5x10 60kg desc 120 seg", "Rosca direta 3x12 30kg", "Pulldown 3x15 20kg desc 60 seg", "Afundo 3x12"]);
  });

  it("nome numa linha e números na outra continuam separados, mesmo com linhas compridas", () => {
    const text = layoutText(page([word("Desenvolvimento", 40, 40), word("4x10 30kg descanso 60s", 40, 56), word("Agachamento", 40, 72), word("4x12 50kg descanso 90s", 40, 88)]));
    expect(text.split("\n")).toHaveLength(4);
    expect(read(text)[0]!.slice(1)).toEqual(["Desenvolvimento · 4 × 10 · 30 kg · 60 s", "Agachamento · 4 × 12 · 50 kg · 90 s"]);
  });

  it("letra de largura fixa: o espaço largo entre as palavras não separa colunas", () => {
    /** Cada letra ocupa 6 pontos; o espaço também. */
    const mono = (text: string, y: number) =>
      [...text.matchAll(/\S+/g)].map((m) => ({ text: m[0], x0: 40 + m.index * 6 + 1, x1: 40 + (m.index + m[0].length) * 6 - 1, y, size: 10 }));
    expect(layoutText(page([...mono("Elevação lateral 4x10", 40), ...mono("Remada curvada barra 3x12", 60), ...mono("Desenvolvimento militar 4x8", 80), ...mono("Rosca direta barra 3x10", 100), ...mono("Tríceps corda polia 3x15", 120)]))).toBe(
      ["Elevação lateral 4x10", "Remada curvada barra 3x12", "Desenvolvimento militar 4x8", "Rosca direta barra 3x10", "Tríceps corda polia 3x15"].join("\n"),
    );
  });

  it("cada linha guarda as palavras e a página de onde veio", () => {
    const lines = layoutLines([...page([word("Supino", 50, 100)]), ...page([word("Remada", 50, 100)])]);
    expect(lines.map((l) => [l.text, l.page, l.words.length])).toEqual([
      ["Supino", 0, 1],
      ["Remada", 1, 1],
    ]);
  });
});
