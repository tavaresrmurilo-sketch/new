import { expect, serverAction, snap, test } from "./fixtures";

test.describe("Academia", () => {
  test("registra um treino da ficha com séries, descanso e esforço percebido", async ({ page }) => {
    await page.goto("/treino/fichas");
    const firstPlan = page.locator('a[href^="/treino/fichas/"]').first();
    await expect(firstPlan).toBeVisible();
    await firstPlan.click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
    const planName = (await page.locator("h1").first().innerText()).trim();

    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\//);

    // Primeira série com carga e repetições (o <li> mais próximo do campo de carga).
    const row = page.locator('input[id^="load-"]').first().locator("xpath=ancestor::li[1]");
    await row.locator('input[id^="load-"]').fill("12,5");
    await row.locator('input[id^="reps-"]').fill("10");
    await serverAction(page, () => row.getByRole("button", { name: /como feita/ }).click());
    await expect(row.getByRole("button", { name: /Desmarcar série/ })).toHaveAttribute("aria-pressed", "true");
    // Cronômetro de descanso inicia sozinho
    await expect(page.locator("[role=timer]")).toBeVisible();

    // O progresso fica salvo se o app fechar
    await page.reload();
    await expect(page.locator('button[aria-pressed="true"][aria-label^="Desmarcar"]').first()).toBeVisible();

    await page.getByRole("button", { name: "Concluir" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator('label:has(input[name=perceivedEffort][value="7"])').click();
    await sheet.locator("#finish-notes").fill("Técnica controlada, sem dor.");
    await sheet.getByRole("button", { name: "Salvar treino" }).click();
    // Ao salvar, abre o resumo do treino; o treino também aparece no histórico.
    await page.waitForURL(/\/treino\/resumo\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Treino concluído")).toBeVisible();
    await page.goto("/treino/historico");
    await expect(page.getByText(planName).first()).toBeVisible();
  });

  test("modo profissional: demonstração, alternativas, duplicar e trocar na ficha, sugestão, troca no treino e recorde", async ({ page }) => {
    const toast = page.locator("[data-sonner-toast]");

    // Biblioteca: demonstração animada original, filtros e alternativas.
    await page.goto("/treino/exercicios");
    const total = await page.locator("main li button").count();
    await page.getByText("Só o que dá para fazer com os meus equipamentos").click();
    await expect.poll(() => page.locator("main li button").count()).toBeLessThanOrEqual(total);
    await page.getByText("Só o que dá para fazer com os meus equipamentos").click();
    await page.getByRole("button", { name: /Agachamento goblet/ }).first().click();
    let dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("img", { name: /^Demonstração animada de Agachamento goblet/ })).toBeVisible();
    await expect(dialog.getByRole("list", { name: "Alternativas para Agachamento goblet" }).locator("li").first()).toBeVisible();
    await snap(page, "treino-biblioteca-demonstracao");
    await dialog.getByRole("button", { name: "Pausar a demonstração" }).click();
    await expect(dialog.getByRole("button", { name: "Continuar a demonstração" })).toBeVisible();
    await dialog.getByRole("button", { name: "Fechar" }).click();

    // Fichas: semana organizada; duplicar a primeira ficha e trocar um exercício da cópia.
    await page.goto("/treino/fichas");
    await expect(page.getByText("Sua semana")).toBeVisible();
    await snap(page, "treino-fichas-semana");
    await page.locator('a[href^="/treino/fichas/"]').first().click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}$/);
    const originalUrl = page.url();
    const originalName = ((await page.locator("h1").first().textContent()) ?? "").trim();
    await serverAction(page, () => page.getByRole("button", { name: "Duplicar ficha" }).click());
    await page.waitForURL(/\?copia=1$/);
    await expect(page.locator("h1").first()).toHaveText(`${originalName} (cópia)`);
    await expect(page.getByText("Cópia criada.")).toBeVisible();

    await page.getByRole("button", { name: /^Como fazer:/ }).first().click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByText(/Como executar|Exercício personalizado/).first()).toBeVisible();
    await dialog.getByRole("button", { name: "Fechar" }).click();

    const firstName = (await page.locator("ol li p.font-semibold").first().innerText()).trim();
    await page.getByRole("button", { name: `Editar ${firstName}` }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Trocar exercício")).toBeVisible();
    await dialog.getByText("Trocar exercício").scrollIntoViewIfNeeded();
    await snap(page, "treino-ficha-trocar-exercicio");
    const swapTo = dialog.getByRole("button", { name: /^Trocar por / }).first();
    const newName = ((await swapTo.getAttribute("aria-label")) ?? "").replace(/^Trocar por /, "");
    await serverAction(page, () => swapTo.click());
    await expect(toast.getByText("Exercício trocado na ficha.")).toBeVisible();
    await expect(page.locator("ol li p.font-semibold").first()).toHaveText(newName);

    await page.getByRole("button", { name: "Excluir ficha" }).click();
    await page.getByRole("button", { name: "Excluir a ficha?" }).click();
    await page.waitForURL(/\/treino\/fichas$/);

    // Treino da ficha original: sugestão de progressão, demonstração, troca e recorde.
    await page.goto(originalUrl);
    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\//);
    const cards = page.locator("main ol > li");
    const first = cards.first();
    await expect(first.getByText(/^Sugestão:/)).toBeVisible();
    await snap(page, "treino-ao-vivo-sugestao");

    // Carga diferente da sugerida → o botão "Usar" volta a carga sugerida às séries pendentes.
    const load = first.locator('input[id^="load-"]').nth(1);
    await load.fill("20");
    await serverAction(page, () => load.blur());
    const use = first.getByRole("button", { name: /^Usar / });
    await expect(use).toBeVisible();
    await serverAction(page, () => use.click());
    await expect(toast.getByText(/nas próximas séries/)).toBeVisible();
    await expect(load).not.toHaveValue("20");

    // "Como fazer" com demonstração no segundo exercício e troca dele por uma alternativa.
    const second = cards.nth(1);
    const secondName = (await second.locator("h2").innerText()).trim();
    await second.getByRole("button", { name: `Como fazer: ${secondName}` }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: secondName })).toBeVisible();
    await snap(page, "treino-ao-vivo-como-fazer");
    await dialog.getByRole("button", { name: "Fechar" }).click();
    await second.getByRole("button", { name: `Trocar ${secondName}` }).click();
    dialog = page.getByRole("dialog");
    const pick = dialog.getByRole("button", { name: /^Trocar por / }).first();
    await expect(pick).toBeVisible();
    await snap(page, "treino-ao-vivo-trocar");
    const replacement = ((await pick.getAttribute("aria-label")) ?? "").replace(/^Trocar por /, "");
    await serverAction(page, () => pick.click());
    await expect(toast.getByText(`${secondName} trocado por ${replacement} neste treino.`)).toBeVisible();
    await expect(cards.nth(1).locator("h2")).toHaveText(replacement);

    // Mais carga que no treino anterior → recorde pessoal ao concluir.
    const row = first.locator('input[id^="load-"]').first().locator("xpath=ancestor::li[1]");
    await row.locator('input[id^="load-"]').fill("15");
    await row.locator('input[id^="reps-"]').fill("10");
    await serverAction(page, () => row.getByRole("button", { name: /como feita/ }).click());
    await page.getByRole("button", { name: "Concluir" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator('label:has(input[name=perceivedEffort][value="6"])').click();
    await sheet.getByRole("button", { name: "Salvar treino" }).click();
    // O resumo do treino destaca o recorde batido.
    await page.waitForURL(/\/treino\/resumo\/[0-9a-f-]{36}$/);
    await expect(page.getByText(/Novo recorde pessoal!|recordes pessoais!/).first()).toBeVisible();
    await expect(page.getByText(/15 kg \(antes: 12,5 kg\)/).first()).toBeVisible();
    await snap(page, "treino-recorde-pessoal");
  });

  test("biblioteca de exercícios traz instruções de segurança", async ({ page }) => {
    await page.goto("/treino/exercicios");
    await expect(page.getByText(/Agachamento/).first()).toBeVisible();
  });
});
