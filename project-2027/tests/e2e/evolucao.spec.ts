import { expect, test } from "./fixtures";

test.describe("Evolução esportiva", () => {
  test("competição com resultado e medalha aparece na galeria", async ({ page }) => {
    await page.goto("/evolucao/competicoes");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#cf-name").fill("Torneio Regional de Verão");
    await sheet.locator("#cf-loc").fill("Parque Aquático Municipal");
    await sheet.locator("#cf-start").fill("2026-11-21");
    await sheet.locator("#cf-level").selectOption("estadual");
    await sheet.locator("#cf-status").selectOption("concluida");
    await sheet.getByRole("button", { name: "Cadastrar competição" }).click();
    await page.waitForURL(/\/evolucao\/competicoes\/[0-9a-f-]{36}/);

    await page.getByRole("button", { name: "Resultado" }).click();
    const result = page.getByRole("dialog");
    await result.locator("#rf-event").selectOption("trampolim_3m");
    await result.locator("#rf-place").fill("2");
    await result.locator("#rf-total").fill("285,40");
    await result.locator("#rf-medal").selectOption("prata");
    await result.getByRole("button", { name: "Registrar resultado" }).click();
    await expect(result).toBeHidden();
    await expect(page.getByText("285,40").first()).toBeVisible();

    await page.goto("/evolucao/medalhas");
    await expect(page.getByText("Torneio Regional de Verão").first()).toBeVisible();
  });

  test("nota do salto é calculada descartando a maior e a menor nota", async ({ page }) => {
    await page.goto("/evolucao/saltos");
    await page.locator("#df-code").fill("105B");
    await page.locator("#df-dd").fill("2,4");
    const judges = page.locator("input[name=judges]");
    const scores = ["6,5", "7", "6,5", "7,5", "6"];
    for (let i = 0; i < scores.length; i++) await judges.nth(i).fill(scores[i]);
    await page.getByRole("button", { name: "Registrar salto" }).click();
    // (6,5 + 7 + 6,5) × 2,4 = 48,00
    await expect(page.getByText("48,00").first()).toBeVisible();
  });
});
