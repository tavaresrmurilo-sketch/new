import type { Page } from "@playwright/test";
import { Client } from "pg";
import { E2E } from "./env";
import { expect, serverAction, snap, test } from "./fixtures";

/** Abre a primeira ficha e inicia o treino. */
async function startFromFirstPlan(page: Page) {
  await page.goto("/treino/fichas");
  await page.locator('a[href^="/treino/fichas/"]').first().click();
  await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Iniciar" }).first().click();
  await page.waitForURL(/\/treino\/sessao\//);
  return new URL(page.url()).pathname.split("/").pop()!;
}

const clockText = (page: Page) => page.locator("header").getByText(/^\d{1,2}:\d{2}(:\d{2})?$/).first().innerText();

test.describe("Treino ao vivo: pausa, treino esquecido e resumo", () => {
  test("pausar congela o cronômetro, retomar volta a contar e concluir abre o resumo", async ({ page }) => {
    await startFromFirstPlan(page);
    await expect(page.getByText(/^Iniciado hoje às \d{2}:\d{2}$/)).toBeVisible();

    await serverAction(page, () => page.getByRole("button", { name: "Pausar o treino" }).click());
    await expect(page.getByText("Pausado", { exact: true })).toBeVisible();
    const frozen = await clockText(page);
    await page.waitForTimeout(2_200);
    expect(await clockText(page)).toBe(frozen);
    // A pausa vale depois de recarregar (vem do servidor, não do aparelho).
    await page.reload();
    await expect(page.getByRole("button", { name: "Retomar o treino" })).toBeVisible();
    await serverAction(page, () => page.getByRole("button", { name: "Retomar o treino" }).click());
    await expect(page.getByText("Tempo", { exact: true })).toBeVisible();

    const row = page.locator('input[id^="load-"]').first().locator("xpath=ancestor::li[1]");
    // Carga baixa: os testes seguintes (treino.spec) contam com 12,5 e 15 kg como recordes.
    await row.locator('input[id^="load-"]').fill("5");
    await row.locator('input[id^="reps-"]').fill("10");
    await serverAction(page, () => row.getByRole("button", { name: /como feita/ }).click());
    await expect(page.locator("[role=timer]")).toBeVisible();
    await snap(page, "treino-pausa-descanso");

    await page.getByRole("button", { name: "Concluir", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(/calculada pelo horário das séries/)).toBeVisible();
    await sheet.locator('label:has(input[name=perceivedEffort][value="6"])').click();
    await sheet.getByRole("button", { name: "Salvar treino" }).click();
    await page.waitForURL(/\/treino\/resumo\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Treino concluído")).toBeVisible();
    await expect(page.getByText("Séries", { exact: true })).toBeVisible();
    await expect(page.getByText("10 × 5 kg")).toBeVisible();
    await snap(page, "treino-resumo");
  });

  test("treino esquecido aberto desde ontem: não mostra 20 horas e finaliza com a duração certa", async ({ page }) => {
    test.skip(E2E.remote, "simula o treino esquecido mudando o horário no banco de testes local");
    const sessionId = await startFromFirstPlan(page);
    const row = page.locator('input[id^="load-"]').first().locator("xpath=ancestor::li[1]");
    await row.locator('input[id^="reps-"]').fill("12");
    await serverAction(page, () => row.getByRole("button", { name: /como feita/ }).click());

    // Começou há 20 horas e a última atividade foi 45 minutos depois do início.
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    await db.query(
      `update workout_sessions set started_at = now() - interval '20 hours', last_activity_at = now() - interval '19 hours 15 minutes', date = (now() - interval '20 hours')::date where id = $1`,
      [sessionId],
    );
    await db.end();

    await page.reload();
    const banner = page.locator("section[role=alert]");
    await expect(banner.getByText("Treino esquecido em andamento?")).toBeVisible();
    await expect(banner).toContainText("durou cerca de 45 min");
    // O cronômetro não exibe mais um tempo absurdo.
    await expect(page.locator("header").getByText(/^(1\d|2\d):\d{2}:\d{2}$/)).toHaveCount(0);
    await snap(page, "treino-esquecido");

    await page.getByRole("button", { name: "Finalizar com a duração certa" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByLabel("Duração do treino (minutos)")).toHaveValue("45");
    await sheet.getByLabel("Duração do treino (minutos)").fill("50");
    await sheet.locator('label:has(input[name=perceivedEffort][value="7"])').click();
    await sheet.getByRole("button", { name: "Salvar treino" }).click();
    await page.waitForURL(new RegExp(`/treino/resumo/${sessionId}$`));
    await expect(page.getByText("50 min")).toBeVisible();

    // A tela Hoje não mostra mais treino em andamento.
    await page.goto("/hoje");
    await expect(page.getByText("Treino esquecido em andamento?")).toHaveCount(0);
  });
});
