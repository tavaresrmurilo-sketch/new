import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { E2E } from "./env";
import { expect, serverAction, snap, test } from "./fixtures";

const toast = (page: import("@playwright/test").Page, text: RegExp | string) => page.locator("[data-sonner-toast]").getByText(text);

test.describe("Pontos e ranking", () => {
  test("do botão da tela Hoje aos pontos do dia; entrar e sair do ranking é escolha da pessoa", async ({ page }) => {
    await page.goto("/hoje");
    await page.getByTestId("botao-pontos").click();
    await page.waitForURL("**/evolucao/ranking");
    await expect(page.getByRole("heading", { level: 1, name: "Pontos e ranking" })).toBeVisible();
    const parts = page.getByRole("list", { name: "Pontos de hoje por parte" });
    await expect(parts.getByRole("listitem")).toHaveCount(6);
    // As partes somam o total do dia, que tem teto.
    const values = await parts.getByRole("listitem").locator("span.num").evaluateAll((els) => els.map((el) => el.textContent!.match(/^(\d+) de (\d+)$/)!.slice(1).map(Number)));
    expect(values.reduce((sum, [got]) => sum + got!, 0)).toBe(Number(await page.getByTestId("pontos-hoje").innerText()));
    expect(values.reduce((sum, [, max]) => sum + max!, 0)).toBe(100);
    await expect(page.getByText("Corpo e carga ficam de fora.")).toBeVisible();

    // Ninguém participa sem escolher; antes de entrar, a tela diz o que as outras pessoas veem.
    await expect(page.getByRole("list", { name: "Classificação" })).toHaveCount(0);
    await expect(page.getByText("Um apelido sorteado pelo app")).toBeVisible();
    await serverAction(page, () => page.getByRole("button", { name: "Participar do ranking" }).click());
    await expect(toast(page, /^Pronto! No ranking você é /)).toBeVisible();
    const nickname = page.getByTestId("apelido");
    const first = await nickname.innerText();
    expect(first).not.toContain(E2E.person.name.split(" ")[0]!);
    await serverAction(page, () => page.getByRole("button", { name: "Trocar apelido" }).click());
    await expect(nickname).not.toHaveText(first);

    await page.getByRole("button", { name: "Sair do ranking" }).click();
    await serverAction(page, () => page.getByRole("button", { name: "Sair mesmo?" }).click());
    await expect(toast(page, /^Você saiu do ranking/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Participar do ranking" })).toBeVisible();
  });

  test("a lista mostra só apelido, posição e pontos; com menos de três pessoas, fica fechada", async ({ page }) => {
    test.skip(E2E.remote, "cria participantes direto no banco de testes local");
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    const people = [
      { nickname: "Vento Sereno 901", points: 90 },
      { nickname: "Trilha Firme 902", points: 70 },
      { nickname: "Farol Calmo 903", points: 50 },
    ].map((p, i) => ({ ...p, id: randomUUID(), email: `pessoa.reservada.${i}@example.com`, name: `Sobrenome Reservado ${i}` }));
    try {
      await page.goto("/evolucao/ranking");
      await serverAction(page, () => page.getByRole("button", { name: "Participar do ranking" }).click());
      await expect(page.getByTestId("apelido")).toBeVisible();
      await expect(page.getByTestId("ranking-fechado")).toContainText("Com menos de três, daria para descobrir quem é quem.");

      const [{ is_test: isTest }] = (await db.query<{ is_test: boolean }>("select is_test from users where email = $1", [E2E.person.email])).rows as [{ is_test: boolean }];
      for (const p of people) {
        await db.query("insert into users (id, email, password_hash, name, birth_date, is_test) values ($1, $2, 'x', $3, '1990-01-01', $4)", [p.id, p.email, p.name, isTest]);
        await db.query("insert into ranking_members (user_id, nickname) values ($1, $2)", [p.id, p.nickname]);
        // Pontos de hoje e dos dois dias anteriores: aparecem na semana, qualquer que seja o dia do teste.
        await db.query("insert into point_days (user_id, date, points) select $1, (now() at time zone 'America/Sao_Paulo')::date - n, $2 from generate_series(0, 2) n", [p.id, p.points]);
      }

      await page.goto("/evolucao/ranking");
      const list = page.getByRole("list", { name: "Classificação" });
      await expect(list.getByRole("listitem").first()).toContainText("Vento Sereno 901");
      const rows = await list.getByRole("listitem").allInnerTexts();
      const total = (nickname: string) => Number(rows.find((r) => r.includes(nickname))!.match(/(\d+)\s*pontos?\s*$/)![1]);
      expect(total("Vento Sereno 901")).toBeGreaterThan(total("Trilha Firme 902"));
      expect(total("Trilha Firme 902")).toBeGreaterThan(total("Farol Calmo 903"));
      await snap(page, "ranking");
      // Nem na tela nem no que o servidor mandou: nada que identifique alguém.
      const source = await (await page.request.get("/evolucao/ranking")).text();
      for (const p of people) for (const secret of [p.id, p.email, p.name]) expect(source).not.toContain(secret);

      for (const period of ["anterior", "mes"]) {
        await page.goto(`/evolucao/ranking?periodo=${period}`);
        await expect(page.getByTestId("apelido")).toBeVisible();
      }
      await page.getByRole("button", { name: "Sair do ranking" }).click();
      await serverAction(page, () => page.getByRole("button", { name: "Sair mesmo?" }).click());
      await expect(page.getByRole("button", { name: "Participar do ranking" })).toBeVisible();
      await expect(page.getByText("Vento Sereno 901")).toHaveCount(0);
    } finally {
      await db.query("delete from users where email like 'pessoa.reservada.%@example.com'");
      await db.end();
    }
  });
});
