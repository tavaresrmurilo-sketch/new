import { devices } from "@playwright/test";
import { expect, serverAction, test } from "./fixtures";
import { E2E } from "./env";

test.describe("Link do instrutor", () => {
  test("instrutor edita fichas sem conta e perde o acesso quando o link é revogado", async ({ page, browser }) => {
    await page.goto("/ajustes#instrutor");
    const section = page.locator("#instrutor");
    await section.locator("#share-label").fill("Prof. Carlos");
    await section.getByRole("button", { name: "Gerar link" }).click();
    const linkInput = page.locator('input[aria-label="Link do instrutor"]');
    await expect(linkInput).toBeVisible();
    const url = await linkInput.inputValue();
    expect(url).toMatch(/\/instrutor\/[A-Za-z0-9_-]{20,}$/);
    await page.getByRole("button", { name: "Concluir" }).click();

    // Outro aparelho, sem login
    const instructor = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR", timezoneId: E2E.timezone });
    const ip = await instructor.newPage();
    const instructorErrors: string[] = [];
    ip.on("pageerror", (error) => instructorErrors.push(error.message));
    await ip.goto(url);
    await expect(ip.getByText("Acesso do instrutor")).toBeVisible();
    await expect(ip.getByText(E2E.athlete.name).first()).toBeVisible();

    await ip.getByRole("button", { name: "Nova ficha" }).click();
    const dialog = ip.getByRole("dialog");
    await dialog.locator("#plan-name").fill("Ficha E — Core e estabilidade");
    await dialog.locator("button[type=submit]").click();
    await expect(dialog).toBeHidden();
    await expect(ip.getByText("Ficha E — Core e estabilidade").first()).toBeVisible();

    // O atleta vê a ficha criada pelo instrutor
    await page.goto("/treino/fichas");
    await expect(page.getByText("Ficha E — Core e estabilidade").first()).toBeVisible();

    // Revogar
    await page.goto("/ajustes#instrutor");
    await section.getByRole("button", { name: "Revogar" }).first().click();
    await serverAction(page, () => section.getByRole("button", { name: "Revogar?" }).first().click());
    await expect(section.getByRole("button", { name: "Revogar" })).toHaveCount(0);

    await ip.reload();
    await expect(ip.getByText("Link inválido ou expirado")).toBeVisible();
    expect(instructorErrors).toEqual([]);
    await instructor.close();
  });
});
