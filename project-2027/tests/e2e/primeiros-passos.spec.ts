import { expect, serverAction, test } from "./fixtures";
import { signUpWithCode } from "./signup";

// Conta nova, separada da principal: o que a pessoa vê do cadastro até o primeiro dia de uso.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Conta nova: do cadastro aos primeiros passos", () => {
  test("e-mail com erro de digitação é conferido antes de o código sair", async ({ page }) => {
    await page.goto("/cadastro");
    test.skip((await page.getByRole("button", { name: "Criar conta com e-mail" }).count()) === 0, "Servidor sem envio de e-mails.");
    // Nenhum pedido sai do navegador: o endereço corrigido poderia ser o de alguém de verdade.
    const sent: string[] = [];
    await page.route("**/cadastro*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      sent.push(route.request().postData() ?? "");
      await route.abort();
    });
    await page.fill("#email", "pessoa.teste@gmail.con");
    await page.getByRole("button", { name: "Criar conta com e-mail" }).click();
    await expect(page.getByText("pessoa.teste@gmail.com", { exact: true })).toBeVisible();
    expect(sent).toEqual([]);
    await page.getByRole("button", { name: "Sim, corrigir" }).click();
    await expect(page.locator("#email")).toHaveValue("pessoa.teste@gmail.com");
    await expect.poll(() => sent.length).toBeGreaterThan(0);
    expect(sent[0]).toContain("pessoa.teste@gmail.com");
    expect(sent[0]).not.toContain("gmail.con\r");
  });

  test("personalização guardada por etapa, com resumo no fim, e cartão que ensina por onde começar", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/cadastro");
    test.skip((await page.getByRole("button", { name: "Criar conta com e-mail" }).count()) === 0, "Servidor sem envio de e-mails.");
    const email = `conta.nova.${Date.now().toString(36)}@example.com`;
    await signUpWithCode(page, { email, age: 29 });

    // Primeiro dia: um passo em destaque, no lugar de um painel vazio.
    const card = page.getByTestId("primeiros-passos");
    await expect(card.getByRole("heading", { name: "Comece por aqui" })).toBeVisible();
    await expect(card.getByText("0 de 8")).toBeVisible();
    await card.getByRole("link", { name: "Personalizar o app" }).click();
    await page.waitForURL("**/personalizar");

    // Objetivos: o quarto não entra, e a tela explica o que fazer.
    for (const goal of ["Saúde e bem-estar", "Comer melhor", "Dormir melhor"]) await page.getByText(goal, { exact: true }).click();
    await page.getByText("Menos estresse", { exact: true }).click();
    await expect(page.getByText(/Você já escolheu 3/)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Menos estresse" })).not.toBeChecked();
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByRole("heading", { name: "Atividade física" })).toBeVisible();
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

    // Parou no meio: as respostas ficam, e a volta recomeça com elas marcadas.
    await page.getByRole("button", { name: "Salvar e sair" }).click();
    await page.waitForURL(/\/hoje/);
    await expect(page.locator("[data-sonner-toast]").getByText(/Respostas guardadas/)).toBeVisible();
    await page.goto("/personalizar");
    await expect(page.getByRole("checkbox", { name: "Dormir melhor" })).toBeChecked();
    for (const step of ["Atividade física", "Sua rotina", "Alimentação"]) {
      await page.getByRole("button", { name: "Continuar" }).click();
      await expect(page.getByRole("heading", { name: step })).toBeVisible();
    }
    // Lista curta de alimentos, com o resto a um toque.
    await expect(page.getByRole("button", { name: "Beterraba", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^Mostrar mais/ }).first().click();
    await page.getByRole("button", { name: "Continuar" }).click();

    // Resumo: tocar em uma linha leva à etapa; a barra volta para o fim.
    await expect(page.getByRole("heading", { name: "Tudo pronto" })).toBeVisible();
    await page.getByRole("button", { name: /Treinos.*Sem dias marcados/ }).click();
    await expect(page.getByRole("heading", { name: "Sua rotina" })).toBeVisible();
    await page.getByText("Ter", { exact: true }).click();
    await page.getByRole("button", { name: "Etapa 5: Pronto" }).click();
    await expect(page.getByRole("button", { name: /Treinos.*ter, às/ })).toBeVisible();
    await page.getByRole("button", { name: "Começar" }).click();
    await page.waitForURL(/\/hoje/);
    await expect(page.locator("[data-sonner-toast]").getByText(/Tudo certo!/)).toBeVisible();

    // O passo feito sai do destaque; ocultar tira o cartão daqui e ele continua em Ajuda.
    await expect(card.getByRole("heading", { name: "Continue de onde parou" })).toBeVisible();
    await expect(card.getByText("1 de 8")).toBeVisible();

    // Dias de treino desta semana, antes do cadastro: não foram deixados de fazer (só a partir do dia seguinte).
    await page.goto("/treino");
    await expect(page.getByText("Esta semana")).toBeVisible();
    await expect(page.getByRole("img", { name: "Treino não registrado" })).toHaveCount(0);
    await page.goto("/hoje");
    await expect(card.getByRole("link", { name: "Abrir fichas" })).toBeVisible();
    await serverAction(page, () => card.getByRole("button", { name: "Ocultar os primeiros passos" }).click());
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(card).toHaveCount(0);
    await page.goto("/ajuda");
    await expect(page.getByText("Conte o que você busca")).toBeVisible();

    // Sem ficha, a tela Treino mostra os três caminhos para ter uma.
    await page.goto("/treino");
    await expect(page.getByRole("heading", { name: "Qual treino você vai seguir?" })).toBeVisible();
    await page.getByRole("link", { name: /Importar a minha ficha/ }).click();
    await page.waitForURL("**/treino/importar");

    // A conta criada aqui é apagada pela própria pessoa.
    await page.goto("/ajustes#dados");
    await page.locator("summary", { hasText: "Excluir conta" }).click();
    await page.fill("#del-confirm", "EXCLUIR");
    await page.fill("#del-email", email); // sem senha criada, o e-mail confirma
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Excluir minha conta" }).click();
    await expect(page).toHaveURL(/conta=excluida/);
  });
});
