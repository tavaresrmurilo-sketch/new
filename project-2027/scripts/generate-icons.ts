/**
 * Gera os ícones do app (PWA, Apple e favicon) a partir da marca em SVG.
 * Uso: npm run icons  → grava em public/icons/ e public/favicon.ico
 * A marca (coração azul com o pulso verde) está em src/lib/brand.ts.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { iconSvg, markSvg } from "../src/lib/brand";

const OUT = path.join(process.cwd(), "public", "icons");
mkdirSync(OUT, { recursive: true });

/** Ícone "any": quadrado branco arredondado com a marca inteira. */
const roundedSvg = iconSvg({ radius: 14, border: true, scale: 0.82 });
/** Favicon: só a marca, sem fundo e com o pulso mais grosso, para continuar nítida em 16–48 px. */
const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${markSvg({ stroke: 5.4 })}</svg>`;
/** "maskable" (Android): fundo cheio e marca dentro do círculo seguro de 80%. */
const maskableSvg = iconSvg({ scale: 0.66 });
/** Apple Touch Icon: fundo cheio (o iOS arredonda os cantos) e marca um pouco maior. */
const appleSvg = iconSvg({ scale: 0.78 });
/** Selo monocromático para a barra de status do Android (só o alfa importa). */
const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${markSvg({ mono: "#fff", stroke: 5 })}</svg>`;

async function png(svg: string, size: number): Promise<Buffer> {
  return sharp(Buffer.from(svg), { density: Math.ceil((72 * size) / 64) * 2 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** .ico com um PNG embutido (formato aceito por todos os navegadores atuais). */
function icoFromPng(pngData: Buffer, size: number): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngData.length, 8);
  entry.writeUInt32LE(6 + 16, 12);
  return Buffer.concat([header, entry, pngData]);
}

async function main() {
  const files: Array<[string, Buffer]> = [
    ["icon-192.png", await png(roundedSvg, 192)],
    ["icon-512.png", await png(roundedSvg, 512)],
    ["maskable-192.png", await png(maskableSvg, 192)],
    ["maskable-512.png", await png(maskableSvg, 512)],
    ["apple-touch-icon.png", await png(appleSvg, 180)],
    ["badge-96.png", await png(badgeSvg, 96)],
    ["icon-32.png", await png(faviconSvg, 32)],
  ];
  for (const [name, data] of files) writeFileSync(path.join(OUT, name), data);
  writeFileSync(path.join(OUT, "icon.svg"), roundedSvg);
  writeFileSync(path.join(process.cwd(), "public", "favicon.ico"), icoFromPng(await png(faviconSvg, 48), 48));
  console.log(`Ícones gerados em ${OUT}: ${files.map(([n]) => n).join(", ")} + favicon.ico`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
