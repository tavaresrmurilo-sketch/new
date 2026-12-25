import { expect, serverAction, test } from "./fixtures";
import { todayInTestZone } from "./env";

test.describe("Organização pessoal", () => {
  test("cria tarefa para hoje, vê no painel e conclui", async ({ page }) => {
    const title = "Arrumar a mochila do treino";
    await page.goto("/agenda/tarefas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#task-title").fill(title);
    await sheet.locator("#task-date").fill(todayInTestZone());
    await sheet.locator("#task-time").fill("20:00");
    await sheet.getByRole("button", { name: "Adicionar tarefa" }).click();
    await expect(page.getByRole("checkbox", { name: `Concluir: ${title}` })).toBeVisible();

    // Aparece no painel do dia
    await page.goto("/hoje");
    const card = page.getByTestId("rotina").locator('[data-card="tarefas"]', { hasText: title });
    const toggle = card.getByRole("button", { name: new RegExp(`^20:00.*${title}`) });
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    await serverAction(page, () => card.getByRole("button", { name: `Concluir: ${title}` }).click());
    // Concluída, sai da rotina (que lista só o que falta fazer).
    await expect(card).toHaveCount(0);

    // Continua concluída depois de recarregar
    await page.goto("/agenda/tarefas");
    await expect(page.getByRole("checkbox", { name: `Concluir: ${title}` })).toHaveCount(0);
  });

  test("cria compromisso com horário e ele aparece na agenda do dia", async ({ page }) => {
    const today = todayInTestZone();
    await page.goto(`/agenda?d=${today}`);
    await page.getByRole("button", { name: "Novo", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#ev-title").fill("Consulta com a fisioterapeuta");
    await expect(sheet.locator("#ev-date")).toHaveValue(today);
    await sheet.locator("#ev-start").fill("18:30");
    await sheet.locator("#ev-end").fill("19:15");
    await sheet.locator("#ev-location").fill("Clínica do bairro");
    await sheet.getByRole("button", { name: "Criar compromisso" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText("Consulta com a fisioterapeuta").first()).toBeVisible();
    await expect(page.getByText("18:30").first()).toBeVisible();
  });

  test("não cria tarefa sem título", async ({ page }) => {
    await page.goto("/agenda/tarefas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#task-title").fill("  ");
    await sheet.getByRole("button", { name: "Adicionar tarefa" }).click();
    // Campo obrigatório: o formulário continua aberto e nada é criado.
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await expect(page.getByRole("checkbox", { name: /^Concluir: \s*$/ })).toHaveCount(0);
  });
});
