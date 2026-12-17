import { expect, serverAction, snap, test } from "./fixtures";

test.describe("Conquistas e lembretes", () => {
  test("conquistas: nível, missões do dia, desafios da semana, calendário de constância e medalhas", async ({ page }) => {
    await page.goto("/evolucao/conquistas");
    await expect(page.getByRole("heading", { name: "Conquistas", level: 1 })).toBeVisible();
    const missions = page.locator("section, div").filter({ has: page.getByText("Missões de hoje") }).first();
    await expect(missions.getByText(/^Nível \d+ · /)).toBeVisible();
    await expect(page.getByText("Desafios da semana")).toBeVisible();
    await expect(page.getByRole("img", { name: /^Calendário de constância: \d+ de \d+ dias/ })).toBeVisible();
    await expect(page.getByText(/^\d+ de \d+ conquistadas$/)).toBeVisible();
    await expect(page.getByText("Descanso também é treino")).toBeVisible();
    // Nada que premie peso, dieta ou excesso.
    // Nada de emagrecimento, calorias ou jejum (frases que dizem "sem contar calorias" são o oposto e valem).
    await expect(page.locator("main").getByText(/emagre|perder peso|(?<!sem contar )caloria|jejum/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Compartilhar" })).toBeVisible();
    await snap(page, "conquistas");

    // O painel Hoje mostra as mesmas missões, com atalhos para cada uma.
    await page.goto("/hoje");
    await expect(page.getByText("Missões de hoje")).toBeVisible();
    await expect(page.getByRole("link", { name: /Beba a sua meta de água/ })).toHaveAttribute("href", "/nutricao/agua");
  });

  test("lembretes: horário silencioso e limite por dia ficam salvos", async ({ page }) => {
    await page.goto("/ajustes#notificacoes");
    const section = page.locator("#notificacoes");
    const quiet = section.getByRole("checkbox", { name: /Horário silencioso/ });
    await expect(section.getByText("Compromissos e tarefas com horário que você marcou continuam avisando.")).toBeVisible();
    // Clica no rótulo visível (a caixa é visualmente oculta), como a pessoa faria.
    if (!(await quiet.isChecked())) await section.locator('label:has(input[name="quietHours"])').click();
    await expect(quiet).toBeChecked();
    await section.locator('input[name="quietStart"]').fill("22:30");
    await section.locator('input[name="quietEnd"]').fill("06:45");
    await section.locator('select[name="maxPerDay"]').selectOption("5");
    await serverAction(page, () => section.getByRole("button", { name: "Salvar notificações" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText("Notificações atualizadas.")).toBeVisible();
    await page.reload();
    await expect(section.locator('input[name="quietStart"]')).toHaveValue("22:30");
    await expect(section.locator('input[name="quietEnd"]')).toHaveValue("06:45");
    await expect(section.locator('select[name="maxPerDay"]')).toHaveValue("5");
    await expect(section.getByRole("checkbox", { name: /Horário silencioso/ })).toBeChecked();
  });
});
