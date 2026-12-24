import type { Page } from "@playwright/test";
import { E2E } from "./env";
import { expect, test } from "./fixtures";

/** Envia uma mensagem e espera a resposta do assistente terminar. */
async function ask(page: Page, text: string, timeout = 30_000) {
  const items = page.locator("ol[aria-live] > li");
  const before = await items.count();
  await page.locator("#assistant-input").fill(text);
  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(before + 2, { timeout });
  await expect(page.locator("#assistant-input")).not.toHaveAttribute("placeholder", /^Respondendo/, { timeout: timeout * 2 });
  return items.last();
}

test.describe("Assistente (modo básico, sem chave de IA)", () => {
  test.skip(E2E.expect.ai, "o servidor testado tem IA configurada");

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

  test("a tela acompanha a resposta: leitura do começo, caixa de uma linha logo acima do menu", async ({ page }) => {
    // Numa conexão de celular, o fim da resposta chega um pouco depois do último trecho.
    await page.addInitScript(() => {
      const original = window.fetch;
      window.fetch = async (...args) => {
        const res = await original(...args);
        if (!String(args[0]).includes("/api/assistant") || !res.body) return res;
        const late = new TransformStream({ flush: () => new Promise<void>((resolve) => setTimeout(resolve, 400)) });
        return new Response(res.body.pipeThrough(late), { status: res.status, headers: res.headers });
      };
    });
    const input = page.locator("#assistant-input");
    const height = async () => Math.round((await input.boundingBox())!.height);
    // Ou a conversa aparece até o fim, ou a pergunta está no alto da tela para a leitura começar por ela.
    const readable = () =>
      page.evaluate(() => {
        const top = [...document.querySelectorAll("[data-asked]")].at(-1)!.getBoundingClientRect().top;
        const hidden = document.documentElement.scrollHeight - innerHeight - scrollY;
        return top >= 0 && (hidden <= 1 || top <= 24);
      });
    const gap = () =>
      page.evaluate(() => {
        const box = document.querySelector("#assistant-input")!.closest(".sticky")!.getBoundingClientRect();
        const menu = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Principal"]')].find((n) => n.offsetHeight > 0)!;
        return Math.round(menu.getBoundingClientRect().top - box.bottom);
      });

    await page.goto("/assistente");
    const oneLine = await height();
    // Balões que saem da lista: nenhum, porque a resposta termina no mesmo lugar em que começou.
    const watch = () =>
      page.evaluate(() => {
        const list = document.querySelector<HTMLElement>("ol[aria-live]")!;
        if (list.dataset.removed) return;
        list.dataset.removed = "0";
        new MutationObserver((changes) => {
          for (const c of changes) list.dataset.removed = String(Number(list.dataset.removed) + c.removedNodes.length);
        }).observe(list, { childList: true });
      });
    for (const question of ["Qual é meu treino de hoje, e o que eu preciso fazer depois dele para descansar bem?", "Como foi minha semana?", "O que falta fazer hoje?"]) {
      await ask(page, question);
      await expect.poll(readable, { message: question }).toBe(true);
      expect(await height()).toBe(oneLine);
      expect(Math.abs(await gap())).toBeLessThanOrEqual(1);
      await watch();
    }
    await expect(page.locator("ol[aria-live]")).toHaveAttribute("data-removed", "0");
    // Depois de a página se atualizar com o endereço da conversa, e ao reabri-la, a leitura não volta ao topo.
    await page.waitForTimeout(800);
    expect(await readable()).toBe(true);
    await page.reload();
    await expect.poll(readable).toBe(true);
    // A página recarregada só acompanha a pessoa depois de o React assumir a tela.
    await page.waitForFunction(() => Object.keys(document.querySelector("#assistant-input") ?? {}).some((key) => key.startsWith("__reactProps")));
    await page.waitForTimeout(300);
    // Quem sobe a tela para reler fica onde está, mesmo com o menu e as sugestões se atualizando.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test("continua a conversa: próximo passo, troca do horário e nova tentativa depois de uma falha", async ({ page }) => {
    await page.goto("/assistente");
    const items = page.locator("ol[aria-live] > li");
    const next = page.getByRole("group", { name: "Sugestões para continuar" });

    await ask(page, "Qual é meu treino de hoje?");
    await expect(next.getByRole("button").first()).toBeVisible();
    const chip = await next.getByRole("button").first().innerText();
    await next.getByRole("button").first().click();
    await expect(items).toHaveCount(4);
    await expect(items.nth(2)).toHaveText(chip);
    await expect(page.locator("#assistant-input")).not.toHaveAttribute("placeholder", /^Respondendo/);
    await expect(items.last()).not.toContainText("Não entendi");

    // "na verdade é às 16h": a proposta antiga aparece cancelada e só a nova espera confirmação.
    const first = await ask(page, "criar tarefa revisar história amanhã às 15h");
    await expect(first.getByRole("button", { name: "Confirmar" })).toBeVisible();
    await expect(next).toHaveCount(0);
    const position = (await items.count()) - 1;
    const changed = await ask(page, "na verdade é às 16h");
    await expect(changed).toContainText("16:00");
    await expect(changed.getByRole("button", { name: "Confirmar" })).toBeVisible();
    await expect(items.nth(position)).toContainText("Cancelado");
    await expect(items.nth(position).getByRole("button", { name: "Confirmar" })).toHaveCount(0);
    await changed.getByRole("button", { name: "Cancelar" }).click();
    await expect(changed).toContainText("Cancelado");

    // Sem internet: o aviso fica na conversa, com a mensagem pronta para reenviar.
    const before = await items.count();
    await page.route("**/api/assistant", (route) => route.abort());
    const failed = await ask(page, "O que falta fazer hoje?");
    await expect(failed).toContainText("Sem conexão com a internet");
    const again = page.getByRole("button", { name: "Tentar de novo" });
    await expect(again).toBeVisible();
    await page.unroute("**/api/assistant");
    await again.click();
    await expect(again).toHaveCount(0);
    await expect(page.locator("#assistant-input")).not.toHaveAttribute("placeholder", /^Respondendo/);
    await expect(items).toHaveCount(before + 2);
    await expect(items.last()).not.toContainText("Sem conexão");

    // Ao reabrir, a conversa e as sugestões continuam lá.
    await page.reload();
    await expect(items).toHaveCount(before + 2);
    await expect(next.getByRole("button").first()).toBeVisible();
  });
});

test.describe("Assistente com IA real", () => {
  test.skip(!E2E.expect.ai, "defina E2E_EXPECT_AI=1 quando o servidor testado tiver a chave de IA");

  test("conexão, consulta com os dados do app, confirmação antes de criar e receitas sem alérgenos", async ({ page }) => {
    test.setTimeout(420_000);

    await page.goto("/ajustes#assistente");
    await expect(page.getByText("IA conectada")).toBeVisible();
    await page.getByRole("button", { name: "Testar conexão" }).click();
    await expect(page.getByText(/Conexão funcionando/)).toBeVisible({ timeout: 60_000 });

    await page.goto("/assistente");
    const consult = await ask(page, "Qual é meu treino de hoje e o que tenho na agenda amanhã?", 90_000);
    await expect(consult).not.toContainText(/Não consegui|indisponível|limite/i);

    const proposal = await ask(page, "Crie uma tarefa para amanhã às 10h: comprar tênis novo para caminhada.", 90_000);
    await expect(proposal.getByRole("button", { name: "Confirmar" })).toBeVisible();
    // Nada é criado antes de confirmar (conferido em outra aba)
    const other = await page.context().newPage();
    await other.goto("/agenda/tarefas");
    await expect(other.getByText(/tênis/i)).toHaveCount(0);
    await other.close();
    await proposal.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
    await page.goto("/agenda/tarefas");
    await expect(page.getByText(/tênis/i).first()).toBeVisible();

    await page.goto("/assistente");
    const food = await ask(page, "Me sugira um lanche pós-treino com o que costuma ter em casa.", 90_000);
    await expect(food).not.toContainText(/amendoim/i);

    await page.goto("/nutricao/receitas");
    await page.getByRole("button", { name: "Criar com IA" }).click();
    await page.fill("#ai-request", "lanche pós-treino com banana");
    await page.getByRole("button", { name: "Gerar 3 receitas" }).click();
    const toast = page.locator("[data-sonner-toast]").first();
    await expect(toast).toBeVisible({ timeout: 150_000 });
    // Receitas com alérgenos da pessoa são descartadas no servidor antes de salvar (recipe-validation).
    await expect(toast).toContainText(/receitas? criadas?/i);
  });
});
