import { expect, serverAction, snap, test } from "./fixtures";

test.describe("Relatórios semanais e mensais", () => {
  test("semana e mês, com PDF, evolução, conquistas, sugestões e compartilhamento opcional", async ({ page }) => {
    await page.goto("/evolucao/relatorio");
    await expect(page.getByRole("heading", { level: 1, name: "Relatório semanal" })).toBeVisible();
    await expect(page.getByText("O que você conquistou")).toBeVisible();
    await expect(page.getByText("Para o próximo período")).toBeVisible();
    await expect(page.getByText(/^Compartilhar é opcional e envia só este texto/)).toBeVisible();
    await snap(page, "relatorio-semanal");

    const weekPdf = page.getByRole("link", { name: "Baixar PDF" });
    const weekHref = await weekPdf.getAttribute("href");
    expect(weekHref).toMatch(/^\/api\/relatorios\/pdf\?periodo=semana&semana=\d{4}-\d{2}-\d{2}$/);
    const res = await page.request.get(weekHref!);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");

    await page.getByRole("navigation", { name: "Período do relatório" }).getByRole("link", { name: "Mês" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Relatório mensal" })).toBeVisible();
    await expect(page.getByText(/Em andamento · \d+ de \d+ dias|Mês completo/)).toBeVisible();
    const monthHref = await page.getByRole("link", { name: "Baixar PDF" }).getAttribute("href");
    expect(monthHref).toMatch(/^\/api\/relatorios\/pdf\?periodo=mes&mes=\d{4}-\d{2}$/);
    expect((await page.request.get(monthHref!)).status()).toBe(200);
    await page.getByRole("link", { name: "Mês anterior" }).click();
    await expect(page.getByText("Mês completo")).toBeVisible();
    await snap(page, "relatorio-mensal");
  });

  test("3 meses e ano: gráficos de cargas, repetições, frequência e desempenho a partir do treino registrado, na tela e no PDF", async ({ page }) => {
    test.setTimeout(120_000);
    const NAME = "Remada do relatório";
    // Um treino de verdade, com carga e repetições, para o relatório ter o que mostrar.
    await page.goto("/treino/importar");
    await page.getByRole("button", { name: /Colar texto/ }).click();
    await page.fill("#ficha-texto", `Treino R - Relatório\n${NAME} 2x10 25kg`);
    await page.getByRole("button", { name: "Ler ficha e revisar" }).click();
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible();
    await page.getByRole("button", { name: "Salvar ficha" }).click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
    const planUrl = page.url().replace(/\?.*$/, "");
    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\/[0-9a-f-]{36}$/);
    const exercise = page.getByRole("region", { name: NAME });
    for (const n of [1, 2]) await serverAction(page, () => exercise.getByRole("button", { name: `Marcar série ${n} como feita` }).click());
    await page.getByRole("button", { name: "Concluir treino", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator('label:has(input[name=perceivedEffort][value="6"])').click();
    await sheet.getByRole("button", { name: "Salvar treino" }).click();
    await page.waitForURL(/\/treino\/resumo\/[0-9a-f-]{36}$/);

    const tabs = page.getByRole("navigation", { name: "Período do relatório" });
    for (const [tab, title, query] of [
      ["3 meses", "Relatório de 3 meses", /periodo=trimestre&fim=\d{4}-\d{2}-\d{2}$/],
      ["Ano", "Relatório anual", /periodo=ano&mes=\d{4}-\d{2}$/],
    ] as const) {
      await page.goto("/evolucao/relatorio");
      await tabs.getByRole("link", { name: tab, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(tabs.getByRole("link", { name: tab, exact: true })).toHaveAttribute("aria-current", "page");
      const each = tab === "Ano" ? "por mês" : "por semana";
      await expect(page.getByRole("img", { name: `Treinos concluídos ${each}` })).toBeVisible();
      await expect(page.getByRole("img", { name: `Repetições ${each}` })).toBeVisible();
      // Cargas: o exercício treinado, com a maior carga, leva para a evolução dele.
      await expect(page.getByRole("link", { name: new RegExp(`${NAME}.*25 kg`) })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Ao longo do período" })).toBeVisible();
      const href = await page.getByRole("link", { name: "Baixar PDF" }).getAttribute("href");
      expect(href).toMatch(query);
      expect((await page.request.get(href!)).status()).toBe(200);
    }
    await snap(page, "relatorio-anual");

    await page.getByRole("link", { name: new RegExp(`${NAME}.*25 kg`) }).click();
    await page.waitForURL(/\/treino\/evolucao\?e=[0-9a-f-]{36}&periodo=1a$/);
    await expect(page.getByLabel("Escolha o exercício").locator("option:checked")).toContainText(NAME);
    const ranges = page.getByRole("navigation", { name: "Período dos gráficos" });
    await expect(ranges.getByRole("link", { name: "1 ano" })).toHaveAttribute("aria-current", "page");
    await ranges.getByRole("link", { name: "12 semanas" }).click();
    await expect(ranges.getByRole("link", { name: "12 semanas" })).toHaveAttribute("aria-current", "page");
    // O exercício escolhido continua o mesmo ao trocar o período, e os valores aparecem pelo teclado.
    await expect(page.getByLabel("Escolha o exercício").locator("option:checked")).toContainText(NAME);
    const loads = page.getByRole("img", { name: `Cargas por treino: ${NAME}` });
    await loads.focus();
    await page.keyboard.press("End");
    await expect(page.getByText("25 kg", { exact: true }).first()).toBeVisible();
    await snap(page, "evolucao-de-forca");

    // A pergunta pronta abre o assistente, que responde com o que está registrado e leva de volta ao gráfico.
    await page.getByRole("region", { name: "Perguntar ao assistente" }).getByRole("link", { name: `Minha evolução: ${NAME}` }).click();
    await page.waitForURL(/\/assistente/);
    const answer = page.locator("ol[aria-live] > li").last();
    await expect(answer).toContainText("Só há um treino com ele até agora");
    await expect(answer).toContainText("com até 25 kg");
    await answer.getByRole("link", { name: "Ver o gráfico" }).click();
    await page.waitForURL(/\/treino\/evolucao\?e=[0-9a-f-]{36}/);
    await expect(page.getByLabel("Escolha o exercício").locator("option:checked")).toContainText(NAME);

    // Limpa: exclui o treino e a ficha.
    await page.goto("/treino/historico");
    await page.getByRole("button", { name: /^Excluir treino Treino R/ }).first().click();
    await serverAction(page, () => page.getByRole("button", { name: "Excluir?" }).click());
    await page.goto(planUrl);
    await page.getByRole("button", { name: "Excluir ficha" }).click();
    await page.getByRole("button", { name: "Excluir a ficha?" }).click();
    await page.waitForURL(/\/treino\/fichas$/);
  });
});
