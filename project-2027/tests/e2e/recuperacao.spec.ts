import { expect, serverAction, test } from "./fixtures";

test.describe("Sono e recuperação", () => {
  test("check-in de prontidão e registro de água", async ({ page }) => {
    await page.goto("/recuperacao");
    await page.getByRole("button", { name: "Fazer check-in" }).first().click();
    const dialog = page.getByRole("dialog");
    for (const [field, value] of [["energy", 4], ["soreness", 2], ["mood", 4], ["stress", 2]] as const) {
      await dialog.locator(`label:has(input[name=${field}][value="${value}"])`).click();
    }
    await dialog.getByRole("button", { name: "Salvar check-in" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Fazer check-in" })).toHaveCount(0);

    // Total do dia (outros testes podem já ter registrado água hoje): soma 0,5 L ao que havia.
    const total = page.locator("p", { has: page.getByText(/^de [\d,]+ L$/) }).first().locator("span").first();
    const before = Number((await total.innerText()).replace(",", "."));
    const expected = (before + 0.5).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    await serverAction(page, () => page.getByRole("button", { name: /500 ml/ }).first().click());
    await expect(total).toHaveText(expected);
    await page.reload();
    await expect(total).toHaveText(expected);
  });

  test("registra a noite de sono", async ({ page }) => {
    await page.goto("/recuperacao");
    await page.getByRole("button", { name: "Registrar sono" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#bedtime").fill("22:40");
    await dialog.locator("#wakeTime").fill("07:10");
    await dialog.locator('label:has(input[name=quality][value="4"])').click();
    await dialog.getByRole("button", { name: "Salvar sono" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/8h30|8 h 30|8:30/).first()).toBeVisible();
  });
});
