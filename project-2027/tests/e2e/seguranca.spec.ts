import { expect, test } from "./fixtures";
import { birthDateForAge, E2E } from "./env";

// Sem sessão: visitante anônimo.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Acesso e segurança", () => {
  test("rotas internas exigem login", async ({ page }) => {
    await page.goto("/treino");
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("senha errada não entra", async ({ page }) => {
    await page.goto("/entrar");
    await page.fill("#email", E2E.person.email);
    await page.fill("#password", "senha-errada-123");
    await page.locator("button[type=submit]").click();
    await expect(page.getByText(/E-mail ou senha incorretos|incorret/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("páginas públicas: apresentação, termos e privacidade", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: /Criar conta/ }).first()).toBeVisible();
    await page.goto("/termos");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Termos de Uso");
    await page.goto("/privacidade");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Política de Privacidade");
    await expect(page.getByText(/LGPD/).first()).toBeVisible();
  });

  test("cadastro aberto, com barreiras contra robôs e e-mails temporários", async ({ page }) => {
    await page.goto("/cadastro");
    await expect(page.locator("#code")).toHaveCount(E2E.remote && E2E.signupCode ? 1 : 0);
    // O campo-isca existe mas fica fora da tela para pessoas.
    await expect(page.locator("#website")).toBeAttached();
    await expect(page.locator("#website")).not.toBeInViewport();
    await page.fill("#name", "Visitante");
    await page.fill("#email", "visitante@mailinator.com");
    await page.fill("#password", "visitante-2027");
    await page.fill("#birthDate", birthDateForAge(25));
    await page.check("#acceptTerms");
    await page.check("#healthConsent");
    if (E2E.remote && E2E.signupCode) await page.fill("#code", E2E.signupCode);
    await page.waitForTimeout(3_500);
    await page.locator("button[type=submit]").click();
    await expect(page.getByText("Use um e-mail pessoal válido. E-mails temporários não são aceitos.")).toBeVisible();
    await expect(page).toHaveURL(/\/cadastro/);
  });

  test("robôs que enviam o formulário na hora são barrados", async ({ page }) => {
    await page.goto("/cadastro");
    await page.fill("#name", "Robô");
    await page.fill("#email", `robo.${Date.now()}@example.com`);
    await page.fill("#password", "robo-2027-ok");
    await page.fill("#birthDate", birthDateForAge(30));
    await page.check("#acceptTerms");
    await page.check("#healthConsent");
    if (E2E.remote && E2E.signupCode) await page.fill("#code", E2E.signupCode);
    await page.locator("button[type=submit]").click();
    await expect(page.getByText(/Não foi possível criar a conta agora/)).toBeVisible();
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
