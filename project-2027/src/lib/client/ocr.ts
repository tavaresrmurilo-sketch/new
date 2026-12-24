import type { Vocabulary } from "@/lib/training/sheet-words";
import type { Gray } from "./image-clean";
import type { OcrBlock } from "./ocr-words";
import { readPage, toPgm, type ReadPage } from "./read-page";

/**
 * Leitor de imagens no próprio aparelho, com o Tesseract: a foto da ficha não sai do celular. Os
 * arquivos (motor e português) são servidos pelo próprio app em /ocr/v7 e só são baixados na primeira
 * leitura (depois ficam no cache do navegador). O mesmo leitor serve para todas as páginas.
 */
export type PageReader = { read: (photo: Gray) => Promise<ReadPage>; close: () => Promise<void> };
/** `share` (0 a 1) é o andamento da etapa; na leitura, de cada passada pela página. */
export type ReaderStatus = (step: "preparar" | "baixar" | "ler", share: number) => void;

const BASE = "/ocr/v7";

const STEP: Record<string, Parameters<ReaderStatus>[0]> = { "loading language traineddata": "baixar", "recognizing text": "ler" };

export async function openReader(vocabulary: Vocabulary, onStatus?: ReaderStatus): Promise<PageReader> {
  const { createWorker, PSM } = await import("tesseract.js");
  const failed = () => new Error("Não foi possível carregar o leitor de imagens. Confira a internet e tente de novo.");
  const worker = await createWorker("por", 1, {
    workerPath: `${BASE}/worker.min.js`,
    corePath: `${BASE}/core/`,
    langPath: `${BASE}/lang`,
    // A política de segurança do app não permite workers a partir de "blob:".
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => onStatus?.(STEP[m.status] ?? "preparar", m.progress),
    // Sem isto, uma falha do leitor vira um erro solto na página, além da promessa recusada.
    errorHandler: () => {},
  }).catch(() => {
    throw failed();
  });
  // Página inteira como um bloco só: linhas da tabela ficam inteiras, com todas as colunas.
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: "300" });
  let closed = false;
  const recognize = async (image: Gray): Promise<OcrBlock[]> => {
    // Leitura cancelada: o leitor já foi desligado e não recebe mais nada.
    if (closed) throw new Error("Leitura cancelada.");
    // Os bytes vão direto (e não como Blob, que o leitor ainda teria de abrir): assim não sobra um
    // intervalo em que a pessoa cancela e o envio encontra o leitor desligado.
    const { data } = await worker.recognize(toPgm(image) as unknown as Blob, {}, { text: false, blocks: true });
    return (data.blocks ?? []) as OcrBlock[];
  };
  return {
    read: (photo) => readPage(photo, recognize, vocabulary),
    close: async () => {
      closed = true;
      await worker.terminate();
    },
  };
}
