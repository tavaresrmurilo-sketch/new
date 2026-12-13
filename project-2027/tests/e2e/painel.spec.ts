import { expect, snap, test } from "./fixtures";

// Só os cartões visíveis: durante o carregamento em partes (streaming) o conteúdo novo chega
// primeiro num contêiner oculto antes de ir para o lugar.
const cardIds = (page: import("@playwright/test").Page) =>
  page.locator("main [data-card]").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute("data-card")));
const card = (page: import("@playwright/test").Page, id: string) => page.locator(`main [data-card="${id}"]`).filter({ visible: true });

test.describe("Painel Hoje", () => {
  test("personalizar: esconder e reordenar cartões fica salvo na conta; restaurar volta ao padrão", async ({ page }) => {
    await page.goto("/hoje");
    await expect(card(page, "tarefas")).toBeVisible();
    await snap(page, "hoje-painel");

    await page.getByRole("button", { name: "Personalizar o painel" }).click();
    const sheet = page.getByRole("dialog", { name: "Personalizar o painel" });
    await expect(sheet.getByRole("switch", { name: "Mostrar Tarefas" })).toHaveAttribute("aria-checked", "true");
    await sheet.getByRole("switch", { name: "Mostrar Tarefas" }).click();
    await expect(sheet.getByRole("switch", { name: "Mostrar Tarefas" })).toHaveAttribute("aria-checked", "false");
    await sheet.getByRole("button", { name: "Mover Água para cima" }).click();
    await snap(page, "hoje-personalizar");
    await sheet.getByRole("button", { name: "Salvar painel" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText("Painel atualizado.")).toBeVisible();
    await expect(sheet).toBeHidden();
    await expect(card(page, "tarefas")).toHaveCount(0);
    let ids = await cardIds(page);
    expect(ids.indexOf("agua")).toBeLessThan(ids.indexOf("refeicao"));

    // Continua assim depois de recarregar (fica salvo na conta, não no aparelho).
    await page.reload();
    await expect(card(page, "progresso")).toBeVisible();
    await expect(card(page, "tarefas")).toHaveCount(0);
    ids = await cardIds(page);
    expect(ids.indexOf("agua")).toBeLessThan(ids.indexOf("refeicao"));

    await page.getByRole("button", { name: "Personalizar o painel" }).click();
    await page.getByRole("dialog", { name: "Personalizar o painel" }).getByRole("button", { name: "Restaurar padrão" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText("Painel restaurado.")).toBeVisible();
    await expect(card(page, "tarefas")).toBeVisible();
    ids = await cardIds(page);
    expect(ids.indexOf("refeicao")).toBeLessThan(ids.indexOf("agua"));
  });

  test("ações rápidas: água em um toque enche o copo do cartão de água", async ({ page }) => {
    await page.goto("/hoje");
    const water = card(page, "agua");
    const glass = water.getByRole("img", { name: /^Copo \d+% cheio/ });
    const before = await glass.getAttribute("aria-label");
    await page.getByRole("button", { name: /^Registrar \d+ ml de água/ }).click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
    await expect(glass).not.toHaveAttribute("aria-label", before!);
  });
});
