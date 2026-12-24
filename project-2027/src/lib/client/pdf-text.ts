import type { PageWords, Word } from "@/lib/training/sheet-layout";
import type { Gray } from "./image-clean";
import { grayOf, newCanvas, release } from "./pictures";
import { readingScale, type ReadPage } from "./read-page";

/**
 * Páginas de um PDF, lidas no próprio aparelho com o pdf.js (baixado só na primeira vez): o arquivo não é
 * enviado ao app. Assim, um PDF feito para travar quem o abre (poucos KB que viram gigabytes) também
 * não chega ao servidor.
 */
export const MAX_PDF_MB = 20;
const MAX_PAGES = 30;
/** Menos letras que isto numa página: é uma imagem (documento digitalizado), sem texto para copiar. */
const FEW_LETTERS = 10;

export type PdfOptions = {
  /** Lê a imagem de uma página digitalizada; null quando já não dá para ler mais nenhuma. */
  look?: (photo: Gray) => Promise<ReadPage | null>;
  /** Olhar todas as páginas como imagem, mesmo as que têm texto. */
  asPhotos?: boolean;
  onPage?: (page: number, pages: number) => void;
  signal?: AbortSignal;
};

export async function readPdf(file: Blob, options: PdfOptions = {}): Promise<Array<PageWords | ReadPage>> {
  if (file.size === 0) throw new Error("Escolha um arquivo PDF.");
  if (file.size > MAX_PDF_MB * 1024 * 1024) throw new Error(`O PDF pode ter até ${MAX_PDF_MB} MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(bytes)) throw new Error("O arquivo não é um PDF.");
  const pages = await extract(bytes, options).catch((error: unknown) => {
    if (options.signal?.aborted) throw error;
    if (error instanceof Error && error.name === "PasswordException") throw new Error("Este PDF tem senha. Abra-o, tire uma captura de tela da ficha e envie a imagem.");
    throw new Error("Não foi possível ler este PDF. Tente uma captura de tela da ficha.");
  });
  if (lettersIn(pages.flatMap((p) => p.words)) < FEW_LETTERS) throw new Error("Nenhum texto encontrado neste PDF. Tente uma foto ou captura de tela da ficha.");
  return pages;
}

/** Alguns programas gravam lixo antes do cabeçalho: ele só precisa aparecer no começo do arquivo. */
export const isPdf = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-");

const lettersIn = (words: Word[]) => words.reduce((n, w) => n + w.text.replace(/\s/g, "").length, 0);

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<(typeof import("unpdf"))["getDocumentProxy"]>>["getPage"]>>;

/** Textos da página com a posição de cada um, já com a rotação da página. */
async function wordsOf(page: PdfPage): Promise<PageWords> {
  const view = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const words: Array<Word & { turn: number }> = [];
  const letters = new Map<number, number>();
  for (const item of items) {
    if (!("str" in item) || item.str.trim() === "") continue;
    const [a, b, c, d, e, f] = item.transform as number[];
    // Direção do texto na tela, em quartos de volta: 0 é a normal.
    const turn = ((Math.round((Math.atan2(b!, a!) * 2) / Math.PI) - Math.round(page.rotate / 90)) % 4 + 4) % 4;
    letters.set(turn, (letters.get(turn) ?? 0) + item.str.length);
    const [x, y] = view.convertToViewportPoint(e!, f!) as [number, number];
    // Coordenadas de quem lê o texto de frente (ficha impressa de lado).
    const [left, base] = turn === 1 ? [view.height - y, x] : turn === 2 ? [view.width - x, view.height - y] : turn === 3 ? [y, view.width - x] : [x, y];
    words.push({ text: item.str, x0: left, x1: left + item.width, y: base, size: Math.hypot(c!, d!) || item.height || 10, turn });
  }
  // Vale a direção da maior parte do texto; o que está em outra (grupo muscular na vertical) fica de fora.
  const main = [...letters].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 0;
  const side = main % 2 === 1;
  return { width: side ? view.height : view.width, height: side ? view.width : view.height, words: words.filter((w) => w.turn === main) };
}

/** Desenha a página no tamanho em que o leitor de imagens enxerga melhor. */
async function photoOf(page: PdfPage): Promise<Gray> {
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: readingScale(width, height, 8) });
  const canvas = newCanvas(viewport.width, viewport.height);
  try {
    await page.render({ canvas, viewport, background: "#fff" }).promise;
    return grayOf(canvas);
  } finally {
    release(canvas);
    page.cleanup();
  }
}

/** Verso em branco da folha digitalizada: não vale a leitura. */
function isBlank({ data }: Gray): boolean {
  let dark = 0;
  for (let i = 0; i < data.length; i += 7) if (data[i]! < 140) dark++;
  return dark * 7 < 0.0004 * data.length;
}

async function extract(bytes: Uint8Array, { look, asPhotos, onPage, signal }: PdfOptions): Promise<Array<PageWords | ReadPage>> {
  // O pdf.js usa URL.parse, que o Safari só tem desde a versão 18.
  URL.parse ??= (url, base) => {
    try {
      return new URL(url, base);
    } catch {
      return null;
    }
  };
  const { getDocumentProxy, registerImageDecoders } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
    const pages: Array<PageWords | ReadPage> = [];
    const total = Math.min(pdf.numPages, MAX_PAGES);
    for (let n = 1; n <= total; n++) {
      signal?.throwIfAborted();
      onPage?.(n, total);
      const page = await pdf.getPage(n);
      const text = await wordsOf(page);
      if (!look || (!asPhotos && lettersIn(text.words) >= FEW_LETTERS)) {
        pages.push(text);
        continue;
      }
      // Fax, JBIG2 e JPEG 2000, comuns em digitalizações: os decodificadores só são baixados aqui.
      registerImageDecoders();
      const photo = await photoOf(page);
      if (isBlank(photo)) continue;
      const read = await look(photo);
      if (!read) break;
      pages.push(read);
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
