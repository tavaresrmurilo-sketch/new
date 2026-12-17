import { expect, snap, test } from "./fixtures";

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
});
