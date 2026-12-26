import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { itemFrame } from "@/components/shell/route-skeleton";
import { hasFixedTop } from "@/components/shell/section-top";

const root = path.join(process.cwd(), "src", "app", "(app)");
/** Telas com estrutura própria: não usam o título padrão. */
const OWN = ["/hoje", "/assistente"];

const screens = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => {
    const folder = path.dirname(file).split(path.sep).join("/");
    const source = readdirSync(path.join(root, folder), { encoding: "utf8" })
      .filter((name) => name.endsWith(".tsx"))
      .map((name) => readFileSync(path.join(root, folder, name), "utf8"))
      .join("\n");
    return { route: `/${folder}`, page: readFileSync(path.join(root, file), "utf8"), source };
  });

describe("a estrutura de espera é a da tela que vai chegar", () => {
  it("encontra as telas do app", () => {
    expect(screens.length).toBeGreaterThan(35);
  });

  it("tela com endereço fixo usa o título que a estrutura já mostra", () => {
    for (const { route, page } of screens) {
      if (route.includes("[") || OWN.includes(route)) continue;
      expect(page, route).toContain(`path="${route}"`);
      expect(hasFixedTop(route), route).toBe(true);
      // Título, abas e "Voltar" vêm do mesmo componente; repetidos na tela, sairiam do lugar.
      expect(page, route).not.toMatch(/<(PageHeader|BackLink|(Agenda|Treino|Nutri|Evo|Rec)Nav)\b/);
    }
  });

  it("tela de um item: a estrutura começa com o lugar do “Voltar” só quando a tela tem", () => {
    const items = screens.filter(({ route }) => route.includes("["));
    expect(items.length).toBeGreaterThan(5);
    for (const { route, source } of items) {
      const opened = route.replace(/\[\w+\]/g, "um-item");
      expect(hasFixedTop(opened), route).toBe(false);
      expect(itemFrame(opened) !== null, route).toBe(/<BackLink\b|className=\{BACK_LINK\}/.test(source));
      if (itemFrame(opened)) expect(source, route).toContain(`"${itemFrame(opened)}`);
    }
  });
});
