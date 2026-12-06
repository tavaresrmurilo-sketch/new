import { expect, test } from "./fixtures";

test.describe("App instalável (PWA)", () => {
  test("manifesto com ícones, atalhos e abertura em tela cheia", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/hoje");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    expect(manifest.shortcuts.length).toBeGreaterThanOrEqual(1);
  });

  test("service worker ativo e tela offline sem conexão", async ({ page, context }) => {
    await page.goto("/hoje");
    const active = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(active).toBe(true);

    // Garante que o service worker já controla a página antes de cortar a rede.
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    await context.setOffline(true);
    await page.goto("/evolucao").catch(() => {});
    await expect(page.getByRole("heading", { name: "Sem conexão" })).toBeVisible();
    await context.setOffline(false);
  });

  test("ajustes mostram o estado real das notificações e integrações", async ({ page }) => {
    await page.goto("/ajustes#notificacoes");
    // Sem chaves VAPID no servidor de testes: o app explica como configurar em vez de fingir que funciona.
    await expect(page.getByText("Notificações não configuradas no servidor")).toBeVisible();
    await expect(page.locator("#integracoes").getByText(/Não configurado no servidor/)).toBeVisible();
  });

  test("exportação dos dados em JSON", async ({ page }) => {
    const res = await page.request.get("/api/export");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="project-2027-dados-/);
    const data = await res.json();
    expect(JSON.stringify(data)).toContain("Rafa Teste");
  });
});
