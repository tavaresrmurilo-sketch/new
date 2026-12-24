import { expect, serverAction, snap, test } from "./fixtures";

test.describe("Central de ajuda e suporte", () => {
  test("busca, artigo passo a passo, perguntas frequentes e tutorial de primeiros passos", async ({ page }) => {
    await page.goto("/ajuda");
    await expect(page.getByRole("heading", { level: 1, name: "Central de ajuda" })).toBeVisible();
    // Tutorial interativo: progresso real e cada passo leva à tela certa.
    await expect(page.getByRole("progressbar", { name: "Primeiros passos concluídos" })).toBeVisible();
    await expect(page.locator('li[data-step="ficha"]')).toBeVisible();
    await snap(page, "central-ajuda");

    await page.getByRole("searchbox", { name: "Buscar na ajuda" }).fill("foto da ficha");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page).toHaveURL(/\/ajuda\?q=foto/);
    await page.getByRole("link", { name: /Importar uma ficha/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Importar uma ficha/ })).toBeVisible();
    await expect(page.getByText("Confira o que foi encontrado", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Importar ficha" }).last().click();
    await expect(page).toHaveURL(/\/treino\/importar$/);

    await page.goto("/ajuda");
    const faq = page.getByText("Recebi o mesmo lembrete duas vezes.");
    await faq.click();
    await expect(page.getByText(/as duas instalações recebem/)).toBeVisible();
  });

  test("solicitação: abrir, acompanhar, responder, resolver; avaliação voluntária", async ({ page }) => {
    await page.goto("/ajuda");
    await page.getByRole("link", { name: "Nova solicitação" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Falar com a equipe" })).toBeVisible();
    await page.locator("label", { hasText: "Algo não funciona como deveria." }).click();
    await page.fill("#sp-subject", "Teste automático: leitura da foto");
    await page.locator("#sp-area").selectOption("treino");
    await page.fill("#sp-body", "Mensagem do teste ponta a ponta: a leitura da foto da ficha veio vazia.");
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await page.waitForURL(/\/ajuda\/solicitacoes\/[0-9a-f-]{36}\?nova=1$/);
    await expect(page.getByText("Solicitação enviada.", { exact: false })).toBeVisible();
    await expect(page.getByText("Aguardando a equipe")).toBeVisible();
    await expect(page.getByText(/^Informações enviadas: .*versão/)).toBeVisible();

    await page.fill("#sp-reply", "Complemento do teste: aconteceu duas vezes.");
    await serverAction(page, () => page.getByRole("button", { name: "Enviar mensagem" }).click());
    await expect(page.getByRole("list", { name: "Conversa" }).getByText("Complemento do teste: aconteceu duas vezes.")).toBeVisible();
    await serverAction(page, () => page.getByRole("button", { name: "Marcar como resolvida" }).click());
    await expect(page.getByText("Resolvida", { exact: true })).toBeVisible();
    await snap(page, "solicitacao-suporte");

    await page.goto("/ajuda/solicitacoes");
    await expect(page.getByRole("link", { name: /Teste automático: leitura da foto/ })).toBeVisible();

    // Avaliação voluntária (de 1 a 5), que pode ser mudada depois.
    await page.goto("/ajuda");
    await page.locator("label", { has: page.getByRole("radio", { name: "5 estrelas" }) }).click();
    await page.fill("#rt-comment", "Avaliação do teste automático.");
    await serverAction(page, () => page.getByRole("button", { name: "Enviar avaliação" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText("Obrigado pela avaliação!")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Atualizar avaliação" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "5 estrelas" })).toBeChecked();
  });
});
