import type { PageWords } from "@/lib/training/sheet-layout";
import type { Vocabulary } from "@/lib/training/sheet-words";
import { cleanPage, enlarged, letterSize, quarterTurn, reduced, rotate, sidewaysness, skewOf, unreadInk, wholeCell, type Box, type Gray } from "./image-clean";
import { fixNumbers, SECONDS_AS_DIGIT, wordsFromOcr, type OcrBlock } from "./ocr-words";

/** Reconhecimento de texto de uma imagem em cinza (o Tesseract, no aparelho). */
export type Recognize = (image: Gray) => Promise<OcrBlock[]>;

/**
 * Página lida de uma imagem. `legibility` (0 a 100) é a certeza média do leitor: abaixo de 70, a foto está
 * difícil. `photo` é a imagem já de pé e reta, nas mesmas medidas das palavras.
 */
export type ReadPage = PageWords & { legibility: number; photo: Gray };

/** Abaixo desta certeza, um número é olhado de novo, ampliado. */
const DOUBTFUL = 88;
/** Mais que isto numa página não são dúvidas isoladas: a foto é que está ruim. */
const MOST_DOUBTS = 60;
/** Letras maiores que isto (em pontos) atrapalham o leitor em vez de ajudar: a imagem é reduzida até `BEST_LETTERS`. */
const LARGE_LETTERS = 30;
const BEST_LETTERS = 23;

const wordsIn = (blocks: OcrBlock[]) => blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));

/** Certeza média das palavras de verdade (duas letras ou mais, ou números), pelo tamanho de cada uma. */
function legibilityOf(blocks: OcrBlock[]): number {
  let total = 0;
  let letters = 0;
  for (const w of wordsIn(blocks)) {
    const n = (w.text.match(/[\p{L}\d]/gu) ?? []).length;
    if (n < 2 && !/\d/.test(w.text)) continue;
    total += w.confidence * n;
    letters += n;
  }
  return letters === 0 ? 0 : total / letters;
}

const plain = (text: string) => fixNumbers(text.trim()).toLowerCase().replace(/[\s.]+$/g, "").replace(/\s+/g, "");
/** Valor de ficha bem formado: "12", "8-10", "3x12", "22,5kg", "45s", "1min30", "1'30", "01:30" ou o começo de "10-12", quebrado em "10-". */
const WELL_FORMED = /^(?:\d{1,3}(?:[.,]\d{1,2})?|\d{1,2}(?:[-/a]\d{1,2})+|\d{1,2}x\d{1,2}(?:[-/a]\d{1,2})*)(?:kg|s|seg|min|"|')?$|^\d{1,2}(?:min|:|')\d{1,2}(?:s|"|'')?$|^\d{1,2}-$/;
/** Número trocado por letra ou sinal, mesmo que o leitor tenha certeza: "amin" é "2min" e "?" sozinho é um algarismo. */
const MISREAD_NUMBER = /^(?:\p{L}{1,2}(?:min|seg)|\?)$/iu;
/** Certeza mínima, de perto, para trocar uma palavra que não era número ou aceitar um trecho que não tinha sido lido. */
const CLEAR = 80;
/** Mais trechos sem leitura que isto não são números pulados: é desenho, carimbo ou sujeira. */
const MOST_UNREAD = 16;

/** Palavra com mais que isto, em alturas de letra: são duas linhas de uma célula, lidas como uma só. */
const STACKED = 2.3;
/** Vão entre duas palavras, em alturas de letra, a partir do qual são duas células da tabela. */
const CELL_GAP = 1.5;

/**
 * Um nome comprido numa coluna estreita quebra em duas linhas, com os números da tabela na altura do meio:
 * o leitor junta as duas numa palavra sem sentido, com o dobro da altura, e erra também os números dali.
 * As células dessa linha são lidas de novo, cada uma sozinha, e entram no lugar. Muda `blocks`.
 */
async function splitCells(page: Gray, blocks: OcrBlock[], recognize: Recognize, letters: number): Promise<void> {
  if (letters === 0) return;
  const tall = (w: { bbox: Box }) => w.bbox.y1 - w.bbox.y0;
  const stacked = (w: { bbox: Box }) => tall(w) > STACKED * letters;
  const lines = blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  type Words = (typeof lines)[number]["words"];
  const cells: Array<{ box: Box; from: Words }> = [];
  for (const line of lines) {
    // Num título em letra grande, todas as palavras são altas (e bem lidas).
    const mixed = line.words.some((w) => /[\p{L}\d]/u.test(w.text) && tall(w) < 1.9 * letters);
    if (!line.words.some((w) => stacked(w) && (mixed || w.confidence < 60))) continue;
    const groups: Array<typeof line.words> = [];
    for (const w of [...line.words].sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
      const last = groups.at(-1);
      if (last && w.bbox.x0 - Math.max(...last.map((o) => o.bbox.x1)) < CELL_GAP * letters) last.push(w);
      else groups.push([w]);
    }
    for (const words of groups) {
      if (!words.some((w) => stacked(w) || w.confidence < DOUBTFUL)) continue;
      const box = { x0: Math.min(...words.map((w) => w.bbox.x0)), x1: Math.max(...words.map((w) => w.bbox.x1)), y0: Math.min(...words.map((w) => w.bbox.y0)), y1: Math.max(...words.map((w) => w.bbox.y1)) };
      let cell = wholeCell(page, box, CELL_GAP * letters);
      let from = words;
      // Duas linhas embaralhadas podem dividir a mesma célula: vira um trecho só.
      for (let i = cells.length - 1; i >= 0; i--) {
        const { box: o, from: others } = cells[i]!;
        if (Math.min(o.x1, cell.x1) - Math.max(o.x0, cell.x0) < 0.5 * Math.min(o.x1 - o.x0, cell.x1 - cell.x0) || Math.min(o.y1, cell.y1) <= Math.max(o.y0, cell.y0)) continue;
        cell = { x0: Math.min(o.x0, cell.x0), x1: Math.max(o.x1, cell.x1), y0: Math.min(o.y0, cell.y0), y1: Math.max(o.y1, cell.y1) };
        from = [...from, ...others];
        cells.splice(i, 1);
      }
      cells.push({ box: cell, from });
    }
  }
  if (cells.length === 0 || cells.length > MOST_DOUBTS) return;
  const { image, rows } = enlarged(page, cells.map((c) => c.box), letters);
  const seen = (await recognize(image)).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  const count = (words: Array<{ text: string }>) => words.reduce((t, w) => t + (w.text.match(/[\p{L}\d]/gu) ?? []).length, 0);
  const added: typeof lines = [];
  for (const [i, { box: cell, from: source }] of cells.entries()) {
    const { y0, y1, scale, left, from } = rows[i]!;
    const back = (b: Box): Box => ({ x0: from.x + (b.x0 - left) / scale, x1: from.x + (b.x1 - left) / scale, y0: from.y + (b.y0 - y0) / scale, y1: from.y + (b.y1 - y0) / scale });
    const inside = (w: { bbox: Box }) => {
      const [x, y] = [(w.bbox.x0 + w.bbox.x1) / 2, (w.bbox.y0 + w.bbox.y1) / 2];
      return x >= cell.x0 && x <= cell.x1 && y >= cell.y0 && y <= cell.y1;
    };
    // Um sinal sozinho, mais alto que as letras, é o canto da moldura da tabela, e não um "L".
    const frame = (l: (typeof seen)[number]) => l.words.length === 1 && l.words[0]!.text.length === 1 && l.words[0]!.bbox.y1 - l.words[0]!.bbox.y0 > 1.3 * letters * scale;
    const own = seen.filter((l) => (l.bbox.y0 + l.bbox.y1) / 2 >= y0 && (l.bbox.y0 + l.bbox.y1) / 2 <= y1 && !frame(l));
    const old = lines.flatMap((l) => l.words).filter((w) => source.includes(w) || inside(w));
    const sure = (words: Words) => legibilityOf([{ paragraphs: [{ lines: [{ baseline: cell, bbox: cell, rowAttributes: { rowHeight: letters }, words }] }] }]);
    const words = own.flatMap((l) => l.words);
    if (sure(words) < (old.some(stacked) ? Math.min(75, sure(old)) : sure(old) + 1) || count(words) < 0.8 * count(old)) continue;
    for (const l of lines) l.words = l.words.filter((w) => !old.includes(w));
    for (const l of own) added.push({ baseline: back(l.baseline), bbox: back(l.bbox), rowAttributes: { rowHeight: l.rowAttributes.rowHeight / scale }, words: l.words.map((w) => ({ ...w, bbox: back(w.bbox) })) });
  }
  for (const b of blocks) for (const p of b.paragraphs) p.lines = p.lines.filter((l) => l.words.length > 0);
  if (added.length > 0) blocks.push({ paragraphs: [{ lines: added }] });
}

/**
 * Segunda olhada, de perto, nos números de que o leitor teve dúvida e nos trechos que ele pulou. Muda as
 * palavras em `blocks` e acrescenta as que faltavam.
 */
async function lookAgain(page: Gray, blocks: OcrBlock[], recognize: Recognize, letters: number): Promise<void> {
  const read = wordsIn(blocks);
  const isNumber = (text: string) => /\d/.test(text) || /^[oOlISs]{1,2}['"]?$/.test(text) || MISREAD_NUMBER.test(text);
  const doubts = read.filter((w) => MISREAD_NUMBER.test(w.text) || (w.confidence < DOUBTFUL && w.text.length <= 14 && (isNumber(w.text) || (w.confidence < 65 && w.text.length <= 4))));
  if (doubts.length > MOST_DOUBTS) return;
  const unread = letters === 0 ? [] : unreadInk(page, read.map((w) => w.bbox), letters);
  const missing = unread.length > MOST_UNREAD ? [] : unread;
  if (doubts.length + missing.length === 0) return;
  const { image, rows } = enlarged(page, [...doubts.map((w) => w.bbox), ...missing]);
  const lines = (await recognize(image)).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  /** O que foi lido, de perto, no trecho `i`. */
  const closeUp = (i: number) => {
    const seen = lines.filter((l) => (l.bbox.y0 + l.bbox.y1) / 2 >= rows[i]!.y0 && (l.bbox.y0 + l.bbox.y1) / 2 <= rows[i]!.y1).flatMap((l) => l.words);
    return seen.length === 0 ? null : { text: seen.map((w) => w.text).join(""), confidence: Math.min(...seen.map((w) => w.confidence)) };
  };
  const usual = blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.rowAttributes.rowHeight))).sort((a, b) => a - b);
  for (const [k, bbox] of missing.entries()) {
    const seen = closeUp(doubts.length + k);
    if (!seen || seen.confidence < CLEAR || !WELL_FORMED.test(plain(seen.text))) continue;
    const baseline = { x0: bbox.x0, x1: bbox.x1, y0: bbox.y1, y1: bbox.y1 };
    blocks.push({ paragraphs: [{ lines: [{ baseline, bbox, rowAttributes: { rowHeight: usual[Math.floor(usual.length / 2)] ?? bbox.y1 - bbox.y0 }, words: [{ ...seen, bbox }] }] }] });
  }
  for (const [i, word] of doubts.entries()) {
    const seen = closeUp(i);
    if (!seen) continue;
    const { text, confidence } = seen;
    const same = plain(text) === plain(word.text);
    // "Pp" ou "np" no lugar de "12": até três letras sem vogal não são uma palavra.
    if (!isNumber(word.text) && confidence < (/^[^aeiouáéíóúâêôãõ\d]{1,3}$/i.test(word.text) ? 65 : CLEAR)) continue;
    // Duas leituras iguais confirmam o número; diferentes, vale a de perto se for um valor possível.
    if (same && !SECONDS_AS_DIGIT.test(plain(text))) word.confidence = Math.max(word.confidence, confidence, WELL_FORMED.test(plain(text)) ? 92 : 0);
    else if (!same && WELL_FORMED.test(plain(text)) && (confidence >= word.confidence || !WELL_FORMED.test(plain(word.text)))) {
      word.text = text;
      word.confidence = confidence;
    }
  }
}

/** Dá a vez ao navegador entre uma conta demorada e a outra, para a tela não travar. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Lê uma foto, captura de tela ou página digitalizada: endireita, limpa, reconhece o texto e confere de
 * perto os números duvidosos. Uma foto de lado ou de cabeça para baixo é virada antes.
 */
export async function readPage(original: Gray, recognize: Recognize, vocabulary: Vocabulary): Promise<ReadPage> {
  const found = letterSize(original);
  const photo = found > LARGE_LETTERS ? reduced(original, BEST_LETTERS / found) : original;
  const letters = Math.min(found, photo === original ? found : BEST_LETTERS);
  const read = async (image: Gray) => {
    await breathe();
    const straight = rotate(image, skewOf(image));
    await breathe();
    const page = cleanPage(straight, letters);
    await breathe();
    const blocks = await recognize(page);
    return { photo: straight, page, blocks, legibility: legibilityOf(blocks) };
  };
  const sideways = sidewaysness(photo) > 1;
  let best = await read(sideways ? quarterTurn(photo, 1) : photo);
  // Quase nada legível: pode estar virada para o outro lado, ou já de pé.
  for (const turns of sideways ? ([3, 0] as const) : ([2] as const)) {
    if (best.legibility >= 60) break;
    const other = await read(turns === 0 ? photo : quarterTurn(photo, turns));
    if (other.legibility > best.legibility + 10) best = other;
  }
  await splitCells(best.page, best.blocks, recognize, letters);
  await lookAgain(best.page, best.blocks, recognize, letters);
  return { ...wordsFromOcr(best.blocks, best.page.width, best.page.height, vocabulary), legibility: Math.round(best.legibility), photo: best.photo };
}

/** Imagem em cinza no formato PGM, que o Tesseract abre direto (sem compactar e descompactar um PNG). */
export function toPgm({ data, width, height }: Gray): Uint8Array {
  const head = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`);
  const out = new Uint8Array(head.length + data.length);
  out.set(head);
  out.set(data, head.length);
  return out;
}

/**
 * Quanto ampliar ou reduzir antes de ler: letras de 20 a 30 pontos, sem passar do que o celular aguenta.
 * Uma captura de tela comprida mantém a largura. `most` é o maior aumento (ampliar uma foto não cria detalhe;
 * a página de um PDF pode ser desenhada em qualquer tamanho).
 */
export function readingScale(width: number, height: number, most = 2): number {
  const long = Math.max(width, height);
  const ratio = long / Math.min(width, height);
  const target = 2400 * Math.max(1, ratio / 2);
  return Math.min(most, Math.sqrt(10_000_000 / (width * height)), target / long);
}
