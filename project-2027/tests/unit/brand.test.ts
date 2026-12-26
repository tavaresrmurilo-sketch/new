import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND, ECG_BLUE, ECG_BOX, ECG_GREEN, ECG_STROKE, iconSvg, MARK_HEART, MARK_PULSE, MARK_STROKE, markSvg, pulseStroke } from "@/lib/brand";
import { RELEASE } from "@/lib/env";
import { THEME_COLOR } from "@/lib/theme";
import pkg from "../../package.json";

/** Cores usadas num SVG, sem repetir. */
const colors = (svg: string) => [...new Set(svg.match(/#[0-9a-f]{3,6}(?=")/g))].sort();

describe("marca e ícones", () => {
  it("o ícone tem fundo branco, o contorno do coração em azul, o pulso em verde e nenhum texto", () => {
    const svg = iconSvg({ radius: 14, border: true });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 64 64">/);
    expect(svg).toContain(`rx="14" fill="${BRAND.white}"`);
    expect(svg).toContain(`d="${MARK_HEART}" fill="none" stroke="${BRAND.blue}" stroke-width="${MARK_STROKE}"`);
    expect(svg).toContain(`d="${MARK_PULSE}" fill="none" stroke="${BRAND.pulse}" stroke-width="${pulseStroke(MARK_STROKE)}"`);
    expect(svg).not.toMatch(/<text|Gradient/);
  });

  it("o símbolo dos pontos é a mesma marca, só em dourado", () => {
    const svg = markSvg({ tone: "ouro" });
    expect(svg).toContain(MARK_HEART);
    expect(svg).toContain(MARK_PULSE);
    expect(colors(svg)).toEqual([BRAND.gold]);
  });

  it("a versão maskable reduz a marca para a área segura; o selo monocromático usa uma cor só", () => {
    expect(iconSvg({ scale: 0.64 })).toContain("scale(0.64)");
    expect(colors(markSvg({ mono: "#fff" }))).toEqual(["#fff"]);
  });

  it("o eletrocardiograma tem dois traços juntos, com três batimentos, que atravessam o quadro sem sair dele", () => {
    const points = (d: string) => {
      const out: Array<[number, number]> = [];
      for (const [, op, args] of d.matchAll(/([MHL])([^MHL]*)/g)) {
        const n = args!.trim().split(/\s+/).map(Number);
        out.push(op === "H" ? [n[0]!, out.at(-1)![1]] : [n[0]!, n[1]!]);
      }
      return out;
    };
    expect(ECG_BLUE).not.toBe(ECG_GREEN);
    for (const path of [ECG_BLUE, ECG_GREEN]) {
      const list = points(path);
      const base = list[0]![1];
      expect(list[0]![0]).toBe(0);
      expect(list.at(-1)).toEqual([ECG_BOX.width, base]);
      const xs = list.map(([x]) => x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      for (const [, y] of list) {
        expect(y).toBeGreaterThanOrEqual(ECG_STROKE / 2);
        expect(y).toBeLessThanOrEqual(ECG_BOX.height - ECG_STROKE / 2);
      }
      // Um pico acima da linha de base por batimento.
      expect(list.filter(([, y]) => y < base)).toHaveLength(3);
    }
    // O traço verde corre logo abaixo do azul.
    expect(points(ECG_GREEN)[0]![1]).toBeGreaterThan(points(ECG_BLUE)[0]![1]);
  });
});

it("a página sem conexão, que não passa pelo app, mostra a mesma marca e a mesma fonte", () => {
  const html = readFileSync("public/offline.html", "utf8");
  for (const shape of [MARK_HEART, MARK_PULSE, ECG_BLUE, ECG_GREEN]) expect(html).toContain(`d="${shape}"`);
  expect(html).toContain('local("Times New Roman")');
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
