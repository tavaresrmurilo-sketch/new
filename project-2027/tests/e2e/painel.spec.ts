import type { Page } from "@playwright/test";
import { expect, serverAction, test } from "./fixtures";

async function dayProgress(page: Page): Promise<number> {
  const label = await page.getByRole("img", { name: /^Progresso de hoje: \d+%$/ }).getAttribute("aria-label");
  return Number(label!.match(/(\d+)%/)![1]);
}

test.describe("Painel principal", () => {
  test("marcar um hábito e beber água atualizam o progresso do dia", async ({ page }) => {
    await page.goto("/hoje");
    const before = await dayProgress(page);

    const habits = page.locator("#habitos");
    const pending = habits.getByRole("button", { name: /^Marcar hoje: / }).first();
    const name = (await pending.getAttribute("aria-label"))!.replace("Marcar hoje: ", "");
    await serverAction(page, () => pending.click());
    await expect(habits.getByRole("button", { name: `Desmarcar hoje: ${name}` })).toBeVisible();

    await serverAction(page, () => page.getByRole("button", { name: "300 ml" }).first().click());

    await page.reload();
    await expect(page.locator("#habitos").getByRole("button", { name: `Desmarcar hoje: ${name}` })).toBeVisible();
    expect(await dayProgress(page)).toBeGreaterThan(before);
  });

  test("calendário da semana com os 7 dias e o dia de hoje destacado", async ({ page }) => {
    await page.goto("/hoje");
    const days = page.getByRole("link", { name: /^(Seg|Ter|Qua|Qui|Sex|Sáb|Dom|Hoje) \d{1,2} ?: / });
    await expect(days).toHaveCount(7);
    await expect(page.locator('a[aria-current="date"]')).toHaveCount(1);
  });

  test("próximo treino leva ao plano criado na configuração inicial", async ({ page }) => {
    await page.goto("/hoje");
    await expect(page.getByText(/^(Treino de hoje|Próximo treino)$/).first()).toBeVisible();
    await page.goto("/treino/fichas");
    // Plano sugerido para academia, nível intermediário: superiores e inferiores, aeróbico e alongamento.
    for (const plan of ["Superiores", "Inferiores e core", "Aeróbico intervalado", "Alongamento e mobilidade"]) {
      await expect(page.getByText(plan, { exact: true }).first()).toBeVisible();
    }
  });
});
