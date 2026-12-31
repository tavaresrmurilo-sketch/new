import { expect, test } from "./fixtures";
import { E2E } from "./env";

// Sem sessão: visitante anônimo.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Acesso e segurança", () => {
  test("rotas internas exigem login", async ({ page }) => {
    await page.goto("/treino");
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("senha errada não entra; código errado também não", async ({ page }) => {
    await page.goto("/entrar");
    const withCode = (await page.getByRole("button", { name: "Receber código de acesso" }).count()) > 0;
    if (withCode) await page.getByText("Prefere entrar com a sua senha?").click();
    await page.fill(withCode ? "#senha-email" : "#email", E2E.person.email);
    await page.fill(withCode ? "#senha-password" : "#password", "senha-errada-123");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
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
    // O que a verificação do Google confere: o nome novo e o antigo, o uso dos dados e a declaração de uso limitado.
    await expect(page.getByText("NEXVITA é o novo nome do PROJECT 2027").first()).toBeVisible();
    await page.goto("/privacidade#google");
    const google = page.locator("#google");
    await expect(google.getByRole("heading", { name: "6. Dados da sua conta Google" })).toBeInViewport();
    await expect(google).toContainText("including the Limited Use requirements");
    await expect(google).toContainText("não são usados para criar, treinar ou melhorar modelos");
    await expect(google.getByRole("link", { name: "Google API Services User Data Policy" })).toHaveAttribute("href", "https://developers.google.com/terms/api-services-user-data-policy");
  });

  test("cadastro aberto, com barreiras contra robôs e e-mails temporários", async ({ page }) => {
    await page.goto("/cadastro");
    // Formulário curto: só o e-mail neste passo (nada de senha, nome ou código de convite).
    await expect(page.locator("#password")).toHaveCount(0);
    await expect(page.locator("#name")).toHaveCount(0);
    // O campo-isca existe mas fica fora da tela para pessoas.
    await expect(page.locator("#website")).toBeAttached();
    await expect(page.locator("#website")).not.toBeInViewport();
    await page.fill("#email", "visitante@mailinator.com");
    await page.getByRole("button", { name: "Criar conta com e-mail" }).click();
    await expect(page.getByText("Use um e-mail pessoal válido. E-mails temporários não são aceitos.")).toBeVisible();
    await expect(page).toHaveURL(/\/cadastro/);
  });

  test("robôs que preenchem o campo-isca são barrados", async ({ page }) => {
    await page.goto("/cadastro");
    await page.locator("#website").evaluate((el: HTMLInputElement) => (el.value = "http://spam.example"));
    await page.fill("#email", `robo.${Date.now()}@example.com`);
    await page.getByRole("button", { name: "Criar conta com e-mail" }).click();
    await expect(page.getByText(/Não foi possível enviar o código agora/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Digite o código" })).toHaveCount(0);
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
