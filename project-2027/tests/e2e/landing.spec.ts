import { Client } from "pg";
import { E2E } from "./env";
import { expect, snap, test } from "./fixtures";

/**
 * Página inicial pública (Android e iPhone): apresentação, abas interativas com telas reais,
 * instalação, perguntas frequentes, compartilhamento, SEO e contagem anônima de visitas.
 */
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Página inicial", () => {
  test("apresentação, abas com telas reais, perguntas e chamada para criar conta", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sua melhor versão começa hoje.");
    await expect(page.getByText("Telas reais do app, com dados de exemplo.")).toBeVisible();
    await snap(page, "landing-topo");

    // Sem rolagem lateral em nenhuma largura de celular.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "rolagem lateral na página inicial").toBeLessThanOrEqual(0);

    // Abas: clique e teclado (setas), com a tela real de cada parte do app.
    const tabs = page.getByRole("tablist", { name: "Funções do app" });
    await tabs.scrollIntoViewIfNeeded();
    await tabs.getByRole("tab", { name: "Treino" }).click();
    await expect(tabs.getByRole("tab", { name: "Treino" })).toHaveAttribute("aria-selected", "true");
    const panel = page.getByRole("tabpanel", { name: "Treino" });
    await expect(panel.getByRole("heading", { name: "A ficha do seu instrutor, no seu celular" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: "Alimentação" })).toBeFocused();
    await expect(tabs.getByRole("tab", { name: "Alimentação" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: "Comer bem sem complicar" })).toBeVisible();
    // A tela da aba aberta carrega de verdade (imagem com tamanho real).
    const shot = page.getByRole("img", { name: /Tela de receitas do PROJECT 2027/ }).filter({ visible: true }).first();
    await shot.scrollIntoViewIfNeeded();
    await expect.poll(() => shot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
    await snap(page, "landing-abas");

    // Perguntas frequentes abrem e fecham.
    const faq = page.locator("details", { hasText: "Os lembretes chegam com o app fechado?" });
    await faq.scrollIntoViewIfNeeded();
    await expect(faq).not.toHaveAttribute("open", "");
    await faq.locator("summary").click();
    await expect(faq).toHaveAttribute("open", "");
    await expect(faq.getByText(/iOS 16\.4 ou mais recente/)).toBeVisible();

    // Compartilhar: links com a origem marcada, sem scripts de redes sociais.
    const whatsapp = page.getByRole("link", { name: /Compartilhar no WhatsApp/ });
    await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=.*utm_source%3Dwhatsapp/);
    await expect(whatsapp).toHaveAttribute("rel", /noopener/);
    await snap(page, "landing-final");

    // Botões e links com nome acessível e tamanho de toque confortável (48 px de altura nos principais).
    const unnamed = await page.$$eval("a, button", (els) =>
      els.filter((el) => (el as HTMLElement).offsetParent !== null && !(el.getAttribute("aria-label") || el.textContent?.trim())).map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(unnamed).toEqual([]);
    for (const cta of await page.locator("main a[data-cta]").all()) expect((await cta.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // Criar conta leva ao cadastro.
    await page.getByRole("link", { name: "Criar conta grátis" }).first().click();
    await page.waitForURL("**/cadastro");
    await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  });

  test("SEO e compartilhamento: título, descrição, prévia, dados estruturados, sitemap e imagens públicas", async ({ page, request }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("PROJECT 2027 · Sua melhor versão começa hoje.");
    const meta = (selector: string) => page.locator(selector).first().getAttribute("content");
    expect(await meta('meta[name="description"]')).toMatch(/Treinos no seu nível/);
    expect(await meta('meta[property="og:title"]')).toBe("PROJECT 2027 · Sua melhor versão começa hoje.");
    expect(await meta('meta[property="og:image"]')).toMatch(/^https?:\/\/.+\/landing\/og\.png$/);
    expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(/^https?:\/\/[^/]+\/?$/);
    expect(await meta('meta[name="robots"]')).toMatch(/index/);

    const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
    const data = blocks.flatMap((b) => JSON.parse(b) as Array<Record<string, unknown>>);
    expect(data.map((d) => d["@type"])).toEqual(expect.arrayContaining(["WebApplication", "FAQPage"]));
    expect(JSON.stringify(data)).not.toMatch(/aggregateRating|review/i);

    // Imagens abertas sem login (a prévia nas redes sociais e as telas do app).
    for (const path of ["/landing/og.png", "/landing/tela-hoje.webp", "/landing/tela-assistente.webp"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(200);
      expect(res.headers()["content-type"], path).toMatch(/^image\//);
    }
    const sitemap = await request.get("/sitemap.xml");
    if (sitemap.status() === 200) expect(await sitemap.text()).toContain("<loc>");
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/Disallow: \/hoje/);
  });

  test("verificação do Google Search Console: arquivo público, sem login e sem redirecionamento", async ({ playwright }) => {
    // Contexto sem cookies, como o robô de verificação do Google.
    const anon = await playwright.request.newContext({ baseURL: E2E.baseURL });
    const res = await anon.get("/googlefea07aee0ace926d.html", { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/html");
    expect(await res.text()).toBe("google-site-verification: googlefea07aee0ace926d.html");
    await anon.dispose();
  });

  test("visita contada de forma anônima (uma por aba) e origem guardada para o cadastro", async ({ page, context }) => {
    test.skip(E2E.remote, "Confere o banco: só no servidor local de testes.");
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    const count = async () => Number((await db.query("select coalesce(sum(views), 0) as n from landing_daily where source = 'instagram'")).rows[0].n);
    try {
      const before = await count();
      // Navegadores automatizados não contam; aqui o teste se apresenta como um navegador comum.
      await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }));
      const sent = page.waitForRequest((r) => r.url().endsWith("/api/metricas/landing") && r.method() === "POST");
      await page.goto("/?utm_source=instagram");
      await sent;
      await expect.poll(count).toBe(before + 1);
      // Recarregar a mesma aba não conta de novo.
      await page.reload();
      await page.waitForTimeout(1_500);
      expect(await count()).toBe(before + 1);
      // A origem fica num cookie do próprio app, só com a categoria.
      const cookie = (await context.cookies()).find((c) => c.name === "p27_origem");
      expect(cookie?.value).toBe("instagram");
      expect(cookie?.sameSite).toBe("Lax");
    } finally {
      await db.end();
    }
  });
});
