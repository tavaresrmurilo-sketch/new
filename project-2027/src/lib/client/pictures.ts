import type { Gray } from "./image-clean";
import { readingScale } from "./read-page";

/** Conversões entre arquivos de imagem, telas de desenho (canvas) e a imagem em cinza que o leitor usa. */

export const newCanvas = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

/** O iPhone tem pouca memória para telas de desenho: zerar o tamanho devolve a dela na hora. */
export function release(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Tons de cinza da tela de desenho, sobre fundo branco (partes transparentes de um PNG viram papel). */
export function grayOf(canvas: HTMLCanvasElement): Gray {
  const { width, height } = canvas;
  const { data: rgba } = canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height);
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) data[i] = (rgba[p]! * 77 + rgba[p + 1]! * 151 + rgba[p + 2]! * 28) >> 8;
  return { data, width, height };
}

const CANT_OPEN = "Não foi possível abrir esta imagem. Faça uma captura de tela dela e tente de novo.";

/** Abre a foto já na posição certa: o celular grava de que lado ela foi tirada. */
async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (bitmap) return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(CANT_OPEN);
  }
  return { source: image, width: image.naturalWidth, height: image.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/** Foto ou captura de tela no tamanho em que o leitor enxerga melhor. */
export async function openPhoto(file: Blob): Promise<Gray> {
  const { source, width, height, done } = await decode(file);
  try {
    if (width < 2 || height < 2) throw new Error(CANT_OPEN);
    const scale = readingScale(width, height);
    const canvas = newCanvas(width * scale, height * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const gray = grayOf(canvas);
    release(canvas);
    return gray;
  } finally {
    done();
  }
}

/** JPEG da página lida, para mostrar à pessoa o trecho de que o leitor teve dúvida. */
export async function pictureOf({ data, width, height }: Gray): Promise<Blob | null> {
  const canvas = newCanvas(width, height);
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(width, height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    image.data[p] = image.data[p + 1] = image.data[p + 2] = data[i]!;
    image.data[p + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
  release(canvas);
  return blob;
}
