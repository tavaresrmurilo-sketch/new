import { layoutLines, type PageWords, type TextLine } from "@/lib/training/sheet-layout";
import { parseWorkoutText } from "@/lib/training/sheet-parser";
import type { Vocabulary } from "@/lib/training/sheet-words";
import type { Gray } from "./image-clean";
import type { PageReader } from "./ocr";
import { openPhoto, pictureOf } from "./pictures";
import type { ReadPage } from "./read-page";

/**
 * Fotos, capturas de tela e PDFs de uma ficha, todos lidos no aparelho e juntados na ordem em que foram
 * escolhidos. O PDF com texto é lido direto; o digitalizado, página por página, como uma foto.
 */
export const MAX_FILES = 10;
/** Cada foto ou página digitalizada leva alguns segundos no celular. */
const MAX_LOOKS = 12;
const MAX_CHARS = 20_000;

/** Página lida: a imagem dela fica só na memória, para mostrar o trecho de cada dúvida. */
export type SourcePage = { picture: Blob | null; width: number; height: number };
export type SheetReading = { lines: TextLine[]; pages: SourcePage[]; legibility: number | null; problems: string[] };
export type ReadingStatus = { label: string; share: number | null };

/** Página que passou pelo leitor de imagens: a foto já virou um JPEG, que ocupa muito menos memória. */
type SeenPage = ReadPage & { picture: Blob | null };
const looked = (page: PageWords): page is SeenPage => "legibility" in page;
const NOTHING: Gray = { data: new Uint8Array(0), width: 0, height: 0 };
const exercisesIn = (lines: TextLine[]) => parseWorkoutText(lines.map((l) => l.text).join("\n")).sheets.reduce((n, s) => n + s.exercises.length, 0);

async function looksLikePdf(file: File): Promise<boolean> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return true;
  if (file.type.startsWith("image/")) return false;
  return new TextDecoder("latin1").decode(await file.slice(0, 1024).arrayBuffer()).includes("%PDF-");
}

/** Interrompe a espera quando a pessoa cancela: o leitor pode levar segundos para responder. */
function orAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

export async function readSheetFiles(files: File[], vocabulary: Vocabulary, { signal, onStatus }: { signal: AbortSignal; onStatus: (status: ReadingStatus) => void }): Promise<SheetReading> {
  let reader: Promise<PageReader> | null = null;
  let looks = 0;
  // Andamento: em que arquivo e página está, e quantas passadas o leitor já deu nela.
  let at = { done: 0, total: files.length, label: "Lendo a ficha…" };
  let passes = 0;
  let last = 0;
  const show = (inside: number, label = at.label) => onStatus({ label, share: Math.min(0.99, (at.done + inside) / at.total) });
  const look = async (photo: Gray): Promise<SeenPage | null> => {
    if (looks >= MAX_LOOKS) return null;
    looks++;
    passes = 0;
    last = 0;
    if (!reader) onStatus({ label: "Preparando o leitor…", share: null });
    const { openReader } = await import("./ocr");
    reader ??= openReader(vocabulary, (step, share) => {
      if (step === "baixar") return onStatus({ label: "Baixando o leitor (cerca de 5 MB, só na primeira vez)…", share });
      if (step !== "ler") return;
      if (share < last) passes++;
      last = share;
      show(1 - 0.5 ** (passes + share));
    });
    const page = await (await reader).read(photo);
    return { ...page, picture: await pictureOf(page.photo), photo: NOTHING };
  };

  const pages: PageWords[] = [];
  const problems: string[] = [];
  try {
    for (const [i, file] of files.entries()) {
      signal.throwIfAborted();
      const which = files.length > 1 ? `${i + 1} de ${files.length}` : "";
      at = { done: i, total: files.length, label: which ? `Lendo o arquivo ${which}…` : "Lendo a ficha…" };
      show(0);
      try {
        if (await looksLikePdf(file)) {
          const { readPdf } = await import("./pdf-text");
          const onPage = (page: number, of: number) => {
            at = { done: i + (page - 1) / of, total: files.length, label: of > 1 ? `Lendo a página ${page} de ${of}${which ? ` (arquivo ${which})` : ""}…` : at.label };
            show(0);
          };
          let read = await orAborted(readPdf(file, { look, onPage, signal }), signal);
          // Texto que não vira nenhum exercício (letras desenhadas, texto embaralhado): olha as páginas como fotos.
          if (!read.some(looked) && exercisesIn(layoutLines(read)) === 0) {
            const seen = await orAborted(readPdf(file, { look, onPage, signal, asPhotos: true }), signal).catch((error: unknown) => {
              if (signal.aborted) throw error;
              return read;
            });
            if (exercisesIn(layoutLines(seen)) > 0) read = seen;
          }
          pages.push(...read);
        } else {
          const read = await orAborted(openPhoto(file).then(look), signal);
          if (read) pages.push(read);
          else problems.push(`Só dá para ler ${MAX_LOOKS} fotos ou páginas digitalizadas por vez. “${file.name}” ficou de fora.`);
        }
      } catch (error) {
        if (signal.aborted) throw error;
        const reason = error instanceof Error ? error.message : "Não foi possível ler este arquivo.";
        problems.push(files.length > 1 ? `“${file.name}”: ${reason}` : reason);
      }
    }
    const sources = pages.map((p) => ({ width: p.width, height: p.height, picture: looked(p) ? p.picture : null }));
    const seen = pages.filter(looked);
    let chars = 0;
    const lines = layoutLines(pages).filter((l) => (chars += l.text.length + 1) <= MAX_CHARS);
    return { lines, pages: sources, legibility: seen.length === 0 ? null : Math.round(seen.reduce((n, p) => n + p.legibility, 0) / seen.length), problems };
  } finally {
    void Promise.resolve(reader).then((r) => (r as PageReader | null)?.close()).catch(() => {});
  }
}
