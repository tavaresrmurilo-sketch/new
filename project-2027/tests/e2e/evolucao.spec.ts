import { expect, serverAction, test } from "./fixtures";

test.describe("Evolução individual", () => {
  test("marca pessoal registrada aparece na lista", async ({ page }) => {
    await page.goto("/evolucao/recordes");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#pr-name").fill("Corrida de 5 km");
    await sheet.locator("#pr-value").fill("31,5");
    await sheet.locator("#pr-unit").fill("min");
    await sheet.locator("#pr-dir").selectOption("menor");
    await sheet.getByRole("button", { name: "Registrar marca" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText("Corrida de 5 km").first()).toBeVisible();
  });

  test("meta com progresso: criar e atualizar o valor atual", async ({ page }) => {
    await page.goto("/evolucao/metas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#gf-title-new").fill("Caminhar 10 mil passos por dia");
    await sheet.locator("#gf-cur-new").fill("4");
    await sheet.locator("#gf-target-new").fill("20");
    await sheet.locator("#gf-unit-new").fill("dias");
    await sheet.getByRole("button", { name: "Criar meta" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText("Caminhar 10 mil passos por dia").first()).toBeVisible();

    const progress = page.locator('input[id^="gp-"]').first();
    await progress.fill("6");
    await serverAction(page, () => page.getByRole("button", { name: "Atualizar" }).first().click());
    await page.reload();
    await expect(page.locator('input[id^="gp-"]').first()).toHaveValue("6");
  });

  test("painel num aparelho lento: o cursor fica no campo em que a pessoa já tocou", async ({ page }) => {
    // Um temporizador dá o foco inicial ao painel. Num aparelho ocupado, ele chega tarde.
    await page.addInitScript(() => {
      const original = window.setTimeout;
      window.setTimeout = ((run: TimerHandler, ms?: number, ...args: unknown[]) => original(run, ms === 60 ? 400 : ms, ...args)) as typeof window.setTimeout;
    });
    await page.goto("/evolucao/metas");
    const open = page.getByRole("button", { name: "Nova", exact: true });
    const sheet = page.getByRole("dialog");
    await open.click();
    const target = sheet.locator("#gf-target-new");
    await target.focus();
    await page.waitForTimeout(700);
    await expect(target).toBeFocused();

    // Sem tocar em nada, o primeiro campo recebe o cursor.
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await open.click();
    await expect(sheet.locator("#gf-title-new")).toBeFocused();
  });

  test("diário: registro do dia com humor e energia", async ({ page }) => {
    await page.goto("/evolucao/diario");
    await page.locator("#jf-content-new").fill("Treino leve, comi bem e dormi cedo. Amanhã: alongar antes de dormir.");
    await page.locator("#jf-tags-new").fill("treino, sono");
    await serverAction(page, () => page.getByRole("button", { name: "Salvar no diário" }).click());
    await expect(page.getByText("Treino leve, comi bem e dormi cedo.", { exact: false }).first()).toBeVisible();
  });

  test("visão geral mostra a evolução das últimas semanas", async ({ page }) => {
    await page.goto("/evolucao");
    await expect(page.getByText("Treinos por semana").first()).toBeVisible();
    await expect(page.getByText("Hábitos e hidratação").first()).toBeVisible();
  });
});
