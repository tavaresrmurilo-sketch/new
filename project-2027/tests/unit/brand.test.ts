import { describe, expect, it } from "vitest";
import { iconSvg, markSvg } from "@/lib/brand";
import { RELEASE } from "@/lib/env";
import pkg from "../../package.json";

describe("marca e ícones", () => {
  it("o ícone tem fundo escuro, gradientes esmeralda/turquesa e nenhum texto", () => {
    const svg = iconSvg({ radius: 14, border: true });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 64 64">/);
    expect(svg).toContain("#059d6b");
    expect(svg).toContain("#45e3f7");
    expect(svg).toContain('rx="14"');
    expect(svg).not.toMatch(/<text/);
  });

  it("a versão maskable reduz a marca para a área segura e ids não colidem", () => {
    const svg = iconSvg({ scale: 0.74, id: "m" });
    expect(svg).toContain("scale(0.74)");
    expect(svg).toContain('id="m-em"');
    expect(svg).not.toContain('id="p27-em"');
  });

  it("o selo monocromático usa só uma cor e nenhum gradiente", () => {
    const mono = markSvg({ mono: "#fff" });
    expect(mono).not.toContain("url(#");
    expect(mono.match(/<path/g)).toHaveLength(3);
  });
});

it("a versão mostrada às pessoas é a do pacote", () => {
  expect(pkg.version.startsWith(`${RELEASE}.`)).toBe(true);
});
