import { expect, test } from "./fixtures";

test.describe("Alimentação", () => {
  test("ingredientes de casa geram sugestões, sem receitas com alérgenos do atleta", async ({ page }) => {
    await page.goto("/nutricao/geladeira");
    await page.locator("#pantry-items").fill("ovos, banana, aveia, leite, pão francês, tomate, arroz, feijão");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Remover Banana" })).toBeVisible();

    // Só com o que tenho
    await page.goto("/nutricao/receitas?tenho=1");
    await expect(page.locator('a[href^="/nutricao/receitas/"]').first()).toBeVisible();

    // A vitamina com pasta de amendoim nunca aparece para quem tem alergia a amendoim
    await page.goto("/nutricao/receitas");
    await expect(page.getByText(/receitas? escondidas?/)).toBeVisible();
    await expect(page.getByText("Vitamina de banana, aveia e pasta de amendoim")).toHaveCount(0);
  });

  test("substituições da receita não sugerem alérgenos", async ({ page }) => {
    await page.goto("/nutricao/receitas");
    await page.getByText("Mingau de aveia com banana e canela").first().click();
    await page.waitForURL(/\/nutricao\/receitas\/[0-9a-f-]{36}/);
    const main = page.locator("main");
    await expect(main.getByText("Leite sem lactose")).toBeVisible();
    await expect(main.getByText(/amendoim/i)).toHaveCount(0);
  });

  test("lista de compras: adicionar e marcar como comprado", async ({ page }) => {
    await page.goto("/nutricao/compras");
    await page.locator("#shop-items").fill("granola, iogurte natural");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    const mark = page.getByRole("button", { name: /^Marcar granola como comprado$/i });
    await expect(mark).toBeVisible();
    await mark.click();
    await expect(page.getByRole("button", { name: /^Desmarcar granola$/i })).toBeVisible();
  });
});
