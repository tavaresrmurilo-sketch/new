/**
 * Texto de um PDF, lido no próprio aparelho com o pdf.js (baixado só na primeira vez): o arquivo não é
 * enviado ao app. Assim, um PDF feito para travar quem o abre (poucos KB que viram gigabytes) também
 * não chega ao servidor.
 */
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_PAGES = 30;
const MAX_CHARS = 20_000;

export async function readPdfText(file: Blob): Promise<string> {
  if (file.size === 0) throw new Error("Escolha um arquivo PDF.");
  if (file.size > MAX_PDF_BYTES) throw new Error("O PDF pode ter até 4 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== "%PDF") throw new Error("O arquivo não é um PDF.");
  const text = await extract(bytes).catch(() => {
    throw new Error("Não foi possível ler este PDF. Tente uma captura de tela da ficha.");
  });
  if (text.replace(/\s/g, "").length < 10) {
    throw new Error("Este PDF parece ser uma imagem escaneada. Tire uma captura de tela (ou foto) da ficha e use a opção de imagem.");
  }
  return text.slice(0, MAX_CHARS);
}

async function extract(bytes: Uint8Array): Promise<string> {
  // O pdf.js usa URL.parse, que o Safari só tem desde a versão 18.
  URL.parse ??= (url, base) => {
    try {
      return new URL(url, base);
    } catch {
      return null;
    }
  };
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
    const pages = Array.from({ length: Math.min(pdf.numPages, MAX_PAGES) }, (_, i) => i + 1);
    const { text } = await extractText(pdf, { mergePages: true, pages });
    return text.trim();
  } finally {
    await pdf.loadingTask.destroy();
  }
}
