import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GoogleButton } from "@/components/ui/google-button";

// O padrão do botão é uma exigência da verificação do Google (docs/verificacao-do-google.md). Mudar a identidade
// visual do app não pode mudar estas cores, o logotipo nem a letra.
const root = path.resolve(import.meta.dirname, "../..");
const css = readFileSync(path.join(root, "src/app/globals.css"), "utf8");

const tsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsx(path.join(dir, e.name)) : e.name.endsWith(".tsx") ? [path.join(dir, e.name)] : []));

describe("botão do Google", () => {
  it("usa o logotipo oficial, sem repetir o nome para quem usa leitor de tela", () => {
    const html = renderToStaticMarkup(GoogleButton({ href: "/api/google/connect", children: "Conectar Google Agenda" }));
    expect(html).toContain('href="/api/google/connect"');
    expect(html).toContain('class="google-button"');
    expect(html).toMatch(/<img src="\/icons\/google-g\.webp"[^>]*alt=""/);
    expect(html.replace(/<[^>]+>/g, "")).toBe("Conectar Google Agenda");
  });

  it("na tela de entrar ocupa a largura toda", () => {
    const html = renderToStaticMarkup(GoogleButton({ href: "/api/auth/google", wide: true, children: "Continuar com o Google" }));
    expect(html).toContain('class="google-button google-button-wide"');
  });

  it("mantém as cores oficiais no tema claro e nas duas formas do escuro", () => {
    const count = (line: string) => css.split(line).length - 1;
    expect([count("--google-fill: #ffffff;"), count("--google-line: #747775;"), count("--google-ink: #1f1f1f;")]).toEqual([1, 1, 1]);
    expect([count("--google-fill: #131314;"), count("--google-line: #8e918f;"), count("--google-ink: #e3e3e3;")]).toEqual([2, 2, 2]);
  });

  it("o logotipo, a letra e a licença da letra estão no app", () => {
    for (const file of ["icons/google-g.webp", "fonts/google-sans-6.0.2-500-botao.woff2", "fonts/LICENSE-google-sans.txt"]) {
      expect(existsSync(path.join(root, "public", file)), file).toBe(true);
    }
    expect(css).toContain("/fonts/google-sans-6.0.2-500-botao.woff2");
    expect(statSync(path.join(root, "public/fonts/google-sans-6.0.2-500-botao.woff2")).size).toBeLessThan(10_000);
  });

  it("todo link que leva ao Google usa este botão", () => {
    const found = tsx(path.join(root, "src")).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/<([A-Za-z]+)\b[^<]*?href=[^<]*?\/api\/(?:auth\/google|google\/connect)/g)].map((m) => m[1])
    );
    expect(found.length).toBeGreaterThanOrEqual(5);
    expect([...new Set(found)]).toEqual(["GoogleButton"]);
  });
});
