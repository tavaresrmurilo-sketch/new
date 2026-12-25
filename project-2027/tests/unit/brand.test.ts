import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BEAT_WIDTH, BRAND, ECG_BLUE, ECG_BOX, ECG_GREEN, ecgPath, iconSvg, MARK_HEART, MARK_PULSE, markSvg } from "@/lib/brand";
import { RELEASE } from "@/lib/env";
import { THEME_COLOR } from "@/lib/theme";
import pkg from "../../package.json";

describe("marca e ícones", () => {
  it("o ícone tem fundo branco, coração azul, pulso verde e nenhum texto", () => {
    const svg = iconSvg({ radius: 14, border: true });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 64 64">/);
    expect(svg).toContain(`rx="14" fill="${BRAND.white}"`);
    for (const blue of [BRAND.blueLight, BRAND.blue, BRAND.blueDeep]) expect(svg).toContain(blue);
    expect(svg).toContain(MARK_HEART);
    expect(svg).toContain(`d="${MARK_PULSE}" fill="none" stroke="${BRAND.green}"`);
    expect(svg).not.toMatch(/<text/);
  });

  it("o símbolo dos pontos é a mesma marca, em dourado", () => {
    const svg = markSvg({ tone: "ouro" });
    expect(svg).toContain(MARK_HEART);
    expect(svg).toContain(MARK_PULSE);
    expect(svg).toContain(BRAND.gold);
    for (const color of [BRAND.blue, BRAND.green]) expect(svg).not.toContain(color);
  });

  it("a versão maskable reduz a marca para a área segura e ids não colidem", () => {
    const svg = iconSvg({ scale: 0.66, id: "m" });
    expect(svg).toContain("scale(0.66)");
    expect(svg).toContain('id="m-coracao"');
    expect(svg).not.toContain('id="p27-coracao"');
  });

  it("o selo monocromático usa só uma cor e nenhum gradiente: o pulso é o vazio no coração", () => {
    const mono = markSvg({ mono: "#fff" });
    expect(mono).not.toContain("Gradient");
    expect(mono).toContain('mask="url(#p27-corte)"');
    expect(mono.match(/#[0-9a-f]{3,6}(?=")/g)!.every((c) => c === "#fff" || c === "#000")).toBe(true);
  });

  it("o eletrocardiograma tem dois traços que atravessam o quadro inteiro sem sair dele", () => {
    const widthOf = (d: string) => d.match(/[hlq][^hlqMA-Z]*/g)!.reduce((x, part) => {
      const n = part.slice(1).trim().split(/[\s,]+/).map(Number);
      return x + (part[0] === "h" ? n[0]! : part[0] === "l" ? n[0]! : n[2]!);
    }, 0);
    expect(ECG_BLUE).not.toBe(ECG_GREEN);
    for (const d of [ECG_BLUE, ECG_GREEN]) expect(widthOf(d)).toBeCloseTo(ECG_BOX.width, 5);
    expect(widthOf(ecgPath({ y: 0, beats: 2 }))).toBeCloseTo(2 * BEAT_WIDTH, 5);
  });
});

it("a cor da barra do navegador é a do fundo das telas, nos dois temas", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const backgrounds = [...css.matchAll(/--color-bg:\s*(#[0-9a-f]{6})/g)].map((m) => m[1]);
  // Claro no @theme; escuro escolhido e escuro automático.
  expect(backgrounds).toEqual([THEME_COLOR.claro, THEME_COLOR.escuro, THEME_COLOR.escuro]);
});

it("a versão mostrada às pessoas é a do pacote", () => {
  expect(pkg.version.startsWith(`${RELEASE}.`)).toBe(true);
});
