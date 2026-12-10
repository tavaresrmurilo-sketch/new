import { expect, test } from "./fixtures";
import { E2E } from "./env";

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
    const push = page.locator("#notificacoes");
    if (E2E.expect.push) {
      // Chaves VAPID no servidor: o aparelho pode ativar (ou o navegador bloqueou), nunca "não configuradas".
      await expect(push.getByText(/Ativar notificações neste aparelho|Desativadas neste aparelho|Notificações bloqueadas neste navegador|Ativas neste aparelho/).first()).toBeVisible();
      await expect(push.getByText("Notificações não configuradas no servidor")).toHaveCount(0);
    } else {
      // Sem chaves VAPID no servidor de testes: o app explica como configurar em vez de fingir que funciona.
      await expect(push.getByText("Notificações não configuradas no servidor")).toBeVisible();
    }

    const google = page.locator("#integracoes");
    if (E2E.expect.google) {
      await expect(google.getByRole("link", { name: "Conectar Google Agenda" })).toBeVisible();
      // O botão leva ao consentimento do Google pedindo só a agenda e voltando para este app.
      const res = await page.request.get("/api/google/connect", { maxRedirects: 0 });
      expect([302, 303, 307]).toContain(res.status());
      const target = new URL(res.headers()["location"]);
      expect(target.origin).toBe("https://accounts.google.com");
      expect(target.searchParams.get("redirect_uri")).toBe(`${E2E.baseURL}/api/google/callback`);
      expect(target.searchParams.get("scope")).toContain("calendar");
      expect(target.searchParams.get("state")).toBeTruthy();
    } else {
      await expect(google.getByText(/Não configurado no servidor/)).toBeVisible();
    }
  });

  test("exportação dos dados em JSON", async ({ page }) => {
    const res = await page.request.get("/api/export");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="project-2027-dados-/);
    const data = await res.json();
    expect(JSON.stringify(data)).toContain("Rafa Teste");
  });
});
