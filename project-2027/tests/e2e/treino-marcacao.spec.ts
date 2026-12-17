import type { Page } from "@playwright/test";
import { expect, serverAction, snap, test } from "./fixtures";

/**
 * Marcação direta na ficha do instrutor (correção de "não dá para marcar o exercício como feito").
 * Metas comuns em fichas de academia — faixa ("8-12"), tempo ("20-30s") e minutos ("20 min") —
 * marcam sem digitar nada; o exercício inteiro marca e desmarca; o progresso muda na hora; o que
 * foi digitado é salvo mesmo saindo do app; a ficha do instrutor não muda.
 * Exercícios com nomes próprios (sem histórico em comum com os outros testes de treino); no fim o
 * treino é descartado e a ficha excluída.
 */
const SHEET = `Treino M - Marcação direta
Supino da ficha M 3x8-12 20kg
Prancha da ficha M 3x20-30s
Esteira da ficha M 1x20 min`;

const SUPINO = "Supino da ficha M";
const PRANCHA = "Prancha da ficha M";
const ESTEIRA = "Esteira da ficha M";

async function importSheet(page: Page): Promise<string> {
  await page.goto("/treino/importar");
  await page.getByRole("button", { name: /Colar texto/ }).click();
  await page.fill("#ficha-texto", SHEET);
  await page.getByRole("button", { name: "Ler ficha e revisar" }).click();
  await expect(page.getByText(/Confira antes de salvar/)).toBeVisible();
  await page.getByRole("button", { name: "Salvar ficha" }).click();
  await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
  return page.url().replace(/\?.*$/, "");
}

async function expectPlanUnchanged(page: Page, planUrl: string) {
  await page.goto(planUrl);
  await expect(page.getByText("3 × 8-12 · 20 kg")).toBeVisible();
  await expect(page.getByText("3 × 20-30s")).toBeVisible();
  await expect(page.getByText("1 × 20 min")).toBeVisible();
  const items = page.locator("ol > li").filter({ has: page.getByRole("button", { name: /^Editar / }) });
  await expect(items).toHaveCount(3);
  for (const [i, name] of [SUPINO, PRANCHA, ESTEIRA].entries()) await expect(items.nth(i)).toContainText(name);
}

test.describe("Treino: marcar direto na ficha", () => {
  test("ficha com faixa e tempo: marca série e exercício sem digitar, desfaz, mostra o progresso e salva ao sair do app", async ({ page }) => {
    test.setTimeout(180_000);
    const planUrl = await importSheet(page);
    await expectPlanUnchanged(page, planUrl);

    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\/[0-9a-f-]{36}$/);
    const sessionUrl = page.url();
    const progress = page.getByRole("progressbar", { name: "Progresso do treino" });
    await expect(progress).toHaveAttribute("aria-valuetext", "0% das séries");
    const supino = page.getByRole("region", { name: SUPINO });
    const prancha = page.getByRole("region", { name: PRANCHA });
    const esteira = page.getByRole("region", { name: ESTEIRA });
    // Planejado (da ficha) e feito, sem sugestões automáticas.
    await expect(supino.getByText("Planejado: 3 × 8-12 · 20 kg")).toBeVisible();
    await expect(supino.getByText("Feito: 0 de 3 séries")).toBeVisible();
    await expect(page.getByText(/^Sugestão:/)).toHaveCount(0);

    // Faixa "8-12": marca sem digitar (8 repetições, carga planejada de 20 kg).
    await serverAction(page, () => supino.getByRole("button", { name: "Marcar série 1 como feita" }).click());
    await expect(supino.getByRole("button", { name: "Desmarcar série 1" })).toHaveAttribute("aria-pressed", "true");
    await expect(supino.getByLabel("Repetições da série 1")).toHaveValue("8");
    await expect(supino.getByLabel("Carga da série 1")).toHaveValue("20");
    await expect(progress).toHaveAttribute("aria-valuetext", "14% das séries");

    // Tempo "20-30s" → 20 segundos; "20 min" → 20 minutos. A esteira tem uma série: fica concluída sozinha.
    await serverAction(page, () => prancha.getByRole("button", { name: "Marcar série 1 como feita" }).click());
    await expect(prancha.getByLabel("Segundos da série 1")).toHaveValue("20");
    await serverAction(page, () => esteira.getByRole("button", { name: "Marcar série 1 como feita" }).click());
    await expect(esteira.getByLabel("Minutos da série 1")).toHaveValue("20");
    await expect(esteira.getByText("Concluído", { exact: true })).toBeVisible();
    await expect(esteira.getByRole("button", { name: `Desfazer conclusão de ${ESTEIRA}` })).toHaveAttribute("aria-pressed", "true");

    // Exercício inteiro de uma vez.
    await serverAction(page, () => supino.getByRole("button", { name: `Marcar ${SUPINO} como concluído` }).click());
    await expect(supino.getByText("Concluído", { exact: true })).toBeVisible();
    await expect(supino.getByText("Feito: 3 de 3 séries · 20 kg × 8, 20 kg × 8, 20 kg × 8")).toBeVisible();
    await expect(progress).toHaveAttribute("aria-valuetext", "71% das séries");
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
    await snap(page, "treino-marcacao-exercicio-concluido");

    // Desfazer: volta a contar como por fazer, sem apagar o que foi registrado.
    await serverAction(page, () => supino.getByRole("button", { name: `Desfazer conclusão de ${SUPINO}` }).click());
    await expect(supino.getByRole("button", { name: "Marcar série 1 como feita" })).toBeVisible();
    await expect(supino.getByText("Concluído", { exact: true })).toHaveCount(0);
    await expect(progress).toHaveAttribute("aria-valuetext", "29% das séries");
    await expect(supino.getByLabel("Repetições da série 1")).toHaveValue("8");

    // Saiu do app (troca de app, tela bloqueada, fechar) sem sair do campo: o valor vai na hora.
    await esteira.getByLabel("Minutos da série 1").fill("25");
    const sent = page.waitForResponse((r) => r.url().endsWith("/api/treino/series") && r.request().method() === "POST");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect((await sent).status()).toBe(200);
    await page.reload();
    await expect(esteira.getByLabel("Minutos da série 1")).toHaveValue("25");
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

    // Página Treino: o treino aberto aparece como a ficha do dia, com marcação direta e progresso.
    await page.goto("/treino");
    const today = page.getByRole("progressbar", { name: "Progresso do treino de hoje" });
    await expect(today).toHaveAttribute("aria-valuetext", "29% das séries");
    await expect(page.getByText("Feito: 1 de 1 séries · 25 min")).toBeVisible();
    await serverAction(page, () => page.getByRole("button", { name: `Marcar ${SUPINO} como concluído` }).click());
    await expect(page.getByRole("button", { name: `Desfazer conclusão de ${SUPINO}` })).toHaveAttribute("aria-pressed", "true");
    await expect(today).toHaveAttribute("aria-valuetext", "71% das séries");
    await expect(page.getByText("Feito: 3 de 3 séries · 20 kg × 8, 20 kg × 8, 20 kg × 8")).toBeVisible();
    await snap(page, "treino-ficha-do-dia");
    await serverAction(page, () => page.getByRole("button", { name: `Desfazer conclusão de ${SUPINO}` }).click());
    await expect(today).toHaveAttribute("aria-valuetext", "29% das séries");
    // Mobilidade, recuperação e treinos prontos ficam à parte, como opção.
    await expect(page.getByText("Outras atividades (opcional)")).toBeVisible();
    await expect(page.getByRole("link", { name: "Mobilidade e alongamento" })).toBeVisible();

    // Limpa: descarta o treino; a ficha do instrutor continua igual e é excluída.
    await page.goto(sessionUrl);
    await page.getByRole("button", { name: "Descartar treino" }).click();
    await page.getByRole("button", { name: "Descartar mesmo?" }).click();
    await page.waitForURL(/\/treino(?!\/sessao)/);
    await expectPlanUnchanged(page, planUrl);
    await page.getByRole("button", { name: "Excluir ficha" }).click();
    await page.getByRole("button", { name: "Excluir a ficha?" }).click();
    await page.waitForURL(/\/treino\/fichas$/);
  });
});
