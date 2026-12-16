"use client";

/**
 * Reconhecimento de texto (OCR) no próprio aparelho, com o Tesseract: a imagem da ficha não sai do
 * celular. Os arquivos (motor e português) são servidos pelo próprio app em /ocr/v7 e só são
 * baixados na primeira leitura (depois ficam no cache do navegador).
 */
export type OcrProgress = (status: string, progress: number) => void;

const BASE = "/ocr/v7";

const STATUS: Record<string, string> = {
  "loading tesseract core": "Preparando o leitor…",
  "initializing tesseract": "Preparando o leitor…",
  "loading language traineddata": "Baixando o português (só na primeira vez)…",
  "initializing api": "Preparando o leitor…",
  "recognizing text": "Lendo a ficha…",
};

/** Reduz fotos grandes (câmera de celular) para acelerar a leitura sem perder legibilidade. */
async function prepare(file: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const max = 2200;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/png"));
  } catch {
    return file;
  }
}

export async function recognizeImage(file: Blob, onProgress?: OcrProgress): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por", 1, {
    workerPath: `${BASE}/worker.min.js`,
    corePath: `${BASE}/core/`,
    langPath: `${BASE}/lang`,
    // A política de segurança do app não permite workers a partir de "blob:".
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => onProgress?.(STATUS[m.status] ?? "Lendo a ficha…", m.progress),
  });
  try {
    const image = await prepare(file);
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
