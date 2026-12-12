import { expect, test } from "./fixtures";
import { todayInTestZone } from "./env";

test.describe("Alimentação", () => {
  test("ingredientes de casa geram sugestões, sem receitas com alérgenos da pessoa", async ({ page }) => {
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

  test("planejar a semana em um toque gera refeições e a lista de compras", async ({ page }) => {
    await page.goto("/nutricao");
    await expect(page.getByText("Planejamento da semana")).toBeVisible();
    await expect(page.getByText("Hidratação", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Planejar semana" }).click();
    const toast = page.locator("[data-sonner-toast]").first();
    await expect(toast).toContainText(/refeiç(ão|ões) planejadas? para os próximos 7 dias/);
    // De novo: nada é duplicado.
    await page.getByRole("button", { name: "Planejar semana" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText("A semana já está toda planejada.")).toBeVisible();

    // Nenhuma refeição planejada usa receita com amendoim (alergia informada no cadastro).
    await page.goto(`/agenda?d=${todayInTestZone(1)}`);
    await expect(page.getByText("Almoço", { exact: true }).first()).toBeVisible();
    await expect(page.locator("main").getByText(/amendoim/i)).toHaveCount(0);
    await page.goto("/nutricao/compras");
    await expect(page.getByRole("button", { name: /^Marcar .+ como comprado$/i }).first()).toBeVisible();
  });

  test("filtros de receitas acessíveis, vegetarianas e veganas", async ({ page }) => {
    await page.goto("/nutricao/receitas");
    await page.getByRole("link", { name: "Acessíveis" }).click();
    await page.waitForURL(/acessivel=1/);
    await expect(page.getByRole("link", { name: "Acessíveis" })).toHaveAttribute("aria-current", "true");
    await expect(page.locator('a[href^="/nutricao/receitas/"]').first()).toBeVisible();
    await page.getByRole("link", { name: "Veganas" }).click();
    await page.waitForURL(/vegano=1/);
    await expect(page.getByRole("link", { name: "Veganas" })).toHaveAttribute("aria-current", "true");
    await expect(page.locator("main").getByText(/\bovos?\b|frango|leite de vaca/i)).toHaveCount(0);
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
