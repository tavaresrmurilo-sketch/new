/**
 * Gera as imagens de abertura do iPhone (a marca no centro, no fundo de cada aparência) em public/icons/splash/.
 * Uso: npm run splash (precisa do Chromium do Playwright). Rode de novo se a marca mudar (src/lib/brand.ts).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { BRAND, markSvg, WORDMARK } from "../src/lib/brand";
import { SPLASH_SCREENS, splashFile, type SplashTheme } from "../src/lib/splash";
import { THEME_COLOR } from "../src/lib/theme";

const root = path.join(import.meta.dirname, "..");
const css = readFileSync(path.join(root, "src", "app", "globals.css"), "utf8");
const font = readFileSync(path.join(root, "public", "fonts", "tinos-5.3.1-700.woff2")).toString("base64");

/** Uma cor do app, lida da folha de estilo: a imagem de abertura acompanha as telas. */
function color(name: string, theme: SplashTheme): string {
  const block = theme === "claro" ? css : css.slice(css.indexOf('  :root[data-theme="escuro"] {'));
  const found = block.match(new RegExp(`--${name}: (#[0-9a-f]{6});`));
  if (!found) throw new Error(`Cor --${name} não encontrada em globals.css`);
  return found[1];
}

function html(theme: SplashTheme): string {
  const mark = markSvg().replace(BRAND.blue, color("mark-heart", theme)).replace(BRAND.pulse, color("mark-pulse", theme));
  return `<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: Marca; font-weight: 700; src: url(data:font/woff2;base64,${font}) format("woff2"); }
    html, body { height: 100%; margin: 0; background: ${THEME_COLOR[theme]}; }
    body { display: flex; flex-direction: column; align-items: center; justify-content: center; }
    svg { width: 27vw; height: 27vw; }
    p { margin: 4.2vw 0 0; font: 700 9.6vw/1 Marca; color: ${color("color-fg", theme)}; white-space: nowrap; }
    b { color: ${color("mark-year", theme)}; }
  </style><svg viewBox="0 0 64 64">${mark}</svg><p>${WORDMARK[0]}<b>${WORDMARK[1]}</b></p>`;
}

async function main() {
  mkdirSync(path.join(root, "public", "icons", "splash"), { recursive: true });
  const browser = await chromium.launch();
  let bytes = 0;
  for (const theme of ["claro", "escuro"] as const) {
    for (const [width, height, density] of SPLASH_SCREENS) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: density });
      await page.setContent(html(theme));
      await page.evaluate(() => document.fonts.ready);
      const image = await sharp(await page.screenshot()).png({ palette: true, colours: 64, compressionLevel: 9, effort: 10 }).toBuffer();
      writeFileSync(path.join(root, "public", splashFile(width, height, density, theme)), image);
      bytes += image.length;
      await page.close();
    }
  }
  await browser.close();
  console.log(`[splash] ${SPLASH_SCREENS.length * 2} imagens, ${Math.round(bytes / 1024)} KB`);
}

void main();
