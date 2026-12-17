import { expect, serverAction, snap, test } from "./fixtures";

// Roda depois de nutricao.spec.ts (ordem alfabética): o planejamento do mês preenche a semana que aquele teste planeja.

test.describe("Alimentação avançada", () => {
  test("porções automáticas, modo de preparo com cronômetro e registro da refeição", async ({ page }) => {
    await page.goto("/nutricao/receitas");
    await page.locator('a[href^="/nutricao/receitas/"]').first().click();
    await expect(page.getByRole("group", { name: "Porções" })).toBeVisible();
    const servings = page.getByRole("group", { name: "Porções" }).locator("span[aria-live]");
    const before = Number((await servings.textContent())!.match(/\d+/)![0]);
    await page.getByRole("button", { name: "Mais uma porção" }).click();
    await expect(servings).toContainText(String(before + 1));
    await expect(page.getByText(`Quantidades ajustadas de ${before} para ${before + 1} porções`, { exact: false })).toBeVisible();

    await page.getByRole("link", { name: "Modo de preparo" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/cozinhar\\?porcoes=${before + 1}$`));
    await expect(page.getByText(/^Passo 1 de \d+$/)).toBeVisible();
    await page.getByRole("button", { name: "Ingredientes" }).click();
    await expect(page.getByRole("region", { name: "Ingredientes" })).toContainText(`Para ${before + 1} porções`);

    // Cronômetro de cozinha: começa, aparece contando e pode ser removido.
    await page.getByRole("button", { name: "1 min", exact: true }).click();
    const timer = page.getByRole("timer", { name: "1 min" });
    await expect(timer).toBeVisible();
    await expect(timer).toContainText(/00:5\d|01:00/);
    await snap(page, "modo-de-preparo");
    await page.getByRole("button", { name: "Remover 1 min" }).click();
    await expect(timer).toHaveCount(0);

    // Até o fim dos passos e registra que comeu.
    for (let i = 0; i < 30; i++) {
      const next = page.getByRole("button", { name: "Próximo" });
      if (!(await next.isVisible())) break;
      await next.click();
    }
    await page.getByRole("button", { name: "Concluir" }).click();
    await expect(page.getByRole("heading", { name: "Bom apetite!" })).toBeVisible();
    await serverAction(page, () => page.getByRole("button", { name: "Registrar que comi" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText(/registrad[oa] como/)).toBeVisible();
  });

  test("planejamento do mês e histórico de refeições", async ({ page }) => {
    await page.goto("/nutricao/mes");
    await expect(page.getByRole("heading", { level: 1, name: "Planejamento do mês" })).toBeVisible();
    await serverAction(page, () => page.getByRole("button", { name: "Planejar as próximas 4 semanas" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText(/próximas 4 semanas|sem sugestão|compatíveis/)).toBeVisible();
    await page.reload();
    await expect(page.getByRole("list", { name: /^Refeições de / })).toBeVisible();
    await expect(page.getByText(/\d+ planejadas · \d+ feitas/)).toBeVisible();
    await snap(page, "plano-do-mes");

    await page.goto("/nutricao/historico");
    await expect(page.getByRole("heading", { level: 1, name: "Histórico de refeições" })).toBeVisible();
    await expect(page.getByText("Refeições feitas")).toBeVisible();
    await page.getByRole("link", { name: "90 dias" }).click();
    await expect(page).toHaveURL(/dias=90/);
  });
});
