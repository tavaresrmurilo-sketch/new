import type { Page } from "@playwright/test";
import { expect, serverAction, snap, test } from "./fixtures";

/**
 * Ficha do instrutor: cadastro manual com séries diferentes, importação (texto, imagem lida no
 * aparelho e PDF) com revisão, treino com carga planejada × realizada sem mudar a ficha.
 * As fichas criadas aqui ficam sem dias da semana (não mudam os dias de treino dos outros testes)
 * e são excluídas no fim de cada teste.
 */
const SHEET_TEXT = `Treino X - Teste de importação
Supino reto com barra 4x10 30kg desc 90s
Remada cavalinho 3x12/10/8 40/45/50kg
Prancha 3x30s
Treino Y - Pernas
Agachamento livre 4x8 60kg desc 2min`;

async function deletePlan(page: Page, name: string) {
  await page.goto("/treino/fichas");
  const link = page.getByRole("link", { name: new RegExp(name) }).first();
  if ((await link.count()) === 0) return;
  await link.click();
  await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Excluir ficha" }).click();
  await page.getByRole("button", { name: "Excluir a ficha?" }).click();
  await page.waitForURL(/\/treino\/fichas$/);
}

async function startImport(page: Page) {
  await page.goto("/treino/fichas");
  await page.getByRole("link", { name: "Importar ficha" }).first().click();
  await page.waitForURL("**/treino/importar");
  await expect(page.getByRole("heading", { name: "Importar ficha" })).toBeVisible();
}

test.describe("Ficha do instrutor", () => {
  test("cadastro manual: séries com repetições e cargas diferentes, observações, duplicar e treino com carga planejada", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/treino/fichas");
    await page.getByRole("button", { name: "Nova" }).click();
    await page.fill("#plan-name", "Treino Manual E2E");
    await page.fill("#plan-time", "07:15");
    await page.getByRole("button", { name: "Criar ficha" }).click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}$/);

    await page.getByRole("button", { name: "Adicionar exercício" }).click();
    // Nome próprio da academia (sem histórico em comum com os outros testes de treino).
    await page.fill("#add-exercise", "Supino articulado na máquina");
    await page.getByLabel("Diferente em cada série").check();
    const rows: Array<[string, string]> = [
      ["12", "20"],
      ["10", "22,5"],
      ["8", "25"],
    ];
    for (const [i, [reps, kg]] of rows.entries()) {
      await page.getByLabel(`Repetições da série ${i + 1}`).fill(reps);
      await page.getByLabel(`Carga da série ${i + 1} (kg)`).fill(kg);
    }
    await page.getByRole("button", { name: "1min30" }).click();
    await page.fill("#add-notes", "Descer em 3 segundos");
    await serverAction(page, () => page.getByRole("button", { name: "Adicionar à ficha" }).click());
    await expect(page.getByText("3 × 12/10/8 · 20/22,5/25 kg")).toBeVisible();
    await expect(page.getByText("Descer em 3 segundos")).toBeVisible();
    await snap(page, "ficha-manual");

    // Duplicar o exercício (fica logo abaixo).
    await serverAction(page, () => page.getByRole("button", { name: "Duplicar Supino articulado na máquina" }).click());
    await expect(page.getByText("3 × 12/10/8 · 20/22,5/25 kg")).toHaveCount(2);

    // Treino: cada série mostra o planejado da ficha; mudar a carga hoje não muda a ficha.
    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\//);
    await expect(page.getByText("Agora").first()).toBeVisible();
    await expect(page.getByLabel("Planejado na ficha para a série 2: 22,5 kg × 10").first()).toBeVisible();
    const load2 = page.getByLabel("Carga da série 2").first();
    await expect(load2).toHaveValue("22,5");
    await load2.fill("25");
    for (const n of [1, 2, 3]) {
      await serverAction(page, () => page.getByRole("button", { name: `Marcar série ${n} como feita` }).first().click());
    }
    await expect(page.getByText(/Próximo:/)).toBeVisible();
    await snap(page, "treino-planejado");
    await page.getByRole("button", { name: "Concluir" }).click();
    await expect(page.getByText("Atualizar a ficha com as cargas de hoje? (opcional)")).toBeVisible();
    await expect(page.getByText("Ficha: 20/22,5/25 kg → hoje: 20/25/25 kg").first()).toBeVisible();
    await page.locator('label:has(input[name="perceivedEffort"][value="7"])').click();
    await page.getByRole("button", { name: "Salvar treino" }).click();
    await page.waitForURL(/\/treino\/resumo\//);

    // A ficha continua com as cargas prescritas.
    await page.goto("/treino/fichas");
    await page.getByRole("link", { name: /Treino Manual E2E/ }).click();
    await expect(page.getByText("3 × 12/10/8 · 20/22,5/25 kg").first()).toBeVisible();
    await deletePlan(page, "Treino Manual E2E");
  });

  test("importar por texto: revisão de tudo antes de salvar, com o nome exato dos exercícios", async ({ page }) => {
    await startImport(page);
    await page.getByRole("button", { name: /Colar texto/ }).click();
    await page.fill("#ficha-texto", SHEET_TEXT);
    await page.getByRole("button", { name: "Ler ficha e revisar" }).click();
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible();
    const sheetX = page.getByRole("region", { name: "Ficha Treino X" });
    await expect(sheetX.getByLabel("Exercício 2 da Treino X")).toHaveValue("Remada cavalinho");
    await expect(sheetX.getByLabel("Carga de Remada cavalinho")).toHaveValue("40/45/50");
    await expect(sheetX.getByText(/Com demonstração/).first()).toBeVisible();
    await expect(sheetX.getByText("Exercício novo, com o nome da sua ficha").first()).toBeVisible();
    // Corrige na revisão: carga da prancha não existe, observação nova.
    await sheetX.getByLabel("Observações de Prancha").fill("Abdômen contraído");
    await snap(page, "importar-revisao");
    await page.getByRole("button", { name: "Salvar 2 fichas" }).click();
    await page.waitForURL(/\/treino\/fichas\?importadas=2/);
    await expect(page.getByText("2 fichas importadas.", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: /Treino X/ }).click();
    await expect(page.getByText("Remada cavalinho")).toBeVisible();
    await expect(page.getByText("3 × 12/10/8 · 40/45/50 kg")).toBeVisible();
    await expect(page.getByText("Abdômen contraído")).toBeVisible();
    await deletePlan(page, "Treino X");
    await deletePlan(page, "Treino Y");
  });

  test("importar por foto ou captura: leitura no próprio aparelho, sem IA", async ({ page, browser }) => {
    test.setTimeout(180_000);
    // Gera a "captura de tela" de uma ficha.
    const render = await browser.newPage({ viewport: { width: 720, height: 420 } });
    await render.setContent(`<body style="margin:24px;font:28px/1.5 Arial,sans-serif;color:#111;background:#fff"><b>TREINO X - Peito</b><br>Supino reto com barra 4x10 30kg<br>Crucifixo na maquina 3x12 35kg<br>Triceps corda 3x15 25kg</body>`);
    const png = await render.screenshot();
    await render.close();

    await startImport(page);
    await page.getByRole("button", { name: /Foto ou captura de tela/ }).click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByText("Escolher foto ou captura de tela").click();
    await (await chooser).setFiles({ name: "ficha.png", mimeType: "image/png", buffer: png });
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible({ timeout: 150_000 });
    await expect(page.locator("#ficha-texto")).toHaveCount(0);
    const names = await page.getByRole("region", { name: /Ficha/ }).first().locator("input[aria-label^='Exercício']").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    expect(names.join(" | ")).toMatch(/Supino reto com barra/i);
    expect(names.length).toBeGreaterThanOrEqual(3);
    await page.getByRole("button", { name: "Voltar" }).click();
  });

  test("importar PDF: lido no próprio aparelho (até 4 MB), sem enviar o arquivo; vira a mesma revisão", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const render = await browser.newPage();
    await render.setContent(`<body style="font:14px Arial"><h2>TREINO Z - Costas</h2><p>Puxada frontal 4x10 50kg desc 60s</p><p>Remada baixa na polia 3x12 45kg</p></body>`);
    const small = await render.pdf({ format: "A4" });
    await render.close();
    // Um PDF real de academia passa fácil de 1 MB por causa das imagens: completa até uns 3 MB.
    const pdf = Buffer.concat([small, Buffer.from(`\n%${"x".repeat(3_000_000)}\n`)]);

    await startImport(page);
    await page.getByRole("button", { name: /Arquivo PDF/ }).click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByText("Escolher PDF (até 4 MB)").click();
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET" && Number(r.headers()["content-length"] ?? r.postDataBuffer()?.length ?? 0) > 10_000) sent.push(r.url());
    });
    await (await chooser).setFiles({ name: "ficha.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible({ timeout: 60_000 });
    expect(sent, "o arquivo não sai do aparelho").toEqual([]);
    const sheet = page.getByRole("region", { name: "Ficha Treino Z" });
    await expect(sheet.getByLabel("Exercício 1 da Treino Z")).toHaveValue("Puxada frontal");
    await expect(sheet.getByLabel("Carga de Puxada frontal")).toHaveValue("50");
    await page.getByRole("button", { name: "Voltar" }).click();
  });
});
