import type { Page, Route } from "@playwright/test";
import { E2E } from "./env";
import { expect, serverAction, test } from "./fixtures";

/**
 * O app é atualizado enquanto a pessoa está com ele aberto. A tela dela é da versão anterior e fala com um servidor
 * novo: o que ela salva precisa ser salvo e, se não der, ela precisa saber por quê e ter como seguir.
 */
const isAction = (route: Route) => route.request().method() === "POST" && Boolean(route.request().headers()["next-action"]);
const notice = (page: Page) => page.locator("[data-sonner-toast]", { hasText: "O app foi atualizado" });

/** O servidor novo não tem mais a ação que a tela pede: responde o mesmo que o Next, sem executar nada. */
async function withoutTheAction(page: Page): Promise<() => Promise<void>> {
  const handler = (route: Route) => (isAction(route) ? route.fulfill({ status: 404, contentType: "text/plain", headers: { "x-nextjs-action-not-found": "1" }, body: "Server action not found." }) : route.fallback());
  await page.route("**/*", handler);
  return () => page.unroute("**/*", handler);
}

/** O servidor novo atende a tela antiga: as respostas chegam com a marca de outra versão. */
async function fromAnotherVersion(page: Page): Promise<void> {
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (!isAction(route) && !headers["rsc"]) return route.fallback();
    const response = await route.fetch();
    return route.fulfill({ response, headers: { ...response.headers(), "x-nextjs-deployment-id": "versao-nova" } });
  });
}

/** Páginas inteiras abertas a partir daqui (e não trocas de tela por dentro do app). */
function fullLoads(page: Page): () => number {
  let count = 0;
  page.on("load", () => count++);
  return () => count;
}

test.describe("App atualizado com a tela aberta", () => {
  test.skip(E2E.remote, "Simulação só no servidor local de testes.");

  test("o que a pessoa salva é salvo, a tela passa sozinha para a versão nova e a confirmação aparece nela", async ({ page }) => {
    await page.goto("/nutricao/compras");
    const loads = fullLoads(page);
    await fromAnotherVersion(page);
    await page.locator("input[name=items]").fill("canela em pau");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect.poll(loads).toBe(1);
    await expect(page.getByText("1 item na lista.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Marcar Canela em pau como comprado" })).toBeVisible();
    await page.unrouteAll({ behavior: "wait" });

    // Sem troca de versão, a confirmação já apareceu: quem recarrega a página logo em seguida não a vê de novo.
    const confirmation = page.locator("[data-sonner-toast]", { hasText: "na lista." });
    await expect(confirmation).toHaveCount(0);
    await page.locator("input[name=items]").fill("folha de louro");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(confirmation).toBeVisible();
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Marcar Folha de louro como comprado" })).toBeVisible();
    await expect(confirmation).toHaveCount(0);
    for (const item of ["Canela em pau", "Folha de louro"]) await serverAction(page, () => page.getByRole("button", { name: `Remover ${item}` }).click());
  });

  test("se a ação não existe mais: explica, mantém o que foi digitado e oferece recarregar", async ({ page }) => {
    await page.goto("/nutricao/compras");
    const restore = await withoutTheAction(page);
    const field = page.locator("input[name=items]");
    await field.fill("cravo da índia");
    await page.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(notice(page)).toContainText("o que você tentou agora não foi feito");
    await expect(page.getByText("Não foi possível concluir")).toHaveCount(0);
    await expect(field).toHaveValue("cravo da índia");

    // O aviso continua à vista até a pessoa decidir. Depois de recarregar, tudo funciona.
    await page.waitForTimeout(5000);
    await expect(notice(page)).toBeVisible();
    await restore();
    const loads = fullLoads(page);
    await notice(page).getByRole("button", { name: "Recarregar" }).click();
    await expect.poll(loads).toBe(1);
    await expect(notice(page)).toHaveCount(0);
    await field.fill("cravo da índia");
    await serverAction(page, () => page.getByRole("button", { name: "Adicionar", exact: true }).click());
    await serverAction(page, () => page.getByRole("button", { name: "Remover Cravo da índia" }).click());
  });

  test("um toque só, sem formulário: a tela diz que o app foi atualizado e leva à versão nova", async ({ page }) => {
    const title = "Regar as plantas da varanda";
    await page.goto("/agenda/tarefas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    await page.getByRole("dialog").locator("#task-title").fill(title);
    await page.getByRole("dialog").getByRole("button", { name: "Adicionar tarefa" }).click();
    const task = page.getByRole("checkbox", { name: `Concluir: ${title}` });
    await expect(task).toBeVisible();

    const restore = await withoutTheAction(page);
    await task.click();
    await expect(page.getByRole("heading", { name: "O app foi atualizado" })).toBeVisible();
    await expect(page.getByText("Não foi possível carregar")).toHaveCount(0);
    await restore();
    await page.getByRole("button", { name: "Recarregar" }).click();
    // Nada foi feito pela metade: a tarefa continua aberta, e agora dá para concluir.
    await expect(task).toBeVisible();
    await serverAction(page, () => task.click());
    await expect(task).toHaveCount(0);
  });

  test("a água registrada nesse momento fica no aparelho e é enviada sozinha", async ({ page }) => {
    await page.goto("/nutricao/agua");
    const restore = await withoutTheAction(page);
    await page.getByRole("button", { name: /^Registrar \d+ ml .+$/ }).first().click();
    await expect(page.getByText(/^O app foi atualizado: registro guardado no aparelho/)).toBeVisible();
    await expect(page.getByText(/^Sem conexão/)).toHaveCount(0);
    await restore();
    await page.reload();
    await expect(page.getByText("1 registro de água feito offline foi sincronizado.")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("p27-agua-pendente"))).toBeNull();
  });
});
