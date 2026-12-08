import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Envia uma mensagem e espera a resposta do assistente terminar. */
async function ask(page: Page, text: string) {
  const items = page.locator("ol[aria-live] > li");
  const before = await items.count();
  await page.locator("#assistant-input").fill(text);
  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(before + 2, { timeout: 30_000 });
  await expect(page.locator("#assistant-input")).not.toHaveAttribute("placeholder", /^Respondendo/);
  return items.last();
}

test.describe("Assistente (modo básico, sem chave de IA)", () => {
  test("responde sobre o treino e cria tarefa somente após confirmação", async ({ page }) => {
    await page.goto("/assistente");
    // Atrasa a atualização da página que acontece depois da primeira resposta, para digitar
    // enquanto ela chega: o texto não pode sumir quando a conversa ganha endereço próprio.
    await page.route(/\/assistente\?c=/, async (route) => {
      if (route.request().headers()["rsc"]) await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });

    const workout = await ask(page, "Qual é meu treino de hoje?");
    await expect(workout).toContainText(/treino|descanso|academia/i);
    await expect(page).toHaveURL(/\/assistente\?c=[0-9a-f-]{36}/);
    const conversationId = new URL(page.url()).searchParams.get("c");
    await page.locator("#assistant-input").fill("O que posso comer agora?");
    await expect(page.locator(`a[href="/assistente?c=${conversationId}"]`).first()).toBeAttached();
    await expect(page.locator("#assistant-input")).toHaveValue("O que posso comer agora?");
    await expect(page.locator("ol[aria-live] > li")).toHaveCount(2);
    await page.unroute(/\/assistente\?c=/);

    const food = await ask(page, "O que posso comer agora?");
    await expect(food).not.toContainText(/amendoim/i);

    const proposal = await ask(page, "criar tarefa estudar matemática amanhã às 15h");
    await expect(proposal.getByRole("button", { name: "Confirmar" })).toBeVisible();

    // Nada é criado antes de confirmar (conferido em outra aba)
    const other = await page.context().newPage();
    await other.goto("/agenda/tarefas");
    await expect(other.getByText(/Estudar matemática/i)).toHaveCount(0);
    await other.close();

    await proposal.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();

    await page.goto("/agenda/tarefas");
    await expect(page.getByText(/Estudar matemática/i).first()).toBeVisible();
  });
});
