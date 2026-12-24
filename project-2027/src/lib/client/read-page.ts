import type { PageWords } from "@/lib/training/sheet-layout";
import type { Vocabulary } from "@/lib/training/sheet-words";
import { cleanPage, enlarged, letterSize, quarterTurn, reduced, rotate, sidewaysness, skewOf, unreadInk, type Gray } from "./image-clean";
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
/** Certeza mínima, de perto, para trocar uma palavra que não era número ou aceitar um trecho que não tinha sido lido. */
const CLEAR = 80;
/** Mais trechos sem leitura que isto não são números pulados: é desenho, carimbo ou sujeira. */
const MOST_UNREAD = 16;

/**
 * Segunda olhada, de perto, nos números de que o leitor teve dúvida e nos trechos que ele pulou. Muda as
 * palavras em `blocks` e acrescenta as que faltavam.
 */
async function lookAgain(page: Gray, blocks: OcrBlock[], recognize: Recognize, letters: number): Promise<void> {
  const read = wordsIn(blocks);
  const isNumber = (text: string) => /\d/.test(text) || /^[oOlISs]{1,2}['"]?$/.test(text);
  const doubts = read.filter((w) => w.confidence < DOUBTFUL && w.text.length <= 14 && (isNumber(w.text) || (w.confidence < 65 && w.text.length <= 4)));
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
    if (!isNumber(word.text) && confidence < CLEAR) continue;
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
