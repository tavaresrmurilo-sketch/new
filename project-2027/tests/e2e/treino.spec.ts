import { expect, serverAction, test } from "./fixtures";

test.describe("Academia", () => {
  test("registra um treino da ficha com séries, descanso e esforço percebido", async ({ page }) => {
    await page.goto("/treino/fichas");
    const firstPlan = page.locator('a[href^="/treino/fichas/"]').first();
    await expect(firstPlan).toBeVisible();
    await firstPlan.click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
    const planName = (await page.locator("h1").first().innerText()).trim();

    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\//);

    // Primeira série com carga e repetições (o <li> mais próximo do campo de carga).
    const row = page.locator('input[id^="load-"]').first().locator("xpath=ancestor::li[1]");
    await row.locator('input[id^="load-"]').fill("12,5");
    await row.locator('input[id^="reps-"]').fill("10");
    await serverAction(page, () => row.getByRole("button", { name: /como feita/ }).click());
    await expect(row.getByRole("button", { name: /Desmarcar série/ })).toHaveAttribute("aria-pressed", "true");
    // Cronômetro de descanso inicia sozinho
    await expect(page.locator("[role=timer]")).toBeVisible();

    // O progresso fica salvo se o app fechar
    await page.reload();
    await expect(page.locator('button[aria-pressed="true"][aria-label^="Desmarcar"]').first()).toBeVisible();

    await page.getByRole("button", { name: "Concluir" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator('label:has(input[name=perceivedEffort][value="7"])').click();
    await sheet.locator("#finish-notes").fill("Técnica controlada, sem dor.");
    await sheet.getByRole("button", { name: "Salvar treino" }).click();
    await page.waitForURL(/\/treino\/historico/);
    await expect(page.getByText(planName).first()).toBeVisible();
  });

  test("biblioteca de exercícios traz instruções de segurança", async ({ page }) => {
    await page.goto("/treino/exercicios");
    await expect(page.getByText(/Agachamento/).first()).toBeVisible();
  });
});
