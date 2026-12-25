import type { Locator, Page } from "@playwright/test";
import { expect, serverAction, snap, test } from "./fixtures";

// Só os cartões visíveis: durante o carregamento em partes (streaming) o conteúdo novo chega
// primeiro num contêiner oculto antes de ir para o lugar.
const cardIds = (page: Page) =>
  page.locator("main [data-card]").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute("data-card")));
const card = (page: Page, id: string) => page.locator(`main [data-card="${id}"]`).filter({ visible: true });
const box = async (target: Locator) => (await target.boundingBox())!;

test.describe("Painel Hoje", () => {
  test("no alto: perfil ao lado da saudação, traçado duplo à direita, pontos, água e alimentação", async ({ page }) => {
    await page.goto("/hoje");
    const greeting = page.getByRole("heading", { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), / });
    const profile = page.getByRole("link", { name: "Seu perfil" });
    await expect(profile).toHaveAttribute("href", "/ajustes#perfil");
    const [p, g] = [await box(profile), await box(greeting)];
    expect(p.x + p.width).toBeLessThanOrEqual(g.x);
    expect(p.y).toBeLessThan(g.y + g.height);
    expect(g.y).toBeLessThan(p.y + p.height);

    // Eletrocardiograma duplo: dois traçados, encostados no canto direito, acima da saudação.
    const ecg = page.locator("[data-brand-bar] [data-ecg]");
    await expect(ecg.locator("path")).toHaveCount(2);
    const e = await box(ecg);
    const width = page.viewportSize()!.width;
    expect(e.x).toBeGreaterThan(width / 2);
    expect(width - (e.x + e.width)).toBeLessThan(24);
    expect(e.y + e.height).toBeLessThanOrEqual(g.y);

    // Pontos, água e alimentação lado a lado, ações rápidas, rotina e acompanhamento, nesta ordem.
    const [points, water, meals, actions, routine, progress] = [
      await box(page.getByTestId("botao-pontos")),
      await box(card(page, "agua")),
      await box(card(page, "refeicao").first()),
      await box(card(page, "acoes")),
      await box(page.getByTestId("rotina")),
      await box(card(page, "progresso")),
    ];
    expect(points.y).toBeGreaterThan(g.y);
    expect(water.y).toBeGreaterThanOrEqual(points.y + points.height);
    expect(meals.y).toBe(water.y);
    expect(meals.x).toBeGreaterThanOrEqual(water.x + water.width);
    expect(actions.y).toBeGreaterThanOrEqual(water.y + water.height);
    expect(routine.y).toBeGreaterThanOrEqual(actions.y + actions.height);
    expect(progress.y).toBeGreaterThanOrEqual(routine.y + routine.height);

    // O calendário saiu da tela inicial (continua na Agenda e em Evolução).
    await expect(page.locator("main").getByRole("img", { name: /Calendário/i })).toHaveCount(0);
    await expect(page.locator('main [data-card="calendario"], main table')).toHaveCount(0);
    await snap(page, "hoje-painel");
  });

  test("rotina em ordem de horário, com cartões que abrem e fecham", async ({ page }) => {
    await page.goto("/hoje");
    const routine = page.getByRole("list", { name: "Rotina de hoje, por horário" });
    const times = await routine.locator(":scope > li").evaluateAll((items) => items.map((li) => li.querySelector("span.num")!.textContent!.trim()));
    expect(times.length).toBeGreaterThan(3);
    for (const time of times) expect(time).toMatch(/^\d{2}:\d{2}$/);
    // Começa ao acordar; quem dorme depois da meia-noite tem o "dormir" no fim, por isso só ele pode voltar.
    const inDay = times.slice(0, -1);
    expect(inDay).toEqual([...inDay].sort());

    const wake = routine.getByRole("button", { name: /Acordar/ });
    const before = await wake.getAttribute("aria-expanded");
    await wake.click();
    await expect(wake).toHaveAttribute("aria-expanded", before === "true" ? "false" : "true");
    if (before === "true") await wake.click();
    await expect(routine.getByRole("link", { name: "Abrir recuperação" })).toBeVisible();
    await wake.click();
    await expect(wake).toHaveAttribute("aria-expanded", "false");
    await expect(routine.getByRole("link", { name: "Abrir recuperação" })).toHaveCount(0);

    // Hábito marcado e desmarcado num toque, e o que ficou salvo é o que o servidor confirmou.
    const habits = card(page, "habitos");
    const toggle = habits.getByRole("button", { name: /^Hábitos/ });
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    const habit = habits.getByRole("checkbox").first();
    const name = (await habit.getAttribute("aria-label"))!.replace(/^(Concluir|Desmarcar): /, "");
    const was = await habit.getAttribute("aria-checked");
    await serverAction(page, () => habit.click());
    await page.reload();
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    const again = habits.getByRole("checkbox", { name: new RegExp(`: ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) });
    await expect(again).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
    await serverAction(page, () => again.click());
    await expect(again).toHaveAttribute("aria-checked", was!);
  });

  test("personalizar: esconder e reordenar cartões fica salvo na conta; restaurar volta ao padrão", async ({ page }) => {
    await page.goto("/hoje");
    await expect(card(page, "tarefas").first()).toBeVisible();

    await page.getByRole("button", { name: "Personalizar o painel" }).click();
    const sheet = page.getByRole("dialog", { name: "Personalizar o painel" });
    await expect(sheet.getByRole("switch", { name: "Mostrar Tarefas" })).toHaveAttribute("aria-checked", "true");
    await sheet.getByRole("switch", { name: "Mostrar Tarefas" }).click();
    await expect(sheet.getByRole("switch", { name: "Mostrar Tarefas" })).toHaveAttribute("aria-checked", "false");
    // O alto e a rotina têm lugar certo; só o acompanhamento muda de ordem.
    await expect(sheet.getByRole("button", { name: /^Mover Água/ })).toHaveCount(0);
    await sheet.getByRole("button", { name: "Mover Resumo da semana para cima" }).click();
    await snap(page, "hoje-personalizar");
    await sheet.getByRole("button", { name: "Salvar painel" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText("Painel atualizado.")).toBeVisible();
    await expect(sheet).toBeHidden();
    await expect(card(page, "tarefas")).toHaveCount(0);
    let ids = await cardIds(page);
    expect(ids.indexOf("semana")).toBeLessThan(ids.indexOf("conquistas"));

    // Continua assim depois de recarregar (fica salvo na conta, não no aparelho).
    await page.reload();
    await expect(card(page, "progresso")).toBeVisible();
    await expect(card(page, "tarefas")).toHaveCount(0);
    ids = await cardIds(page);
    expect(ids.indexOf("semana")).toBeLessThan(ids.indexOf("conquistas"));

    await page.getByRole("button", { name: "Personalizar o painel" }).click();
    await page.getByRole("dialog", { name: "Personalizar o painel" }).getByRole("button", { name: "Restaurar padrão" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText("Painel restaurado.")).toBeVisible();
    await expect(card(page, "tarefas").first()).toBeVisible();
    ids = await cardIds(page);
    expect(ids.indexOf("conquistas")).toBeLessThan(ids.indexOf("semana"));
  });

  test("água em um toque enche o anel na hora, fica salva e pode ser desfeita", async ({ page }) => {
    await page.goto("/hoje");
    const water = card(page, "agua");
    const ring = water.getByRole("img", { name: /^Água de hoje: \d+% da meta/ });
    const before = (await ring.getAttribute("aria-label"))!;
    await serverAction(page, () => water.getByRole("button", { name: /^Registrar \d+ ml de água/ }).click());
    await expect(ring).not.toHaveAttribute("aria-label", before);
    const after = (await ring.getAttribute("aria-label"))!;
    await page.reload();
    await expect(ring).toHaveAttribute("aria-label", after);

    // As outras quantidades e o "desfazer" ficam no botão ao lado.
    await water.getByRole("button", { name: "Outras quantidades de água" }).click();
    const sheet = page.getByRole("dialog", { name: "Água de hoje" });
    await serverAction(page, () => sheet.getByRole("button", { name: /Desfazer/ }).click());
    await expect(page.locator("[data-sonner-toast]").getByText(/ml removidos\.$/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ring).toHaveAttribute("aria-label", before);
  });
});
