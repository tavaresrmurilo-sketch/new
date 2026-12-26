import type { Page } from "@playwright/test";
import { expect, serverAction, snap, test } from "./fixtures";

/**
 * Acompanhamento do treino ao vivo: a carga digitada vale para as séries seguintes, os botões − e +
 * ajustam sem teclado, "Agora" segue quem pula um aparelho ocupado, a série por tempo tem contagem,
 * o que é marcado sem internet é salvo depois e o treino seguinte se compara com este.
 * Exercícios com nomes próprios; no fim, os treinos e a ficha são excluídos.
 */
const SHEET = `Treino V - Ao vivo
Remada da ficha V 3x10 20kg
Rosca da ficha V 2x12 8kg
Prancha da ficha V 2x20s`;

const REMADA = "Remada da ficha V";
const ROSCA = "Rosca da ficha V";
const PRANCHA = "Prancha da ficha V";

async function finish(page: Page) {
  const sheet = page.getByRole("dialog");
  await sheet.locator('label:has(input[name=perceivedEffort][value="6"])').click();
  await sheet.getByRole("button", { name: "Salvar treino" }).click();
  await page.waitForURL(/\/treino\/resumo\/[0-9a-f-]{36}$/);
}

test.describe("Treino ao vivo", () => {
  test("ajuste rápido, exercício pulado, contagem, sem internet, conclusão e comparação com a última vez", async ({ page, context }) => {
    test.setTimeout(180_000);
    await page.goto("/treino/importar");
    await page.getByRole("button", { name: /Colar texto/ }).click();
    await page.fill("#ficha-texto", SHEET);
    await page.getByRole("button", { name: "Ler ficha e revisar" }).click();
    await page.getByRole("button", { name: "Salvar ficha" }).click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
    const planUrl = page.url().replace(/\?.*$/, "");

    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\/[0-9a-f-]{36}$/);
    const remada = page.getByRole("region", { name: REMADA });
    const rosca = page.getByRole("region", { name: ROSCA });
    const prancha = page.getByRole("region", { name: PRANCHA });
    const timer = page.locator("[role=timer]");
    await expect(remada).toHaveAttribute("aria-current", "step");
    // Primeira vez do exercício: não há "última vez" para repetir.
    await expect(remada.getByText(/^Última vez/)).toHaveCount(0);
    await expect(remada.getByRole("button", { name: /^Repetir/ })).toHaveCount(0);

    // A carga digitada na 1ª série vale para as seguintes; os botões também.
    await remada.getByLabel("Carga da série 1").fill("22,5");
    await expect(remada.getByLabel("Carga da série 3")).toHaveValue("22,5");
    await remada.getByRole("button", { name: "Mais 2,5 kg na série 1" }).click();
    await expect(remada.getByLabel("Carga da série 1")).toHaveValue("25");
    await expect(remada.getByLabel("Carga da série 2")).toHaveValue("25");
    await remada.getByRole("button", { name: "Menos 2,5 kg na série 1" }).click();
    await remada.getByRole("button", { name: "Mais 1 repetição na série 1" }).click();
    await expect(remada.getByLabel("Repetições da série 1")).toHaveValue("11");
    await serverAction(page, () => remada.getByRole("button", { name: "Marcar série 1 como feita" }).click());
    await expect(remada.getByText("Feito: 1 de 3 séries · 22,5 kg × 11")).toBeVisible();
    await expect(timer).toContainText(`${REMADA}, série 2 · 22,5 kg × 10`);

    // O cronômetro fica preso à tela, logo acima do menu: aparece no começo e no fim da página, sem cobrir os botões.
    const height = page.viewportSize()!.height;
    const aboveMenu = async () => {
      const box = await timer.boundingBox();
      return box !== null && box.y > height / 2 && box.y + box.height <= height - 60;
    };
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(aboveMenu).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const covered = async () => {
      const [bar, button] = [await timer.boundingBox(), await page.getByRole("button", { name: "Descartar treino" }).boundingBox()];
      return bar && button ? button.y + button.height > bar.y : null;
    };
    await expect.poll(covered).toBe(false);
    expect(await aboveMenu()).toBe(true);

    // Aparelho ocupado: faz a rosca antes. "Agora" e "Próximo" seguem o exercício escolhido.
    await serverAction(page, () => rosca.getByRole("button", { name: "Marcar série 1 como feita" }).click());
    await expect(rosca).toHaveAttribute("aria-current", "step");
    await expect(timer).toContainText(`${ROSCA}, série 2 · 8 kg × 12`);
    await snap(page, "treino-ao-vivo-exercicio-pulado");

    // Sem internet: a marcação fica no aparelho e vai para o servidor quando a conexão volta.
    await context.setOffline(true);
    await rosca.getByRole("button", { name: "Marcar série 2 como feita" }).click();
    await expect(rosca.getByText("Concluído", { exact: true })).toBeVisible();
    await expect(page.getByText("Salvo no aparelho", { exact: true })).toBeVisible();
    await serverAction(page, () => context.setOffline(false));
    await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

    // Série por tempo: contagem na tela; ao parar, o tempo feito fica registrado.
    await expect(prancha).toHaveAttribute("aria-current", "step");
    await prancha.getByRole("button", { name: "Contar 20 s" }).click();
    // A barra do descanso sai enquanto a da contagem entra: por alguns instantes há duas.
    await expect(timer.filter({ hasText: `Prepare-se · ${PRANCHA}, série 1` })).toBeVisible();
    await serverAction(page, () => timer.getByRole("button", { name: "Parar" }).click());
    await expect(prancha.getByRole("button", { name: "Desmarcar série 1" })).toBeVisible();
    expect(Number(await prancha.getByLabel("Segundos da série 1").inputValue())).toBeLessThan(20);
    await serverAction(page, () => prancha.getByRole("button", { name: "Marcar série 2 como feita" }).click());

    // Volta ao que ficou para trás e conclui pela mensagem do fim da lista.
    await expect(remada).toHaveAttribute("aria-current", "step");
    await serverAction(page, () => remada.getByRole("button", { name: `Marcar ${REMADA} como concluído` }).click());
    await expect(page.getByText("Todas as séries feitas!")).toBeVisible();
    await page.getByRole("button", { name: "Concluir treino", exact: true }).click();
    await finish(page);
    await expect(page.getByText("22,5 kg × 11, 10, 10")).toBeVisible();

    // Segundo treino: a última vez aparece série a série e a carga dela é repetida com um toque.
    await page.goto(planUrl);
    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\/[0-9a-f-]{36}$/);
    await expect(remada.getByText(/^Última vez, \d{2}\/\d{2}: 22,5 kg × 11, 10, 10$/)).toBeVisible();
    await expect(remada.getByLabel("Carga da série 1")).toHaveValue("20");
    await remada.getByRole("button", { name: "Repetir 22,5 kg da última vez" }).click();
    await expect(remada.getByLabel("Carga da série 3")).toHaveValue("22,5");
    await remada.getByRole("button", { name: `Como fazer: ${REMADA}` }).click();
    await expect(page.getByRole("dialog").getByText("Suas últimas vezes")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();
    await serverAction(page, () => remada.getByRole("button", { name: `Marcar ${REMADA} como concluído` }).click());
    await remada.getByLabel("Carga da série 3").fill("25");
    await expect(remada.getByText("Recorde: 25 kg (antes: 22,5 kg)")).toBeVisible();
    await snap(page, "treino-ao-vivo-recorde");

    // Conclui com séries por fazer: elas não entram, e o resumo compara com a última vez.
    await page.getByRole("button", { name: "Concluir", exact: true }).click();
    await expect(page.getByRole("dialog").getByText("Faltam 4 séries: sem marcar, elas não entram no histórico.")).toBeVisible();
    await finish(page);
    await expect(page.getByText("22,5 kg × 10, 10; 25 kg × 10")).toBeVisible();
    await expect(page.getByText("+2,5 kg", { exact: true })).toBeVisible();
    await snap(page, "treino-resumo-comparado");

    // Limpa: exclui os dois treinos e a ficha.
    await page.goto("/treino/historico");
    for (let i = 0; i < 2; i++) {
      await page.getByRole("button", { name: /^Excluir treino Treino V/ }).first().click();
      await serverAction(page, () => page.getByRole("button", { name: "Excluir?" }).click());
    }
    await page.goto(planUrl);
    await page.getByRole("button", { name: "Excluir ficha" }).click();
    await page.getByRole("button", { name: "Excluir a ficha?" }).click();
    await page.waitForURL(/\/treino\/fichas$/);
  });
});
