import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Page } from "@playwright/test";
import { openPanelAsOwner } from "./admin-panel";
import { E2E } from "./env";
import { expect, snap, test } from "./fixtures";

/**
 * Cópias de segurança no painel: criar, baixar, abrir sem internet e conferir. A restauração do banco
 * está em tests/integration/copias.test.ts. Nunca contra a produção.
 */
test.describe("Cópias de segurança", () => {
  test.skip(E2E.remote, "Executado só no servidor local de testes.");

  const save = async (page: Page, label: string, target: string) => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: label }).click()]);
    await download.saveAs(target);
    return download.suggestedFilename();
  };
  const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").getByText(text);

  test("chaves e banco: criar, abrir sem internet e conferir", async ({ page, browser }, info) => {
    test.setTimeout(180_000);
    // Pelo conteúdo: o caminho da pasta de saída tem acentos, que o navegador de testes não lê.
    const choose = (field: string, buffer: Buffer, name: string) => page.setInputFiles(field, { name, mimeType: "application/octet-stream", buffer });
    await openPanelAsOwner(page);
    await page.goto("/admin/copias");
    await expect(page.getByText("Nenhuma cópia", { exact: true })).toHaveCount(2);
    await snap(page, "copias-inicio");

    // 1. Cópia das chaves, com senha gerada no aparelho.
    await page.getByText("Criar cópia das chaves").click();
    await page.getByRole("button", { name: "Gerar senha" }).click();
    const passphrase = await page.locator("#key-pass").inputValue();
    expect(passphrase).toMatch(/^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/);
    expect(await page.locator("#key-pass-2").inputValue()).toBe(passphrase);
    await page.fill("#key-token", "token-errado-0000000000000000");
    await page.getByRole("button", { name: "Criar cópia cifrada" }).click();
    await expect(toast(page, "Token incorreto.")).toBeVisible();
    // O erro não apaga a senha que a pessoa acabou de guardar.
    expect(await page.locator("#key-pass").inputValue()).toBe(passphrase);
    await page.fill("#key-token", E2E.adminToken);
    await snap(page, "copias-chaves");
    await page.getByRole("button", { name: "Criar cópia cifrada" }).click();
    const keysFile = info.outputPath("chaves.html");
    expect(await save(page, "Baixar as chaves", keysFile)).toMatch(/^project-2027-chaves-\d{4}-\d{2}-\d{2}\.html$/);
    await expect(page.getByText("Falta conferir", { exact: true })).toBeVisible();
    expect(readFileSync(keysFile, "utf8")).not.toContain("e2e-only-secret");

    // 2. O arquivo abre sozinho, sem internet, e só com a senha certa.
    const offline = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 428, height: 926 } });
    await offline.setOffline(true);
    const copy = await offline.newPage();
    const requests: string[] = [];
    copy.on("request", (r) => requests.push(r.url()));
    const problems: string[] = [];
    copy.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    copy.on("pageerror", (e) => problems.push(e.message));
    const address = pathToFileURL(keysFile).href;
    await copy.goto(address);
    await copy.fill("#senha", `${passphrase}X`);
    await copy.getByRole("button", { name: "Abrir cópia" }).click();
    await expect(copy.getByText("Senha incorreta ou arquivo alterado.")).toBeVisible();
    await copy.fill("#senha", passphrase.toLowerCase());
    await copy.getByRole("button", { name: "Abrir cópia" }).click();
    await expect(copy.getByText("Senha incorreta ou arquivo alterado.")).toBeVisible();
    await copy.fill("#senha", ` ${passphrase} `);
    await copy.getByRole("button", { name: "Abrir cópia" }).click();
    await expect(copy.getByText(/^Cópia aberta: 2 valores/)).toBeVisible();
    await expect(copy.getByRole("textbox", { name: "APP_SECRET" })).toHaveValue("e2e-only-secret-e2e-only-secret-0123456789");
    await expect(copy.getByRole("textbox", { name: "DATA_ENCRYPTION_KEY", exact: true })).toHaveValue("ZTJlLWNoYXZlLWRlLWRhZG9zLXNvLXRlc3RlLTAwMDE=");
    await snap(copy, "copias-arquivo-aberto");
    expect(requests).toEqual([address]);
    expect(problems).toEqual([]);
    await offline.close();

    // 3. O painel confere o arquivo guardado, sem mostrar os valores.
    await page.getByText("Conferir a cópia guardada").click();
    await choose("#key-file", readFileSync(keysFile), "chaves.html");
    await page.fill("#key-check-pass", "senha errada mas comprida");
    await page.getByRole("button", { name: "Conferir", exact: true }).click();
    await expect(toast(page, "Senha incorreta ou arquivo alterado.")).toBeVisible();
    await choose("#key-file", readFileSync(keysFile), "chaves.html");
    await page.fill("#key-check-pass", passphrase);
    await page.getByRole("button", { name: "Conferir", exact: true }).click();
    await expect(page.getByText("Cópia completa e atual.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Resultado da conferência" }).getByRole("listitem")).toHaveText(["DATA_ENCRYPTION_KEY: igual à do servidor", "APP_SECRET: igual à do servidor"]);
    await expect(page.getByText("Conferida", { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain("e2e-only-secret-e2e-only-secret");

    // 4. Cópia do banco: baixar e conferir; um arquivo cortado é reconhecido.
    await page.getByRole("button", { name: "Criar cópia do banco" }).click();
    const dbFile = info.outputPath("banco.p27");
    expect(await save(page, "Baixar o banco", dbFile)).toMatch(/^project-2027-banco-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.p27$/);
    const bytes = readFileSync(dbFile);
    expect(bytes.subarray(0, 10).toString()).toBe("P27BANCO1\n");
    expect(bytes.includes(E2E.person.email)).toBe(false);
    await expect(page.getByText("Em dia", { exact: true })).toBeVisible();
    await choose("#db-file", bytes.subarray(0, bytes.length - 10), "cortado.p27");
    await expect(page.getByText(/Este arquivo não corresponde a nenhuma cópia/)).toBeVisible();
    await choose("#db-file", bytes, "banco.p27");
    await expect(page.getByText(/^Arquivo íntegro: cópia de .* registros\.$/)).toBeVisible();
    await snap(page, "copias-pronto");

    // 5. Tudo fica no registro de segurança do painel.
    await page.goto("/admin/auditoria");
    for (const action of ["criou copia das chaves", "recusou copia das chaves", "conferiu copia das chaves", "criou copia do banco", "conferiu copia do banco"]) {
      await expect(page.getByRole("cell", { name: action, exact: true }).first()).toBeAttached();
    }
    expect(await page.content()).not.toContain("e2e-only-secret-e2e-only-secret");
  });
});
