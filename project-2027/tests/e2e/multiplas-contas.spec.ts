import { devices, type Browser, type Page } from "@playwright/test";
import { birthDateForAge, E2E } from "./env";
import { expect, serverAction, test } from "./fixtures";
import { linkFromInbox } from "./mail";

/**
 * Várias contas usando o app ao mesmo tempo (aparelhos diferentes): cada uma vê só os próprios
 * dados. Só no servidor local (no publicado, criaria contas demais por dia a partir do mesmo IP).
 */
test.describe("Várias contas ao mesmo tempo", () => {
  test.skip(E2E.remote, "Executado só no servidor local de testes.");
  test.setTimeout(150_000);

  async function newAccount(browser: Browser, n: number): Promise<{ page: Page; close: () => Promise<void> }> {
    // Sessão vazia explícita: sem isso, o Playwright aplica a sessão padrão do projeto (a conta principal).
    const context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: E2E.timezone,
      baseURL: E2E.baseURL,
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    try {
      return await signUp(page, n, () => context.close());
    } catch (error) {
      await page.screenshot({ path: test.info().outputPath(`conta-${n}.png`) }).catch(() => {});
      throw new Error(`Conta ${n} parou em ${page.url()}: ${error instanceof Error ? error.message : error}`);
    }
  }

  async function signUp(page: Page, n: number, close: () => Promise<void>): Promise<{ page: Page; close: () => Promise<void> }> {
    const email = `simultanea.${n}.${Date.now().toString(36)}@example.com`;
    await page.goto("/cadastro");
    const loaded = Date.now();
    await page.fill("#name", `Pessoa ${n}`);
    await page.fill("#email", email);
    await page.fill("#password", `simultanea-${n}-2027`);
    await page.fill("#birthDate", birthDateForAge(20 + n));
    await page.check("#acceptTerms");
    await page.check("#healthConsent");
    await page.waitForTimeout(Math.max(0, 3_600 - (Date.now() - loaded)));
    await page.locator("button[type=submit]").click();
    await page.waitForURL(/\/(onboarding|confirme-seu-email)/);
    if (page.url().includes("confirme-seu-email")) {
      await page.goto(await linkFromInbox(page.request, email, "/verificar-email"));
      await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
      await page.waitForURL("**/onboarding");
    }
    await page.getByText("Saúde e bem-estar", { exact: true }).click();
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Começar" }).click();
    await page.waitForURL("**/hoje");
    return { page, close };
  }

  test("4 contas em paralelo: cada uma registra água e planeja a semana sem misturar dados", async ({ browser }) => {
    const accounts = await Promise.all([1, 2, 3, 4].map((n) => newAccount(browser, n)));
    // Cada conta registra uma quantidade diferente de água, todas ao mesmo tempo.
    const amounts = ["200 ml", "300 ml", "500 ml", "200 ml"];
    await Promise.all(
      accounts.map(async ({ page }, i) => {
        await page.goto("/recuperacao");
        await serverAction(page, () => page.getByRole("button", { name: amounts[i]! }).first().click());
        if (i === 3) await serverAction(page, () => page.getByRole("button", { name: "300 ml" }).first().click());
      }),
    );
    const expected = ["0,2", "0,3", "0,5", "0,5"];
    await Promise.all(
      accounts.map(async ({ page }, i) => {
        await page.reload();
        const total = page.locator("p", { has: page.getByText(/^de [\d,]+ L$/) }).first().locator("span").first();
        await expect(total).toHaveText(expected[i]!);
      }),
    );
    // Planejar a semana ao mesmo tempo nas 4 contas.
    await Promise.all(
      accounts.map(async ({ page }) => {
        await page.goto("/nutricao");
        await page.getByRole("button", { name: "Planejar semana" }).click();
        await expect(page.locator("[data-sonner-toast]").first()).toContainText(/refeiç(ão|ões) planejadas? para os próximos 7 dias/);
      }),
    );
    // Cada conta exporta só os próprios dados.
    await Promise.all(
      accounts.map(async ({ page }, i) => {
        const res = await page.request.get("/api/export");
        const data = await res.json();
        expect(data.user.name).toBe(`Pessoa ${i + 1}`);
        expect(JSON.stringify(data)).not.toMatch(new RegExp(`Pessoa (${[1, 2, 3, 4].filter((n) => n !== i + 1).join("|")})\\b`));
      }),
    );
    await Promise.all(accounts.map((a) => a.close()));
  });
});
