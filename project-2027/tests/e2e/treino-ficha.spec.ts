import type { Browser, Page } from "@playwright/test";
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

  /** Nada do que a pessoa importa sai do aparelho: guarda os envios maiores que uma ação comum. */
  function uploads(page: Page): string[] {
    const sent: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET" && Number(r.headers()["content-length"] ?? r.postDataBuffer()?.length ?? 0) > 10_000) sent.push(r.url());
    });
    return sent;
  }
  const PHOTO_SHEET = `<body style="margin:24px;font:28px/1.5 Arial,sans-serif;color:#111;background:#fff"><b>TREINO X - Peito</b><br>Supino reto com barra 4x10 30kg<br>Crucifixo na maquina 3x12 35kg<br>Triceps corda 3x15 25kg</body>`;
  async function photoOf(browser: Browser, html: string): Promise<Buffer> {
    const render = await browser.newPage({ viewport: { width: 720, height: 420 } });
    await render.setContent(html);
    const png = await render.screenshot();
    await render.close();
    return png;
  }

  test("importar por texto: revisão de tudo antes de salvar, com o nome exato dos exercícios", async ({ page }) => {
    await startImport(page);
    await page.getByRole("button", { name: /Colar texto/ }).click();
    await page.fill("#ficha-texto", SHEET_TEXT);
    await page.getByRole("button", { name: "Ler ficha e revisar" }).click();
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible();
    await expect(page.getByText("4 de 4 sem dúvidas")).toBeVisible();
    const sheetX = page.getByRole("region", { name: "Ficha Treino X" });
    // Cada exercício aparece resumido; tocar nele abre os campos.
    await expect(sheetX.getByText("3 × 12/10/8 · 40/45/50 kg")).toBeVisible();
    await sheetX.getByRole("button", { name: /Remada cavalinho/ }).click();
    await expect(sheetX.getByLabel("Exercício 2 da Treino X")).toHaveValue("Remada cavalinho");
    await expect(sheetX.getByLabel("Carga de Remada cavalinho")).toHaveValue("40/45/50");
    await expect(sheetX.getByText("Exercício novo, com o nome da sua ficha")).toBeVisible();
    await sheetX.getByRole("button", { name: /Supino reto com barra/ }).click();
    await expect(sheetX.getByText(/Com demonstração/)).toBeVisible();
    // Corrige na revisão: observação nova na prancha.
    await sheetX.getByRole("button", { name: /Prancha/ }).click();
    await sheetX.getByLabel("Observações de Prancha").fill("Abdômen contraído");
    await sheetX.getByRole("button", { name: "Pronto: Prancha" }).click();
    await expect(sheetX.getByText("Abdômen contraído")).toBeVisible();
    await snap(page, "importar-revisao");
    await page.getByRole("button", { name: "Salvar 2 fichas" }).click();
    await page.waitForURL(/\/treino\/fichas\?importadas=2/);
    await expect(page.getByText("2 fichas importadas.", { exact: false })).toBeVisible();
    // Salvou: o rascunho some do aparelho.
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("p27-importacao")))).toEqual([]);
    await page.getByRole("link", { name: /Treino X/ }).click();
    await expect(page.getByText("Remada cavalinho")).toBeVisible();
    await expect(page.getByText("3 × 12/10/8 · 40/45/50 kg")).toBeVisible();
    await expect(page.getByText("Abdômen contraído")).toBeVisible();

    // Importar de novo a mesma ficha: a tela avisa que ela já existe.
    await startImport(page);
    await page.getByRole("button", { name: /Colar texto/ }).click();
    await page.fill("#ficha-texto", SHEET_TEXT);
    await page.getByRole("button", { name: "Ler ficha e revisar" }).click();
    await expect(page.getByText(/Você já tem uma ficha com estes exercícios/)).toBeVisible();
    await page.getByRole("button", { name: "Voltar" }).click();
    await page.getByRole("button", { name: "Descartar" }).click();
    await deletePlan(page, "Treino X");
    await deletePlan(page, "Treino Y");
  });

  test("dúvidas, repetidos e valores fora do comum: apontados antes de salvar e resolvidos na tela", async ({ page }) => {
    await startImport(page);
    await page.getByRole("button", { name: /Colar texto/ }).click();
    await page.fill("#ficha-texto", "Treino R - Repetidos\nSupino reto 2x15 20kg\nTríceps corda 3x12 25kg\nSupino reto 3x8 40kg\nRosca direta 3x10 300kg\nVoador máquina:\n\nTreino S - Igual\nTríceps corda 3x12 25kg\nSupino reto 4x10 30kg\nRosca direta 3x10 30kg");
    await page.getByRole("button", { name: "Ler ficha e revisar" }).click();
    await expect(page.getByText("5 de 7 sem dúvidas")).toBeVisible();
    const sheet = page.getByRole("region", { name: "Ficha Treino R" });
    await expect(sheet.getByText("Repetido: já é o nº 1 desta ficha.")).toBeVisible();
    await expect(sheet.getByText("Carga de 300 kg é fora do comum para este exercício.")).toBeVisible();

    // Salvar com dúvidas abertas pergunta antes; "Conferir" leva à primeira.
    await page.getByRole("button", { name: "Salvar 2 fichas" }).click();
    await expect(page.getByText(/Ainda há 3 dúvidas para conferir/)).toBeVisible();
    await page.getByRole("button", { name: "Conferir", exact: true }).click();
    await sheet.getByRole("button", { name: "Juntar as séries" }).click();
    await expect(sheet.getByText("5 × 15/15/8/8/8 · 20/20/40/40/40 kg")).toBeVisible();
    await sheet.getByRole("button", { name: "Corrigir Rosca direta" }).click();
    await sheet.getByLabel("Carga de Rosca direta").fill("30");
    await expect(sheet.getByText("Carga de 300 kg é fora do comum para este exercício.")).toBeHidden();

    // A linha não reconhecida vira exercício no lugar em que estava; a ficha igual sai da importação.
    await page.getByText("1 linha não reconhecida").click();
    await page.getByRole("button", { name: "Adicionar como exercício: Voador máquina:" }).click();
    await expect(sheet.getByLabel("Exercício 4 da Treino R")).toHaveValue("Voador máquina");
    await sheet.getByRole("button", { name: "Está certo: Voador máquina" }).click();
    const twin = page.getByRole("region", { name: "Ficha Treino S" });
    await expect(twin.getByText(/Tem os mesmos exercícios de “Treino R”/)).toBeVisible();
    await twin.getByRole("button", { name: "Não importar esta" }).click();
    await expect(page.getByText("4 de 4 sem dúvidas")).toBeVisible();

    // A revisão sobrevive a fechar o app no meio.
    await page.waitForTimeout(700);
    await page.reload();
    await expect(page.getByText(/Você tem uma importação para terminar/)).toBeVisible();
    await page.getByRole("button", { name: "Continuar a revisão" }).click();
    await expect(page.getByRole("region", { name: "Ficha Treino R" }).getByText("Voador máquina")).toBeVisible();
    await page.getByRole("button", { name: "Salvar ficha" }).click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}\?importada=1/);
    await expect(page.getByText("5 × 15/15/8/8/8 · 20/20/40/40/40 kg")).toBeVisible();
    await deletePlan(page, "Treino R");
  });

  test("importar por foto ou captura: leitura no próprio aparelho, sem IA e sem enviar a imagem", async ({ page, browser }) => {
    test.setTimeout(180_000);
    const png = await photoOf(browser, PHOTO_SHEET);
    await startImport(page);
    const sent = uploads(page);
    await page.getByRole("button", { name: /Foto ou captura de tela/ }).click();

    // Um arquivo que não é imagem: o aviso fica na tela, e a pessoa tenta de novo no mesmo lugar.
    await page.setInputFiles("#ficha-imagem", { name: "ficha.png", mimeType: "image/png", buffer: Buffer.from("não é uma imagem") });
    await expect(page.getByRole("alert").getByText("Não foi possível abrir esta imagem.", { exact: false })).toBeVisible({ timeout: 60_000 });

    // Cancelar interrompe a leitura e volta para a escolha.
    await page.setInputFiles("#ficha-imagem", { name: "ficha.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.locator("#ficha-imagem")).toBeAttached();
    await expect(page.getByText(/Confira antes de salvar/)).toHaveCount(0);

    await page.setInputFiles("#ficha-imagem", { name: "ficha.png", mimeType: "image/png", buffer: png });
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible({ timeout: 150_000 });
    await expect(page.getByText("Lida no seu aparelho: a imagem não foi enviada.")).toBeVisible();
    await expect(page.getByText(/Nitidez da foto: (boa|regular|difícil)/)).toBeVisible();
    const sheet = page.getByRole("region", { name: "Ficha Treino X" });
    await expect(sheet.getByText("4 × 10 · 30 kg")).toBeVisible();
    await expect(sheet.getByText("3 × 12 · 35 kg")).toBeVisible();
    await expect(sheet.getByText("3 × 15 · 25 kg")).toBeVisible();
    // Aberto, o exercício mostra o trecho da foto de onde saiu.
    await sheet.getByRole("button", { name: /Supino reto com barra/ }).first().click();
    await expect(sheet.getByRole("img", { name: "Trecho da ficha original: Supino reto com barra" })).toBeVisible();
    await snap(page, "importar-foto");

    // Mais uma página, sem título: continua a última ficha.
    const second = await photoOf(browser, PHOTO_SHEET.replace(/<b>.*<\/body>/, "Elevacao lateral 3x12 8kg<br>Flexora sentada 4x10 40kg</body>"));
    await page.setInputFiles("#mais-paginas", { name: "pagina-2.png", mimeType: "image/png", buffer: second });
    await expect(sheet.getByText("4 × 10 · 40 kg")).toBeVisible({ timeout: 60_000 });
    await expect(sheet.getByRole("listitem")).toHaveCount(5);
    expect(sent, "a imagem não sai do aparelho").toEqual([]);
    await page.getByRole("button", { name: "Voltar" }).click();
    await page.getByRole("button", { name: "Descartar" }).click();
  });

  test("importar PDF: lido no próprio aparelho (até 20 MB), sem enviar o arquivo; vira a mesma revisão", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const render = await browser.newPage();
    await render.setContent(`<body style="font:14px Arial"><h2>TREINO Z - Costas</h2><p>Puxada frontal 4x10 50kg desc 60s</p><p>Remada baixa na polia 3x12 45kg</p></body>`);
    const small = await render.pdf({ format: "A4" });
    await render.close();
    // Um PDF real de academia passa fácil de 1 MB por causa das imagens: completa até uns 6 MB.
    const pdf = Buffer.concat([small, Buffer.from(`\n%${"x".repeat(6_000_000)}\n`)]);

    await startImport(page);
    const sent = uploads(page);
    await page.getByRole("button", { name: /Arquivo PDF/ }).click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByText("Escolher PDF (até 20 MB)").click();
    await (await chooser).setFiles({ name: "ficha.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible({ timeout: 60_000 });
    expect(sent, "o arquivo não sai do aparelho").toEqual([]);
    const sheet = page.getByRole("region", { name: "Ficha Treino Z" });
    await expect(sheet.getByText("4 × 10 · 50 kg")).toBeVisible();
    await sheet.getByRole("button", { name: /Puxada frontal/ }).click();
    await expect(sheet.getByLabel("Exercício 1 da Treino Z")).toHaveValue("Puxada frontal");
    await expect(sheet.getByLabel("Carga de Puxada frontal")).toHaveValue("50");
    await page.getByRole("button", { name: "Voltar" }).click();
    await page.getByRole("button", { name: "Descartar" }).click();
  });

  test("PDF digitalizado (só imagem): as páginas são lidas como fotos, no próprio aparelho", async ({ page, browser }) => {
    test.setTimeout(180_000);
    const png = await photoOf(browser, PHOTO_SHEET);
    const render = await browser.newPage();
    await render.setContent(`<body style="margin:0"><img src="data:image/png;base64,${png.toString("base64")}" style="width:100%"></body>`);
    const pdf = await render.pdf({ format: "A4" });
    await render.close();

    await startImport(page);
    const sent = uploads(page);
    await page.getByRole("button", { name: /Arquivo PDF/ }).click();
    await page.setInputFiles("#ficha-pdf", { name: "digitalizado.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(page.getByText(/Confira antes de salvar/)).toBeVisible({ timeout: 150_000 });
    const sheet = page.getByRole("region", { name: "Ficha Treino X" });
    await expect(sheet.getByText("4 × 10 · 30 kg")).toBeVisible();
    await expect(sheet.getByText("3 × 15 · 25 kg")).toBeVisible();
    expect(sent, "o arquivo não sai do aparelho").toEqual([]);
    await page.getByRole("button", { name: "Voltar" }).click();
    await page.getByRole("button", { name: "Descartar" }).click();
  });
});
