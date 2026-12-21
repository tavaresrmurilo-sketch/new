import { E2E } from "./env";
import { expect, serverAction, snap, test } from "./fixtures";

test.describe("Diário alimentar e hidratação", () => {
  test("busca na tabela TACO, porção em medida caseira, resumo aproximado, histórico e exclusão", async ({ page }) => {
    const toast = page.locator("[data-sonner-toast]");
    await page.goto("/nutricao");
    await page.getByRole("button", { name: "Alimento", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("searchbox", { name: "Buscar alimento" }).fill("arroz tipo 1 cozido");
    await dialog.getByRole("button", { name: /^Arroz, tipo 1, cozido/ }).click();
    await dialog.locator("#food-measure").selectOption("colher de sopa");
    await dialog.locator("#food-qty").fill("4");
    await expect(dialog.getByText("Na porção (100 g), aproximado")).toBeVisible();
    await expect(dialog.getByText("≈ 128 kcal")).toBeVisible();
    await expect(dialog.getByText(/TACO — Tabela Brasileira de Composição de Alimentos/)).toBeVisible();
    await snap(page, "diario-busca-taco");
    await serverAction(page, () => dialog.getByRole("button", { name: "Adicionar ao diário" }).click());
    await expect(toast.getByText("Arroz, tipo 1, cozido registrado.")).toBeVisible();
    await expect(dialog).toBeHidden();

    const entry = page.locator("main li", { hasText: "Arroz, tipo 1, cozido" }).first();
    await expect(entry).toContainText("4 × colher de sopa (100 g)");
    await expect(entry).toContainText("≈ 128 kcal");
    await expect(page.getByText("Resumo aproximado")).toBeVisible();
    await snap(page, "diario-hoje");

    await page.goto("/nutricao/diario");
    const row = page.locator("main li", { hasText: "Arroz, tipo 1, cozido" }).last();
    await expect(row).toContainText("TACO");
    await row.getByRole("button", { name: "Remover Arroz, tipo 1, cozido" }).click();
    await serverAction(page, () => row.getByRole("button", { name: "Remover?" }).click());
    await expect(toast.getByText("Registro removido.")).toBeVisible();
    await expect(page.getByText("Nenhum alimento registrado")).toBeVisible();
  });

  test("código de barras: digitar o número consulta o produto pelo servidor", async ({ page }) => {
    const toast = page.locator("[data-sonner-toast]");
    await page.goto("/nutricao");
    await page.getByRole("button", { name: "Alimento", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Código" }).click();
    await expect(dialog.getByRole("button", { name: "Ler com a câmera" })).toBeVisible();
    // Número inválido: recusado antes de qualquer consulta externa.
    await dialog.getByRole("textbox", { name: "Código de barras" }).fill("4006381333932");
    await dialog.getByRole("button", { name: "Consultar" }).click();
    await expect(toast.getByText("Código de barras inválido. Confira os números.")).toBeVisible();

    await dialog.getByRole("textbox", { name: "Código de barras" }).fill("3017624010701");
    await dialog.getByRole("button", { name: "Consultar" }).click();
    const produto = dialog.getByText(/Open Food Facts/);
    const indisponivel = toast.getByText(/Não foi possível consultar o produto agora/);
    // A consulta real pode funcionar também no ambiente local quando há rede.
    // Em produção, o sucesso da consulta continua obrigatório.
    if (!E2E.remote) await expect(produto.or(indisponivel).first()).toBeVisible({ timeout: 15_000 });
    if (E2E.remote || await produto.isVisible()) {
      await expect(produto).toBeVisible({ timeout: 15_000 });
      await dialog.locator("#product-grams").fill("15");
      await snap(page, "diario-codigo-de-barras");
      await serverAction(page, () => dialog.getByRole("button", { name: "Adicionar ao diário" }).click());
      await expect(toast.getByText(/ registrado\.$/)).toBeVisible();
    } else {
      // Sem acesso ao serviço externo, o app avisa, sem inventar dados.
      await expect(indisponivel).toBeVisible();
    }
  });

  test("foto: sem IA disponível (sem provedor ou ainda não liberada), o app explica e oferece as outras formas", async ({ page }) => {
    test.skip(E2E.expect.ai, "com IA liberada a foto fica disponível");
    await page.goto("/nutricao");
    await page.getByRole("button", { name: "Alimento", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Foto" }).click();
    await expect(
      dialog.getByText(/A identificação por foto precisa de um provedor de IA configurado no servidor\.|A identificação por foto com IA ainda não foi liberada\./),
    ).toBeVisible();
    await dialog.getByRole("tab", { name: "Manual" }).click();
    await dialog.locator("#manual-name").fill("Salada de frutas");
    await dialog.locator("#manual-grams").fill("150");
    await serverAction(page, () => dialog.getByRole("button", { name: "Adicionar ao diário" }).click());
    await expect(page.locator("main li", { hasText: "Salada de frutas" }).first()).toContainText("estimativa");
  });

  test("hidratação: recipientes personalizados, copo que enche e desfazer", async ({ page }) => {
    const toast = page.locator("[data-sonner-toast]");
    await page.goto("/nutricao/agua");
    const glass = page.getByRole("img", { name: /^Copo \d+% cheio/ });
    await expect(glass).toBeVisible();

    // Troca o primeiro recipiente por uma garrafinha de 350 ml.
    const label = page.getByRole("textbox", { name: "Nome do recipiente" }).first();
    const original = await label.inputValue();
    const ml = page.getByRole("spinbutton", { name: /^Mililitros de / }).first();
    const originalMl = await ml.inputValue();
    await label.fill("Garrafinha");
    await ml.fill("350");
    await serverAction(page, () => page.getByRole("button", { name: "Salvar hidratação" }).click());
    await expect(toast.getByText("Hidratação atualizada.")).toBeVisible();

    const before = (await glass.getAttribute("aria-label")) ?? "";
    await serverAction(page, () => page.getByRole("button", { name: "Registrar 350 ml Garrafinha" }).first().click());
    await expect(glass).not.toHaveAttribute("aria-label", before);
    await snap(page, "hidratacao");
    await serverAction(page, () => page.getByRole("button", { name: "Desfazer último" }).first().click());
    await expect(toast.getByText("350 ml removidos.")).toBeVisible();
    await expect(glass).toHaveAttribute("aria-label", before);

    // Volta o recipiente original (outros testes usam os padrões).
    await label.fill(original);
    await ml.fill(originalMl);
    await serverAction(page, () => page.getByRole("button", { name: "Salvar hidratação" }).click());
    await expect(page.getByRole("button", { name: `Registrar ${originalMl} ml ${original}` }).first()).toBeVisible();
  });
});
