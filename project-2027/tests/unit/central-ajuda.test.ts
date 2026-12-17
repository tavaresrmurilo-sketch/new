import { describe, expect, it } from "vitest";
import { HELP_ARTICLES, HELP_CATEGORIES, HELP_FAQ, helpArticle, normalizeSearch, searchHelp } from "@/lib/help/content";
import { describeDevice, isSupportArea, isSupportKind, isSupportStatus } from "@/lib/support-options";

describe("central de ajuda", () => {
  it("artigos completos: endereço único, categoria válida, passo a passo e link só para telas do app", () => {
    const slugs = HELP_ARTICLES.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const a of HELP_ARTICLES) {
      expect(a.slug).toMatch(/^[a-z0-9-]+$/);
      expect(Object.keys(HELP_CATEGORIES)).toContain(a.category);
      expect(a.steps.length, a.slug).toBeGreaterThanOrEqual(2);
      if (a.action) expect(a.action.href, a.slug).toMatch(/^\/(?!\/)/);
    }
    // Toda categoria tem pelo menos um artigo.
    for (const c of Object.keys(HELP_CATEGORIES)) expect(HELP_ARTICLES.some((a) => a.category === c), c).toBe(true);
    expect(HELP_FAQ.length).toBeGreaterThanOrEqual(8);
    expect(helpArticle("importar-ficha")?.title).toMatch(/Importar/);
    expect(helpArticle("nao-existe")).toBeUndefined();
  });

  it("busca sem acentos nem maiúsculas, em títulos, passos, dicas e perguntas", () => {
    expect(normalizeSearch("Notificações no iPhone!")).toBe("notificacoes no iphone");
    const iphone = searchHelp("notificacoes iphone");
    expect(iphone.articles.map((a) => a.slug)).toContain("ativar-notificacoes");
    expect(iphone.faq.some((f) => f.q.includes("iPhone"))).toBe(true);
    expect(searchHelp("FOTO da ficha").articles.map((a) => a.slug)).toContain("importar-ficha");
    expect(searchHelp("calorias").faq.length).toBeGreaterThan(0);
    expect(searchHelp("x")).toEqual({ articles: [], faq: [] });
    expect(searchHelp("palavra-que-nao-existe-em-lugar-nenhum").articles).toEqual([]);
  });

  it("aparelho resumido, sem guardar o texto completo do navegador", () => {
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1")).toBe("iPhone (iOS 17.4) · Safari");
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36")).toBe("Android (Android 14) · Chrome");
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 Edg/126.0")).toBe("Windows · Edge");
    expect(describeDevice(null)).toBeNull();
    expect(isSupportKind("problema") && isSupportStatus("respondido") && isSupportArea("treino")).toBe(true);
    expect(isSupportKind("constructor")).toBe(false);
  });
});
