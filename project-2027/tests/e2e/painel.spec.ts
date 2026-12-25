import type { Locator, Page } from "@playwright/test";
import { expect, serverAction, snap, test } from "./fixtures";

// Só os cartões visíveis: durante o carregamento em partes (streaming) o conteúdo novo chega
// primeiro num contêiner oculto antes de ir para o lugar.
const cardIds = (page: Page) =>
  page.locator("main [data-card]").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getAttribute("data-card")));
const card = (page: Page, id: string) => page.locator(`main [data-card="${id}"]`).filter({ visible: true });
const box = async (target: Locator) => (await target.boundingBox())!;

/** Tela inteira e parada: a entrada desliza por um instante, e medir antes disso dá posições de passagem. */
async function settled(page: Page) {
  await expect(card(page, "progresso")).toBeVisible();
  await page.evaluate(async () => {
    const running = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(running.map((a) => a.finished));
  });
}

/** Caixa na unidade da imagem de referência (941 de largura), que acompanha a largura do celular. */
async function onReference(page: Page, target: Locator) {
  const unit = Math.min(page.viewportSize()!.width, 432) / 941;
  const b = await box(target);
  return { left: b.x / unit, top: b.y / unit, right: (b.x + b.width) / unit, bottom: (b.y + b.height) / unit };
}

/** Abre um cartão da rotina que está fechado. */
async function openCard(toggle: Locator) {
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

test.describe("Painel Hoje", () => {
  test("celular: cada parte no lugar da imagem de referência", async ({ page }) => {
    await page.goto("/hoje");
    await expect(page.getByRole("heading", { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), .+!$/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Seu perfil" })).toHaveAttribute("href", "/ajustes#perfil");
    const bar = page.locator("[data-brand-bar]");
    // Eletrocardiograma duplo: um traçado azul e um verde.
    await expect(bar.locator("[data-ecg] path")).toHaveCount(2);
    await settled(page);

    // Medidas da imagem, com folga de 8 unidades (menos de 4 pixels no celular).
    const parts: Array<[string, Locator, Partial<Record<"left" | "top" | "right" | "bottom", number>>]> = [
      ["coração", bar.locator("[data-mark]"), { left: 31, top: 22, right: 121, bottom: 112 }],
      ["eletrocardiograma", bar.locator("[data-ecg]"), { left: 503, top: 30, right: 911, bottom: 84 }],
      ["pontos", page.getByTestId("botao-pontos"), { top: 125, right: 914, bottom: 178 }],
      ["perfil", page.getByTestId("perfil"), { left: 806, top: 193, right: 910, bottom: 297 }],
      ["água", page.getByRole("region", { name: "Água", exact: true }), { left: 23, top: 456, right: 455, bottom: 768 }],
      ["calorias", page.getByRole("region", { name: "Calorias", exact: true }), { left: 482, top: 456, right: 919, bottom: 768 }],
      ["primeiro cartão da rotina", page.getByRole("list", { name: "Rotina de hoje, por horário" }).locator(":scope > li").first(), { left: 27, top: 898, right: 915 }],
    ];
    for (const [name, target, expected] of parts) {
      const got = await onReference(page, target);
      for (const [side, value] of Object.entries(expected)) expect(Math.abs(got[side as keyof typeof got] - value), `${name}, ${side}: ${got[side as keyof typeof got].toFixed(1)} em vez de ${value}`).toBeLessThanOrEqual(8);
    }

    // Abaixo da rotina: ações rápidas e acompanhamento, nesta ordem.
    const [routine, anytime, actions, progress] = [await box(page.getByTestId("rotina")), await box(page.getByTestId("qualquer-hora")), await box(card(page, "acoes")), await box(card(page, "progresso"))];
    expect(anytime.y).toBeGreaterThanOrEqual(routine.y + routine.height);
    expect(actions.y).toBeGreaterThanOrEqual(anytime.y + anytime.height);
    expect(progress.y).toBeGreaterThanOrEqual(actions.y + actions.height);

    // O calendário saiu da tela inicial (continua na Agenda e em Evolução).
    await expect(page.locator("main").getByRole("img", { name: /Calendário/i })).toHaveCount(0);
    await expect(page.locator('main [data-card="calendario"], main table')).toHaveCount(0);
    await snap(page, "hoje-painel");
  });

  test("computador: a rotina de um lado, ações e acompanhamento do outro", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/hoje");
    await settled(page);
    const [greeting, points, profile, water, meals, routine, actions, progress] = [
      await box(page.getByRole("heading", { level: 1 })),
      await box(page.getByTestId("botao-pontos")),
      await box(page.getByTestId("perfil")),
      await box(card(page, "agua")),
      await box(card(page, "refeicao").first()),
      await box(page.getByTestId("rotina")),
      await box(card(page, "acoes")),
      await box(card(page, "progresso")),
    ];
    // Saudação, pontos e perfil na mesma faixa, da esquerda para a direita.
    expect(points.x).toBeGreaterThanOrEqual(greeting.x + greeting.width);
    expect(profile.x).toBeGreaterThanOrEqual(points.x + points.width);
    expect(water.y).toBeGreaterThanOrEqual(greeting.y + greeting.height);
    expect(meals.y).toBe(water.y);
    expect(meals.x).toBeGreaterThanOrEqual(water.x + water.width);
    expect(routine.y).toBeGreaterThanOrEqual(water.y + water.height);
    expect(actions.x).toBeGreaterThanOrEqual(routine.x + routine.width);
    expect(actions.y).toBeLessThan(routine.y);
    expect(progress.x).toBe(actions.x);
    expect(progress.y).toBeGreaterThanOrEqual(actions.y + actions.height);
    await snap(page, "hoje-computador");
  });

  test("rotina: o principal à vista, o dia inteiro em ordem de horário e cartões que abrem e fecham", async ({ page }) => {
    await page.goto("/hoje");
    const routine = page.getByRole("list", { name: "Rotina de hoje, por horário" });
    const main = await routine.locator(":scope > li").count();
    await page.getByRole("button", { name: "Ver o dia inteiro" }).click();
    await expect(page.getByRole("button", { name: "Ver só o principal" })).toHaveAttribute("aria-expanded", "true");
    const times = (await routine.locator("[data-lead]").allInnerTexts()).map((t) => t.trim());
    expect(times.length).toBeGreaterThan(3);
    expect(times.length).toBeGreaterThan(main);
    for (const time of times) expect(time).toMatch(/^\d{2}:\d{2}$/);
    // Começa ao acordar; quem dorme depois da meia-noite tem o "dormir" no fim, por isso só ele pode voltar.
    const inDay = times.slice(0, -1);
    expect(inDay).toEqual([...inDay].sort());

    const wake = routine.getByRole("button", { name: /Acordar/ });
    await openCard(wake);
    await expect(routine.getByRole("link", { name: "Abrir recuperação" })).toBeVisible();
    await wake.click();
    await expect(wake).toHaveAttribute("aria-expanded", "false");
    await expect(routine.getByRole("link", { name: "Abrir recuperação" })).toHaveCount(0);
    await page.getByRole("button", { name: "Ver só o principal" }).click();
    await expect(routine.locator(":scope > li")).toHaveCount(main);

    // Hábito marcado e desmarcado num toque, e o que ficou salvo é o que o servidor confirmou.
    const habits = card(page, "habitos");
    const toggle = habits.getByRole("button", { name: /^\d+ de \d+.*Hábitos/ });
    await openCard(toggle);
    const habit = habits.getByRole("checkbox").first();
    const name = (await habit.getAttribute("aria-label"))!.replace(/^(Concluir|Desmarcar): /, "");
    const was = await habit.getAttribute("aria-checked");
    await serverAction(page, () => habit.click());
    await page.reload();
    await openCard(toggle);
    const again = habits.getByRole("checkbox", { name: new RegExp(`: ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) });
    await expect(again).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
    await serverAction(page, () => again.click());
    await expect(again).toHaveAttribute("aria-checked", was!);

    // Um link para os hábitos (das conquistas e missões) já chega com o cartão aberto.
    await page.goto("/treino");
    await page.goto("/hoje#habitos");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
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

  test("água em um toque enche a barra na hora, fica salva e pode ser desfeita", async ({ page }) => {
    await page.goto("/hoje");
    const water = card(page, "agua");
    const toast = page.locator("[data-sonner-toast]");
    const bar = water.getByRole("progressbar", { name: /^Água de hoje: \d+% da meta, [\d,]+ de [\d,]+ litros$/ });
    const add = water.getByRole("button", { name: /^Registrar \d+ ml de água/ });
    const before = (await bar.getAttribute("aria-label"))!;
    await serverAction(page, () => add.click());
    await expect(bar).not.toHaveAttribute("aria-label", before);
    const after = (await bar.getAttribute("aria-label"))!;
    await page.reload();
    await expect(bar).toHaveAttribute("aria-label", after);

    // Outras quantidades, voz e o "desfazer" ficam a um toque, na parte de cima do cartão.
    await water.getByRole("button", { name: "Outras quantidades de água" }).click();
    const sheet = page.getByRole("dialog", { name: "Água de hoje" });
    await serverAction(page, () => sheet.getByRole("button", { name: /Desfazer/ }).click());
    await expect(toast.getByText(/ml removidos\.$/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(bar).toHaveAttribute("aria-label", before);

    // Tocou sem querer: o próprio aviso desfaz.
    await serverAction(page, () => add.click());
    await expect(bar).toHaveAttribute("aria-label", after);
    await serverAction(page, () => toast.getByRole("button", { name: "Desfazer" }).click());
    await expect(bar).toHaveAttribute("aria-label", before);
  });
});
