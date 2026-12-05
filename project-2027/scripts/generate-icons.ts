/**
 * Gera os ícones do app (PWA, Apple e favicon) a partir da marca em SVG.
 * Uso: npm run icons  → grava em public/icons/ e public/favicon.ico
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT = path.join(process.cwd(), "public", "icons");
mkdirSync(OUT, { recursive: true });

const BG = "#0b0c0e";
const BLUE = "#2f7cff";

/** A trajetória do salto entrando na água (mesma marca do app), num quadro 64×64. */
const mark = (opts: { stroke?: number } = {}) => `
  <path d="M13 45C17 17 37 9 45 44" fill="none" stroke="${BLUE}" stroke-width="${opts.stroke ?? 5}" stroke-linecap="round"/>
  <circle cx="27.5" cy="16.5" r="4" fill="#f4f5f7"/>
  <path d="M12 51.5h40" stroke="rgba(255,255,255,0.35)" stroke-width="2.5" stroke-linecap="round"/>`;

/** Ícone "any": quadrado arredondado, fundo transparente nos cantos. */
const roundedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="${BG}"/>
  <rect x="0.5" y="0.5" width="63" height="63" rx="13.5" fill="none" stroke="rgba(255,255,255,0.10)"/>
  ${mark()}
</svg>`;

/** Ícone "maskable" e Apple: fundo cheio, marca dentro da área segura (80%). */
const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="${BG}"/>
  <g transform="translate(9.6 9.6) scale(0.7)">${mark({ stroke: 5.5 })}</g>
</svg>`;

/** Selo monocromático para a barra de status do Android (só o alfa importa). */
const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path d="M13 45C17 17 37 9 45 44" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
  <circle cx="27.5" cy="15.5" r="5" fill="#fff"/>
  <path d="M10 53h44" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
</svg>`;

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
    ["maskable-192.png", await png(fullSvg, 192)],
    ["maskable-512.png", await png(fullSvg, 512)],
    ["apple-touch-icon.png", await png(fullSvg, 180)],
    ["badge-96.png", await png(badgeSvg, 96)],
    ["icon-32.png", await png(roundedSvg, 32)],
  ];
  for (const [name, data] of files) writeFileSync(path.join(OUT, name), data);
  writeFileSync(path.join(process.cwd(), "public", "favicon.ico"), icoFromPng(await png(roundedSvg, 48), 48));
  console.log(`Ícones gerados em ${OUT}: ${files.map(([n]) => n).join(", ")} + favicon.ico`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
