import { expect, snap, test } from "./fixtures";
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
    await expect(page.getByRole("heading", { level: 1, name: "Mingau de aveia com banana e canela" })).toBeVisible();
    await snap(page, "receita-detalhe");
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

  test("trocar uma refeição planejada por outra opção da mesma refeição", async ({ page }) => {
    await page.goto(`/nutricao?d=${todayInTestZone(1)}`);
    const swap = page.getByRole("button", { name: /^Trocar / }).first();
    await expect(swap).toBeVisible();
    const oldTitle = (await swap.getAttribute("aria-label"))!.replace(/^Trocar /, "");
    await swap.click();
    const sheet = page.getByRole("dialog", { name: "Trocar refeição" });
    await expect(sheet).toBeVisible();
    await snap(page, "alimentacao-trocar-refeicao");
    const choose = sheet.getByRole("button", { name: /^Trocar por / }).first();
    const newTitle = (await choose.getAttribute("aria-label"))!.replace(/^Trocar por /, "");
    expect(newTitle).not.toBe(oldTitle);
    await choose.click();
    await expect(page.locator("[data-sonner-toast]").getByText(`Trocada por ${newTitle}.`)).toBeVisible();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: `Trocar ${newTitle}` }).first()).toBeVisible();
  });

  test("filtros de receitas: atalhos, folha de filtros, etiquetas removíveis e 'mostrar mais'", async ({ page }) => {
    await page.goto("/nutricao/receitas");
    // Beterraba foi marcada como "não gosto" no cadastro: essas receitas ficam de fora, com aviso.
    await expect(page.getByText(/marcou como “não gosto”/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Mostrar mais receitas" })).toBeVisible();
    await snap(page, "receitas-lista");

    await page.getByRole("link", { name: "Custo baixo", exact: true }).click();
    await page.waitForURL(/custo=1/);
    await expect(page.getByRole("link", { name: "Custo baixo", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(page.locator('a[href^="/nutricao/receitas/"]').first()).toBeVisible();

    await page.getByRole("button", { name: /^Filtros/ }).click();
    const sheet = page.getByRole("dialog", { name: "Filtros" });
    await sheet.getByText("Veganas", { exact: true }).click();
    await sheet.getByText("Até 30 min", { exact: true }).click();
    await snap(page, "receitas-filtros");
    await sheet.getByRole("button", { name: "Aplicar filtros" }).click();
    await page.waitForURL(/vegano=1/);
    expect(page.url()).toMatch(/custo=1/);
    expect(page.url()).toMatch(/tempo=30/);
    await expect(page.getByRole("button", { name: "Filtros · 3" })).toBeVisible();
    await expect(page.locator("main").getByText(/\bovos?\b|frango|leite de vaca/i)).toHaveCount(0);

    await page.getByRole("link", { name: "Remover filtro Até 30 min" }).click();
    await page.waitForURL((url) => !url.search.includes("tempo="));
    await expect(page.getByRole("button", { name: "Filtros · 2" })).toBeVisible();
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
