import { writeFileSync } from "node:fs";
import { expect, SETTINGS_PATHS, snap, test } from "./fixtures";

/**
 * Auditoria de todas as telas do app (no Android e no iPhone 13 Pro Max): sem erros de JavaScript,
 * sem respostas 5xx, sem rolagem lateral, todo botão/link com nome acessível e nenhum texto das
 * versões antigas. Alvos de toque pequenos e telas sem conteúdo ficam num relatório à parte.
 */
const ROUTES = [
  "/hoje",
  "/agenda",
  "/agenda/rotina",
  "/agenda/tarefas",
  "/treino",
  "/treino/fichas",
  "/treino/historico",
  "/treino/exercicios",
  "/treino/importar",
  "/treino/evolucao",
  "/nutricao",
  "/nutricao/receitas",
  "/nutricao/diario",
  "/nutricao/agua",
  "/nutricao/geladeira",
  "/nutricao/compras",
  "/recuperacao",
  "/recuperacao/sono",
  "/recuperacao/mobilidade",
  "/evolucao",
  "/evolucao/conquistas",
  "/evolucao/ranking",
  "/evolucao/diario",
  "/evolucao/metas",
  "/evolucao/recordes",
  "/evolucao/relatorio",
  "/evolucao/relatorio?periodo=mes",
  "/assistente",
  ...SETTINGS_PATHS,
  "/ajustes/lembretes",
  "/convites",
  "/notificacoes",
  "/nutricao/mes",
  "/nutricao/historico",
  "/ajuda",
  "/ajuda/contato",
  "/ajuda/solicitacoes",
  "/personalizar",
  "/familia",
];

// Termos das primeiras versões (esportes de um usuário específico) que não podem aparecer para ninguém.
const OLD_TERMS = /saltos? ornamenta|trampolim|plataforma de \d|clube|técnic[oa] responsável|competiç/i;

test.describe("Auditoria de telas", () => {
  test("todas as telas: sem erros, sem rolagem lateral, nomes acessíveis e sem textos antigos", async ({ page }, info) => {
    test.setTimeout(600_000);
    const problems: string[] = [];
    const notes: string[] = [];
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const text = m.text();
      // Recursos externos opcionais (ex.: catálogo de alimentos) podem falhar sem afetar o app.
      if (/Failed to load resource: the server responded with a status of (401|403|404)/.test(text)) return;
      problems.push(`${new URL(page.url()).pathname}: erro no console: ${text.slice(0, 160)}`);
    });
    page.on("response", (r) => {
      if (r.status() >= 500) problems.push(`${new URL(page.url()).pathname}: HTTP ${r.status()} em ${new URL(r.url()).pathname}`);
    });

    const routes = [...ROUTES];
    await page.goto("/nutricao/receitas");
    const recipe = await page.locator('main a[href^="/nutricao/receitas/"]').first().getAttribute("href");
    if (recipe) routes.push(recipe);
    await page.goto("/treino/fichas");
    const plan = await page.locator('main a[href^="/treino/fichas/"]').first().getAttribute("href");
    if (plan) routes.push(plan);
    await page.goto("/recuperacao/mobilidade");
    const routine = await page.locator('main a[href^="/recuperacao/mobilidade/"]').first().getAttribute("href");
    if (routine) routes.push(routine);

    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      // Espera o esqueleto de carregamento dar lugar ao conteúdo (no servidor real a tela chega em partes).
      await expect(page.locator('[role="status"][aria-label="Carregando"]')).toHaveCount(0, { timeout: 30_000 });
      const found = await page.evaluate((oldTerms) => {
        const out: { hard: string[]; soft: string[] } = { hard: [], soft: [] };
        const root = document.documentElement;
        const vw = root.clientWidth;
        if (root.scrollWidth > vw + 1 || document.body.scrollWidth > vw + 1) out.hard.push(`rolagem lateral (${Math.max(root.scrollWidth, document.body.scrollWidth)} px > ${vw} px)`);
        const visible = (el: Element) => {
          // Conteúdo de seções recolhidas (<details> fechado) não está na tela.
          const closed = el.closest("details:not([open])");
          if (closed && !el.closest("summary")) return false;
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
        };
        const nameOf = (el: Element) => {
          const label = el.getAttribute("aria-label") ?? "";
          const by = (el.getAttribute("aria-labelledby") ?? "")
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? "")
            .join(" ");
          const alt = [...el.querySelectorAll("img[alt]")].map((i) => i.getAttribute("alt")).join(" ");
          return `${label} ${by} ${(el as HTMLElement).innerText || el.textContent || ""} ${el.getAttribute("title") ?? ""} ${alt}`.trim();
        };
        for (const el of document.querySelectorAll('main button, main a[href], main [role="button"], nav button, nav a[href]')) {
          if (!visible(el)) continue;
          if (!nameOf(el)) out.hard.push(`${el.tagName.toLowerCase()} sem nome acessível (${(el as HTMLElement).outerHTML.slice(0, 90)})`);
          const r = el.getBoundingClientRect();
          // Link de texto no meio da frase, ou com camada invisível que estende a área de toque (::before/::after).
          const inline =
            (el.tagName === "A" && getComputedStyle(el).display === "inline") ||
            getComputedStyle(el, "::after").position === "absolute" ||
            getComputedStyle(el, "::before").position === "absolute";
          if (!inline && (r.height < 32 || r.width < 32)) out.soft.push(`alvo de toque pequeno ${Math.round(r.width)}×${Math.round(r.height)}: ${nameOf(el).slice(0, 40)}`);
        }
        const text = document.querySelector("main")?.innerText ?? "";
        const old = text.match(new RegExp(oldTerms, "i"));
        if (old) out.hard.push(`texto antigo: "${old[0]}"`);
        if (text.trim().length < 40) out.soft.push("tela quase vazia");
        return out;
      }, OLD_TERMS.source);
      problems.push(...found.hard.map((p) => `${route}: ${p}`));
      notes.push(...found.soft.map((p) => `${route}: ${p}`));
      await snap(page, `tela${route.replace(/\//g, "-")}`);
    }

    if (process.env.E2E_SCREENSHOTS) writeFileSync(`${process.env.E2E_SCREENSHOTS}/auditoria-${info.project.name}.txt`, [...problems, "--- observações ---", ...notes].join("\n"));
    expect(problems).toEqual([]);
  });

  test("nenhum link interno quebrado em todas as telas", async ({ page }, info) => {
    test.skip(info.project.name !== "android", "Uma vez só (os links são os mesmos em todos os aparelhos).");
    test.setTimeout(600_000);
    const links = new Map<string, string>();
    for (const route of ROUTES) {
      await page.goto(route);
      for (const href of await page.locator('a[href^="/"]').evaluateAll((els) => els.map((a) => a.getAttribute("href") ?? ""))) {
        const path = href.split("#")[0]!;
        // Downloads e páginas que mudam algo ao abrir ficam de fora.
        if (!path || path.startsWith("/api/") || path.startsWith("/notificacoes/abrir/") || links.has(path)) continue;
        links.set(path, route);
      }
    }
    const broken: string[] = [];
    for (const [path, from] of links) {
      const res = await page.request.get(path, { maxRedirects: 5 });
      if (res.status() >= 400) broken.push(`${path} (em ${from}): HTTP ${res.status()}`);
    }
    expect(links.size).toBeGreaterThan(30);
    expect(broken).toEqual([]);
  });
});
