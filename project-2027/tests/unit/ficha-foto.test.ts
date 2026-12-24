import { describe, expect, it } from "vitest";
import { cleanPage, letterSize, quarterTurn, reduced, rotate, sidewaysness, skewOf, unreadInk, type Gray } from "@/lib/client/image-clean";
import { fixNumbers, wordsFromOcr, type OcrBlock } from "@/lib/client/ocr-words";
import { readingScale, readPage, toPgm } from "@/lib/client/read-page";
import { layoutLines } from "@/lib/training/sheet-layout";
import { sheetVocabulary } from "@/lib/training/sheet-words";

const vocabulary = sheetVocabulary(["Supino reto", "Remada curvada"]);

/** Página com linhas de "texto" (blocos escuros separados por espaços), para testar sem o leitor. */
function page(width: number, height: number, { paper = 240, ink = 30 } = {}): Gray {
  const data = new Uint8Array(width * height).fill(paper);
  let seed = 7;
  const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let y = 60; y + 18 < height - 40; y += 44) {
    // Palavras de 3 a 9 letras; a última de cada linha termina num lugar diferente.
    for (let x = 50, left = 3 + random(7); x + 9 < width - 50 - random(120); x += left === 0 ? 26 : 13, left = left === 0 ? 3 + random(7) : left - 1) {
      if (left === 0) continue;
      const tall = random(3) === 0 ? 0 : 5;
      for (let dy = tall; dy < 18; dy++) for (let dx = 0; dx < 8; dx++) if (dx < 3 || (dx > 4 && random(4) > 0) || dy > 15) data[(y + dy) * width + x + dx] = ink;
    }
  }
  return { data, width, height };
}
const mean = (g: Gray, x0: number, y0: number, x1: number, y1: number) => {
  let sum = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += g.data[y * g.width + x]!;
  return sum / ((x1 - x0) * (y1 - y0));
};

describe("foto da ficha preparada no aparelho", () => {
  it("mede a inclinação da folha e a endireita", () => {
    const tilted = rotate(page(700, 900), 4);
    const skew = skewOf(tilted);
    expect(Math.abs(Math.abs(skew) - 4)).toBeLessThan(0.6);
    expect(Math.abs(skewOf(rotate(tilted, skew)))).toBeLessThan(0.6);
  });

  it("percebe a foto deitada", () => {
    const upright = page(700, 900);
    expect(sidewaysness(upright)).toBeLessThan(1);
    expect(sidewaysness(quarterTurn(upright, 1))).toBeGreaterThan(1);
  });

  it("vira a imagem em quartos de volta sem perder nenhum ponto", () => {
    const small: Gray = { data: Uint8Array.from([1, 2, 3, 4, 5, 6]), width: 3, height: 2 };
    const turned = quarterTurn(small, 1);
    expect([turned.width, turned.height]).toEqual([2, 3]);
    expect([...turned.data].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...quarterTurn(quarterTurn(small, 1), 3).data]).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...quarterTurn(quarterTurn(small, 2), 2).data]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("tira a sombra: o papel fica branco e a letra continua escura", () => {
    const shaded = page(700, 900);
    for (let y = 0; y < 900; y++) for (let x = 0; x < 700; x++) shaded.data[y * 700 + x] = Math.round(shaded.data[y * 700 + x]! * (1 - 0.55 * (x / 700)));
    const clean = cleanPage(shaded);
    // Entre duas linhas de texto, no lado claro e no escuro da foto.
    expect(mean(clean, 60, 84, 120, 100)).toBeGreaterThan(225);
    expect(mean(clean, 580, 84, 640, 100)).toBeGreaterThan(225);
    expect(mean(clean, 50, 62, 53, 76)).toBeLessThan(120);
  });

  it("tela escura (letra clara) vira papel branco com letra escura", () => {
    const clean = cleanPage(page(700, 900, { paper: 18, ink: 235 }));
    expect(mean(clean, 60, 84, 120, 100)).toBeGreaterThan(225);
    expect(mean(clean, 50, 62, 53, 76)).toBeLessThan(120);
  });

  it("captura de tela com letra grande: mede as letras, reduz a imagem e não apaga as hastes delas", () => {
    const small = page(700, 900);
    // A mesma página três vezes maior, como a tela de um celular.
    const large: Gray = { data: new Uint8Array(2100 * 2700), width: 2100, height: 2700 };
    for (let y = 0; y < 2700; y++) for (let x = 0; x < 2100; x++) large.data[y * 2100 + x] = small.data[Math.floor(y / 3) * 700 + Math.floor(x / 3)]!;
    const size = letterSize(large);
    expect(size).toBeGreaterThan(36);
    expect(size).toBeLessThan(60);
    expect(letterSize(small)).toBeLessThan(22);
    expect(letterSize({ data: new Uint8Array(400 * 400).fill(255), width: 400, height: 400 })).toBe(0);
    const less = reduced(large, 1 / 3);
    expect([less.width, less.height]).toEqual([700, 900]);
    expect(Math.abs(mean(less, 0, 0, 700, 900) - mean(small, 0, 0, 700, 900))).toBeLessThan(2);
    // A primeira letra da página: a haste, de 54 pontos de altura, continua lá.
    expect(mean(cleanPage(large, size), 152, 200, 157, 228)).toBeLessThan(120);
  });

  it("acha o número que o leitor pulou, e não a sobra de uma palavra já lida", () => {
    const blank: Gray = { data: new Uint8Array(600 * 300).fill(255), width: 600, height: 300 };
    const draw = (x: number, y: number) => {
      for (let dy = 0; dy < 20; dy++) for (let dx = 0; dx < 10; dx++) if (dx < 3 || dy < 3 || dy > 16) blank.data[(y + dy) * 600 + x + dx] = 0;
    };
    for (const x of [40, 54, 68, 300, 314]) draw(x, 100);
    const word = { x0: 40, x1: 78, y0: 100, y1: 120 };
    expect(unreadInk(blank, [word], 20).map((b) => [Math.round(b.x0 / 10), Math.round(b.x1 / 10)])).toEqual([[30, 32]]);
    // O leitor marcou só as duas primeiras letras da palavra: a terceira é sobra dela.
    expect(unreadInk(blank, [{ ...word, x1: 64 }, { x0: 298, x1: 326, y0: 100, y1: 120 }], 20)).toEqual([]);
  });

  it("nunca pede ao aparelho uma imagem grande demais, nem amplia sem necessidade", () => {
    expect(readingScale(4032, 3024)).toBeLessThan(1);
    expect(readingScale(400, 700)).toBeGreaterThan(1);
    expect(readingScale(400, 700)).toBeLessThanOrEqual(2);
  });

  it("entrega a imagem ao leitor num formato que ele abre", () => {
    const pgm = toPgm({ data: Uint8Array.from([0, 128, 255, 7]), width: 2, height: 2 });
    expect(new TextDecoder("latin1").decode(pgm.subarray(0, 11))).toBe("P5\n2 2\n255\n");
    expect([...pgm.subarray(-4)]).toEqual([0, 128, 255, 7]);
  });
});

/** Resposta do leitor de imagem: linhas de palavras "texto@certeza". */
function blocks(...rows: string[]): OcrBlock[] {
  return rows.map((row, i) => {
    let x = 40;
    const top = 40 + i * 60;
    const words = row.split(" ").map((w) => {
      const [text, sure] = w.split("@");
      const box = { x0: x, y0: top, x1: x + text!.length * 14, y1: top + 28 };
      x = box.x1 + 14;
      return { text: text!, confidence: sure ? Number(sure) : 95, bbox: box };
    });
    const line = { text: row, words, bbox: { x0: 40, y0: top, x1: x, y1: top + 28 }, baseline: { x0: 40, y0: top + 24, x1: x, y1: top + 24, has_baseline: true }, rowAttributes: { ascenders: 6, descenders: 6, rowHeight: 28 } };
    return { paragraphs: [{ lines: [line] }] } as unknown as OcrBlock;
  });
}
const read = (...rows: string[]) => layoutLines([wordsFromOcr(blocks(...rows), 1000, 1400, vocabulary)]).map((l) => l.text);

describe("texto que saiu do leitor de imagem", () => {
  it("conserta números lidos como letras", () => {
    expect(fixNumbers("4xl0")).toBe("4x10");
    expect(fixNumbers("3xI2")).toBe("3x12");
    expect(fixNumbers("2Okg")).toBe("20kg");
    expect(fixNumbers("imin")).toBe("1min");
    expect(fixNumbers("Supino")).toBe("Supino");
  });

  it("“45s” costuma sair como “455”: volta a ser segundos", () => {
    expect(read("Supino reto 4x10 30kg 455", "Remada curvada 3x12 40kg 60s", "Remada curvada 3x12 45kg 90s")[0]).toBe("Supino reto 4x10 30kg 45s");
  });

  it("faixa sem o traço (“810”) volta a ser faixa, mas com dúvida", () => {
    const words = wordsFromOcr(blocks("Supino reto 3 810 30kg"), 1000, 1400, vocabulary).words;
    expect(words.find((w) => w.text === "8-10")?.confidence).toBeLessThan(80);
    expect(fixNumbers("Kkg9")).toBe("kg");
  });

  it("o valor que quebrou em duas linhas dentro da célula fica na altura em que está na foto", () => {
    const [row] = blocks("Remada curvada 4 20 120");
    const words = row!.paragraphs[0]!.lines[0]!.words;
    // "120" está meia linha acima, com "seg" embaixo.
    Object.assign(words.at(-1)!.bbox, { y0: words[0]!.bbox.y0 - 14, y1: words[0]!.bbox.y1 - 18 });
    const placed = wordsFromOcr([row!], 1000, 1400, vocabulary).words;
    expect(placed.at(-1)!.y).toBeLessThan(placed[0]!.y - 10);
    expect(Math.abs(placed[1]!.y - placed[0]!.y)).toBeLessThan(2);
  });

  it("olha de perto o que foi pulado e completa a linha", async () => {
    const photo = page(700, 900);
    // Um número sozinho à direita, que a primeira leitura não viu.
    for (let y = 58; y < 78; y++) for (let x = 672; x < 684; x++) if (x < 675 || y < 61 || y > 74) photo.data[y * 700 + x] = 30;
    let looks = 0;
    const result = await readPage(
      photo,
      async (image) => {
        looks++;
        if (looks === 1) return [{ paragraphs: [{ lines: [{ baseline: { x0: 40, y0: 78, x1: 650, y1: 78 }, bbox: { x0: 40, y0: 0, x1: 650, y1: 900 }, rowAttributes: { rowHeight: 24 }, words: [{ text: "Supino", confidence: 96, bbox: { x0: 40, y0: 0, x1: 650, y1: 900 } }] }] }] }];
        const box = { x0: 40, y0: 36, x1: image.width - 40, y1: image.height - 36 };
        return [{ paragraphs: [{ lines: [{ baseline: box, bbox: box, rowAttributes: { rowHeight: 50 }, words: [{ text: "12", confidence: 95, bbox: box }] }] }] }];
      },
      vocabulary,
    );
    expect(looks).toBe(2);
    expect(result.words.map((w) => w.text)).toEqual(["Supino", "12"]);
  });

  describe("nome comprido que quebrou em duas linhas dentro da célula", () => {
    /** Folha com texto em cima e, embaixo, uma célula de duas linhas com o número na altura do meio. */
    function sheet(): Gray {
      const g = page(700, 900);
      g.data.fill(240, 500 * 700);
      for (const [x0, x1, y] of [[50, 250, 560], [50, 190, 586], [400, 440, 573]] as const)
        for (let x = x0; x + 9 < x1; x += 13) for (let dy = 0; dy < 18; dy++) for (let dx = 0; dx < 8; dx++) if (dx < 3 || dy > 15) g.data[(y + dy) * 700 + x + dx] = 30;
      return g;
    }
    /** Linhas de tinta de uma imagem, de cima para baixo. */
    function inkLines({ data, width, height }: Gray) {
      const out: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
      for (let y = 0; y < height; y++) {
        const dark = Array.from({ length: width }, (_, x) => x).filter((x) => data[y * width + x]! < 120);
        const last = out.at(-1);
        if (dark.length === 0) continue;
        if (last && y - last.y1 <= 2) Object.assign(last, { x0: Math.min(last.x0, dark[0]!), x1: Math.max(last.x1, dark.at(-1)! + 1), y1: y + 1 });
        else out.push({ x0: dark[0]!, x1: dark.at(-1)! + 1, y0: y, y1: y + 1 });
      }
      return out;
    }
    const lineAt = (box: { x0: number; x1: number; y0: number; y1: number }, text: string, confidence: number) => {
      const each = (box.x1 - box.x0) / text.length;
      let at = 0;
      const words = text.split(" ").map((w) => ({ text: w, confidence, bbox: { ...box, x0: box.x0 + each * at, x1: box.x0 + each * ((at += w.length + 1) - 1) } }));
      return { baseline: { ...box, y0: box.y1 }, bbox: box, rowAttributes: { rowHeight: 1.3 * (box.y1 - box.y0) }, words };
    };
    const readings = async (second: [string, string], confidence: number, first = 0) => {
      const sizes: number[] = [];
      const result = await readPage(
        sheet(),
        async (image) => {
          sizes.push(image.height);
          const lines = inkLines(image);
          if (sizes.length > 1) return [{ paragraphs: [{ lines: lines.map((box, i) => lineAt(box, second[i] ?? "4x10", confidence)) }] }];
          // A primeira leitura junta as duas linhas numa palavra só, com o dobro da altura.
          const top = lines.filter((l) => l.y0 < 500).map((box) => lineAt(box, "texto", 95));
          const wrapped = lineAt({ x0: 50, x1: 250, y0: 560, y1: 604 }, "Soodmaleas", first);
          wrapped.words.push({ text: "4x10", confidence: 95, bbox: { x0: 400, x1: 440, y0: 573, y1: 591 } });
          return [{ paragraphs: [{ lines: [...top, wrapped] }] }];
        },
        vocabulary,
      );
      return { looks: sizes.length, words: result.words.filter((w) => w.y > 500) };
    };

    it("a célula é lida sozinha e as duas linhas entram no lugar da palavra sem sentido", async () => {
      const { looks, words } = await readings(["Supino inclinado", "com halteres"], 94);
      expect(looks).toBe(2);
      expect(words.map((w) => w.text).sort()).toEqual(["4x10", "Supino", "com", "halteres", "inclinado"]);
      const at = (text: string) => words.find((w) => w.text === text)!;
      expect(at("com").y - at("Supino").y).toBeGreaterThan(15);
      expect(at("com").y - at("Supino").y).toBeLessThan(40);
      expect(Math.abs(at("Supino").x0 - 50)).toBeLessThan(12);
      expect(at("4x10").x0).toBeGreaterThan(380);
    });

    it("se de perto a leitura é pior, fica a primeira, ainda marcada como duvidosa", async () => {
      const { words } = await readings(["Sxxqno", "cqm"], 12, 40);
      expect(words.map((w) => w.text).sort()).toEqual(["4x10", "Soodmaleas"]);
      expect(words.find((w) => w.text === "Soodmaleas")!.confidence).toBeLessThan(50);
    });
  });

  it("a primeira palavra esticada até a linha de baixo fica na altura da vizinha", () => {
    const [row] = blocks("Elevação pélvica 4 12 60");
    const [first, second] = row!.paragraphs[0]!.lines[0]!.words;
    // O nome começa meia linha acima dos números, e a caixa da primeira palavra desce até eles.
    Object.assign(first!.bbox, { y0: first!.bbox.y0 - 8 });
    Object.assign(second!.bbox, { y0: second!.bbox.y0 - 8, y1: second!.bbox.y1 - 14 });
    const placed = wordsFromOcr([row!], 1000, 1400, vocabulary).words;
    expect(Math.abs(placed[0]!.y - placed[1]!.y)).toBeLessThan(2);
    expect(placed[0]!.y).toBeLessThan(placed[2]!.y - 10);
  });

  it("linhas numeradas: o número encostado no nome não faz parte dele", () => {
    expect(read("1 Supino reto 4x10 30kg", "2 Remada curvada 3x12 40kg", "3 Supino reto 3x15 45kg")).toEqual(["Supino reto 4x10 30kg", "Remada curvada 3x12 40kg", "Supino reto 3x15 45kg"]);
    // Fora de ordem, ou sempre o mesmo, é a quantidade de séries: nada é tirado.
    expect(read("4 Supino reto 30kg", "3 Remada curvada 40kg", "3 Supino reto 45kg")[0]).toBe("4 Supino reto 30kg");
    expect(read("1 Supino reto 30kg", "1 Remada curvada 40kg", "1 Supino reto 45kg")[0]).toBe("1 Supino reto 30kg");
  });

  it("junta as palavras de cada linha, na ordem da página", () => {
    expect(read("Treino A", "Supino reto 4x10 30kg", "Rernada curvada 3x12 40kg")).toEqual(["Treino A", "Supino reto 4x10 30kg", "Remada curvada 3x12 40kg"]);
  });

  it("lê a página inteira e diz a nitidez, com as palavras no lugar delas na foto", async () => {
    const result = await readPage(page(700, 900), async () => blocks("Supino@90 reto@90 4x10@90 30kg@90", "Remada@90 curvada@90 3x12@90 40kg@90"), vocabulary);
    expect(layoutLines([result]).map((l) => l.text)).toEqual(["Supino reto 4x10 30kg", "Remada curvada 3x12 40kg"]);
    expect(result.legibility).toBeGreaterThan(80);
    expect(result.words.every((w) => w.x0 >= 0 && w.x1 <= result.width && w.y <= result.height)).toBe(true);
  });
});
