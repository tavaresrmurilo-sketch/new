import { E2E } from "./env";
import { expect, serverAction, snap, test } from "./fixtures";

test.describe("Central de notificações", () => {
  test.skip(!E2E.outboxSecret, "Precisa do segredo de testes (E2E_OUTBOX_SECRET) para criar avisos de exemplo.");

  test("histórico com lidas e não lidas, aviso repetido substituído, filtros, contador e link direto", async ({ page }) => {
    // Avisos de exemplo só para a conta de teste: água, treino e água de novo (o segundo substitui o primeiro).
    const res = await page.request.post("/api/test/notificacoes", { headers: { authorization: `Bearer ${E2E.outboxSecret}` }, data: { email: E2E.person.email } });
    expect(res.status()).toBe(200);

    // Na tela Hoje, "Mais" avisa que há não lidas e, aberto, mostra quantas.
    await page.goto("/hoje");
    const nav = page.getByRole("navigation", { name: "Principal" });
    await nav.getByRole("button", { name: /^Mais \(\d+ notificaç(ão não lida|ões não lidas)\)$/ }).click();
    await page.getByRole("dialog", { name: "Mais" }).getByRole("link", { name: /^Notificações \d+ não lidas$/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Notificações" })).toBeVisible();
    await snap(page, "central-notificacoes");

    // Não lidas em filtros fora da vista não podem fazer a página inteira rolar para o lado.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: size.height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.setViewportSize(size);

    // Controle de duplicidade: o aviso de água mais novo fica não lido; o anterior, substituído, fica lido.
    const water = page.locator("li[data-notification]", { hasText: "Hora de beber água" });
    await expect(water).toHaveCount(2);
    await expect(water.filter({ hasText: "1 de 2,5 L" })).toHaveAttribute("data-notification", "nao-lida");
    await expect(water.filter({ hasText: "0,5 de 2,5 L" })).toHaveAttribute("data-notification", "lida");

    // Filtro por categoria.
    await page.getByRole("link", { name: /^Água/ }).click();
    await expect(page).toHaveURL(/categoria=hidratacao/);
    await expect(page.locator("li[data-notification]", { hasText: "Treino às 18:00" })).toHaveCount(0);
    await expect(water).toHaveCount(2);

    // Marcar como lida e como não lida.
    await page.goto("/notificacoes?filtro=nao-lidas");
    const training = page.locator("li[data-notification]", { hasText: "Treino às 18:00" });
    await expect(training).toHaveAttribute("data-notification", "nao-lida");
    await serverAction(page, () => training.getByRole("button", { name: "Marcar como lida: Treino às 18:00" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText("Marcada como lida.")).toBeVisible();
    await page.goto("/notificacoes");
    await serverAction(page, () => training.getByRole("button", { name: "Marcar como não lida: Treino às 18:00" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText("Marcada como não lida.")).toBeVisible();

    // Link direto: tocar no aviso abre a tela dele e marca como lido.
    await page.goto("/notificacoes");
    await training.getByRole("link").click();
    await page.waitForURL(/\/treino$/);
    await page.goto("/notificacoes");
    await expect(training).toHaveAttribute("data-notification", "lida");

    // Marcar todas como lidas: o aviso some do "Mais".
    const markAll = page.getByRole("button", { name: "Marcar todas como lidas" });
    if (await markAll.isVisible()) {
      await serverAction(page, () => markAll.click());
      await expect(page.locator("[data-sonner-toast]").getByText(/marcadas? como lidas?/)).toBeVisible();
    }
    await page.goto("/hoje");
    await nav.getByRole("button", { name: "Mais", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Mais" }).getByRole("link", { name: "Notificações", exact: true })).toBeVisible();

    // Outra conta não abre o aviso: o link de um id qualquer só volta para a central.
    await page.goto("/notificacoes/abrir/00000000-0000-4000-8000-000000000000");
    await expect(page).toHaveURL(/\/notificacoes$/);
  });

  test("ajustes por categoria e resumo do dia personalizável", async ({ page }) => {
    await page.goto("/ajustes#notificacoes");
    const section = page.locator("#notificacoes");
    for (const group of ["Resumos", "Treino e movimento", "Alimentação", "Hidratação", "Sono e recuperação", "Hábitos", "Agenda", "Suporte, convites e comunicados"]) {
      await expect(section.locator("legend", { hasText: group })).toBeVisible();
    }
    const summary = section.locator("#notif-resumos");
    await summary.locator('input[name="summaryTime"]').fill("07:40");
    // Inclui a meta de água e a hora de dormir no resumo (rótulos visíveis; as caixas ficam ocultas).
    for (const label of ["Meta de água", "Hora de dormir"]) {
      const box = summary.getByRole("checkbox", { name: label });
      if (!(await box.isChecked())) await summary.locator("label", { hasText: label }).click();
    }
    await serverAction(page, () => section.getByRole("button", { name: "Salvar notificações" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText("Notificações atualizadas.")).toBeVisible();
    await page.reload();
    await expect(summary.locator('input[name="summaryTime"]')).toHaveValue("07:40");
    await expect(summary.getByRole("checkbox", { name: "Meta de água" })).toBeChecked();
    await expect(summary.getByRole("checkbox", { name: "Hora de dormir" })).toBeChecked();
    await expect(summary.getByRole("checkbox", { name: "Treino ou descanso" })).toBeChecked();

    // O resumo aparece na lista de hoje no horário escolhido (ou já enviado/passado, conforme a hora do teste).
    await page.goto("/ajustes/lembretes");
    await expect(page.getByRole("heading", { level: 1, name: "Lembretes de hoje" })).toBeVisible();

    // Volta ao padrão (resumo 5 min depois de acordar, sem os itens extras).
    await page.goto("/ajustes#notificacoes");
    await summary.locator('input[name="summaryTime"]').fill("");
    for (const label of ["Meta de água", "Hora de dormir"]) await summary.locator("label", { hasText: label }).click();
    await serverAction(page, () => section.getByRole("button", { name: "Salvar notificações" }).click());
    await expect(page.locator("[data-sonner-toast]").getByText("Notificações atualizadas.")).toBeVisible();
  });
});
