import { expect, test } from "./fixtures";
import { E2E } from "./env";

// Sem sessão: visitante anônimo.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Acesso e segurança", () => {
  test("rotas internas exigem login", async ({ page }) => {
    await page.goto("/treino");
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("senha errada não entra", async ({ page }) => {
    await page.goto("/entrar");
    await page.fill("#email", E2E.athlete.email);
    await page.fill("#password", "senha-errada-123");
    await page.locator("button[type=submit]").click();
    await expect(page.getByText(/E-mail ou senha incorretos|incorret/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("depois da conta principal, novos cadastros exigem o código de convite", async ({ page }) => {
    await page.goto("/cadastro");
    await expect(page.locator("#code")).toBeVisible();
    await page.fill("#name", "Visitante");
    await page.fill("#email", "visitante@example.com");
    await page.fill("#password", "visitante-2027");
    await page.fill("#code", "codigo-errado");
    await page.locator("button[type=submit]").click();
    await expect(page.getByText("Código de convite inválido.")).toBeVisible();
  });

  test("APIs protegidas recusam acesso anônimo", async ({ request }) => {
    expect((await request.get("/api/export")).status()).toBe(401);
    const push = await request.post("/api/push/subscription", { data: { subscription: { endpoint: "https://example.com/x", keys: { p256dh: "a", auth: "b" } } } });
    expect([401, 403]).toContain(push.status());
    expect((await request.post("/api/assistant", { data: { message: "oi" } })).status()).toBeGreaterThanOrEqual(400);
  });

  test("cron só roda com o segredo correto", async ({ request }) => {
    expect((await request.get("/api/cron/reminders")).status()).toBe(401);
    expect((await request.get("/api/cron/reminders", { headers: { authorization: "Bearer errado" } })).status()).toBe(401);
    const ok = await request.get("/api/cron/reminders", { headers: { authorization: `Bearer ${E2E.cronSecret}` } });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true });
    const daily = await request.get("/api/cron/daily", { headers: { authorization: `Bearer ${E2E.cronSecret}` } });
    expect(daily.status()).toBe(200);
  });

  test("health check confirma o banco", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true, database: "ok" });
  });
});
