import { expect, snap, test } from "./fixtures";

test.describe("Lembretes de hoje", () => {
  test("lista do dia: pular só hoje e desfazer", async ({ page }) => {
    await page.goto("/ajustes#notificacoes");
    await page.getByRole("link", { name: /Lembretes de hoje/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lembretes de hoje" })).toBeVisible();
    await expect(page.getByText(/confere os lembretes a cada 15 minutos/)).toBeVisible();
    await snap(page, "lembretes-hoje");

    const skip = page.getByRole("button", { name: /^Pular hoje: / }).first();
    if ((await skip.count()) === 0) {
      // Fim do dia: nada mais a ajustar (todos enviados ou sem lembretes ligados).
      await expect(page.getByText(/Nenhum lembrete para hoje|Enviado|Não enviado/).first()).toBeVisible();
      return;
    }
    const name = (await skip.getAttribute("aria-label"))!.replace(/^Pular hoje: /, "");
    await skip.click();
    await expect(page.locator("[data-sonner-toast]").getByText(`"${name}" pulado hoje.`)).toBeVisible();
    const undo = page.getByRole("button", { name: `Desfazer: ${name}` });
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(page.locator("[data-sonner-toast]").getByText("Lembrete restaurado.")).toBeVisible();
    await expect(page.getByRole("button", { name: `Pular hoje: ${name}` })).toBeVisible();
  });
});
