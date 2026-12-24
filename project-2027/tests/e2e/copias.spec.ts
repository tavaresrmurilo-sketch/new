import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import { openPanelAsOwner } from "./admin-panel";
import { E2E } from "./env";
import { expect, snap, test } from "./fixtures";
import { virtualAuthenticator } from "./virtual-authenticator";

/**
 * Cópias de segurança no painel: as quatro etapas, com os tropeços de quem usa o celular (token e senha
 * trocados, tela recarregada, identidade vencida, arquivo errado). A restauração do banco está em
 * tests/integration/copias.test.ts. Nunca contra a produção.
 */
test.describe("Cópias de segurança", () => {
  test.skip(E2E.remote, "Executado só no servidor local de testes.");

  const save = async (page: Page, label: string, target: string) => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: label }).click()]);
    await download.saveAs(target);
    return download.suggestedFilename();
  };
  const step = (page: Page, id: string) => page.locator(`[data-step="${id}"]`);
  const header = (page: Page, id: string) => step(page, id).getByRole("heading").getByRole("button");
  const alert = (page: Page, id: string) => step(page, id).getByRole("alert");
  /** Como se 11 minutos tivessem passado desde a última confirmação. */
  const age = async () => {
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    const aged = await db.query("update sessions s set mfa_verified_at = now() - interval '11 minutes' from users u where u.id = s.user_id and u.email = $1 and s.mfa_verified_at is not null", [E2E.person.email]);
    await db.end();
    expect(aged.rowCount).toBeGreaterThan(0);
  };

  test("as quatro etapas, com erros que ficam na tela e conclusão clara", async ({ page, browser }, info) => {
    test.setTimeout(240_000);
    // Pelo conteúdo: o caminho da pasta de saída tem acentos, que o navegador de testes não lê.
    const choose = (field: string, buffer: Buffer, name: string) => page.setInputFiles(field, { name, mimeType: "application/octet-stream", buffer });
    if (!(await openPanelAsOwner(page))) {
      // Este aparelho confirma a identidade com o autenticador virtual.
      await virtualAuthenticator(page);
      await page.goto("/admin/dispositivos");
      await page.fill("#passkey-label", "Aparelho das cópias");
      await page.getByRole("button", { name: "Cadastrar este aparelho" }).click();
      await expect(page.getByRole("list", { name: "Aparelhos autorizados" }).getByText("Aparelho das cópias")).toBeVisible();
    }

    await page.goto("/admin/copias");
    await expect(page.getByText("Faltam 4 de 4 etapas", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Identidade confirmada até \d{2}:\d{2}\.$/)).toBeVisible();
    await expect(header(page, "criar-chaves")).toHaveAttribute("aria-expanded", "true");
    await snap(page, "copias-inicio");

    // 1. Senha gerada no aparelho, guardada fora do app e colada de volta.
    await page.getByRole("button", { name: "Criar o arquivo", exact: true }).click();
    await expect(alert(page, "criar-chaves")).toContainText("Cole a senha que você guardou para o arquivo.");
    await page.getByRole("button", { name: "Gerar uma senha forte" }).click();
    const passphrase = (await page.locator("[data-passphrase]").innerText()).trim();
    expect(passphrase).toMatch(/^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/);
    await page.fill("#key-pass", passphrase);
    await expect(page.getByText("É a senha gerada acima.")).toBeVisible();
    // A mesma coisa nos dois campos (a área de transferência não trocou): avisa antes de enviar.
    await page.fill("#key-token", passphrase);
    await page.getByRole("button", { name: "Criar o arquivo", exact: true }).click();
    await expect(alert(page, "criar-chaves")).toContainText("um deles foi colado no campo errado");
    await page.fill("#key-token", "token-errado-0000000000000000");
    await page.getByRole("button", { name: "Criar o arquivo", exact: true }).click();
    await expect(alert(page, "criar-chaves")).toContainText("Token do servidor incorreto.");
    // O erro continua na tela, a senha também, e a etapa conta o que houve mesmo depois de recarregar.
    await page.waitForTimeout(6_000);
    await expect(alert(page, "criar-chaves")).toContainText("Token do servidor incorreto.");
    expect(await page.locator("#key-pass").inputValue()).toBe(passphrase);
    await snap(page, "copias-erro-que-fica");
    await page.reload();
    await expect(header(page, "criar-chaves")).toContainText(/Última tentativa em .*: o token do servidor estava incorreto\./);

    // O celular recarregou a tela ao voltar do app de senhas: basta colar a senha guardada.
    await page.fill("#key-pass", ` ${passphrase} `);
    await page.fill("#key-token", E2E.adminToken);
    await page.getByRole("button", { name: "Criar o arquivo", exact: true }).click();
    await expect(page.getByText("Arquivo criado e testado")).toBeVisible();
    await expect(page.locator("[data-passphrase]")).toHaveText(passphrase);
    await expect(page.getByText("Faltam 3 de 4 etapas", { exact: true })).toBeVisible();
    await expect(step(page, "criar-chaves")).toHaveAttribute("data-done", "sim");
    await expect(header(page, "criar-chaves")).not.toContainText("Última tentativa");
    await snap(page, "copias-arquivo-criado");
    const keysFile = info.outputPath("chaves.html");
    expect(await save(page, "Baixar as chaves", keysFile)).toMatch(/^project-2027-chaves-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.html$/);
    expect(readFileSync(keysFile, "utf8")).not.toContain("e2e-only-secret");

    // O arquivo abre sozinho, sem internet, e só com a senha certa.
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
    // Abrir o arquivo não substitui a conferência, e ele diz isso.
    await expect(copy.getByText(/não avisa o painel/)).toBeVisible();
    await expect(copy.getByRole("textbox", { name: "APP_SECRET" })).toHaveValue("e2e-only-secret-e2e-only-secret-0123456789");
    await expect(copy.getByRole("textbox", { name: "DATA_ENCRYPTION_KEY", exact: true })).toHaveValue("ZTJlLWNoYXZlLWRlLWRhZG9zLXNvLXRlc3RlLTAwMDE=");
    await snap(copy, "copias-arquivo-aberto");
    expect(requests).toEqual([address]);
    expect(problems).toEqual([]);
    await offline.close();

    // 2. Conferir: arquivo errado, identidade vencida no meio, senha errada e, enfim, a certa.
    await page.getByRole("button", { name: "Já guardei: conferir agora" }).click();
    await expect(header(page, "conferir-chaves")).toHaveAttribute("aria-expanded", "true");
    await choose("#key-file", Buffer.from("<html>outra página</html>"), "outra.html");
    await expect(alert(page, "conferir-chaves")).toContainText("não é uma cópia do PROJECT 2027");
    await choose("#key-file", readFileSync(keysFile), "chaves.html");
    await expect(step(page, "conferir-chaves").getByText(/^Arquivo das chaves criado em \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}\.$/)).toBeVisible();
    await page.fill("#key-check-pass", "senha errada mas comprida");
    await age();
    const confirm = page.getByRole("dialog", { name: "Confirme que é você" });
    const check = page.getByRole("button", { name: "Conferir", exact: true });
    await check.click();
    await expect(confirm).toBeVisible();
    await snap(page, "copias-confirmar-identidade");
    // Desistir não perde nada do que já foi preenchido.
    await confirm.getByRole("button", { name: "Fechar" }).click();
    await expect(alert(page, "conferir-chaves")).toContainText("A identidade não foi confirmada");
    expect(await page.locator("#key-check-pass").inputValue()).toBe("senha errada mas comprida");
    await check.click();
    await confirm.getByRole("button", { name: "Verificar identidade" }).click();
    // Confirmada, a conferência segue sozinha, sem sair da tela.
    await expect(alert(page, "conferir-chaves")).toContainText(/A senha não abriu o arquivo criado em/);
    await expect(confirm).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/copias$/);
    await expect(header(page, "conferir-chaves")).toContainText(/Última tentativa em .*: a senha não abriu o arquivo\./);
    await snap(page, "copias-senha-errada");
    await page.fill("#key-check-pass", passphrase);
    await check.click();
    await expect(page.getByText("Cópia completa e atual", { exact: true })).toBeVisible();
    await expect(page.getByRole("list", { name: "Resultado da conferência" }).getByRole("listitem")).toHaveText(["DATA_ENCRYPTION_KEY: igual à do servidor", "APP_SECRET: igual à do servidor"]);
    await expect(page.getByText("Faltam 2 de 4 etapas", { exact: true })).toBeVisible();
    await expect(header(page, "conferir-chaves")).toContainText(/Conferido em .*: abre com a senha e tem todas as chaves em uso\./);
    // O arquivo recém-criado continuou disponível na etapa 1, mesmo com a identidade vencida no caminho.
    await header(page, "criar-chaves").click();
    await expect(page.getByRole("button", { name: "Baixar as chaves" })).toBeVisible();
    await header(page, "conferir-chaves").click();
    expect(await page.content()).not.toContain("e2e-only-secret-e2e-only-secret");

    // 3 e 4. Cópia do banco: chega inteira, é guardada e conferida; um arquivo cortado é reconhecido.
    await page.getByRole("button", { name: "Próxima etapa: cópia do banco" }).click();
    await age();
    await page.getByRole("button", { name: "Criar cópia do banco" }).click();
    await confirm.getByRole("button", { name: "Verificar identidade" }).click();
    await expect(page.getByText("Cópia criada, e chegou inteira")).toBeVisible();
    const dbFile = info.outputPath("banco.p27");
    expect(await save(page, "Baixar o banco", dbFile)).toMatch(/^project-2027-banco-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.p27$/);
    const bytes = readFileSync(dbFile);
    expect(bytes.subarray(0, 10).toString()).toBe("P27BANCO1\n");
    expect(bytes.includes(E2E.person.email)).toBe(false);
    await expect(page.getByText("Falta 1 de 4 etapas", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Já guardei: conferir agora" }).last().click();
    await choose("#db-file", readFileSync(keysFile), "chaves.html");
    await expect(alert(page, "conferir-banco")).toContainText("Este é o arquivo das chaves.");
    await choose("#db-file", bytes.subarray(0, bytes.length - 10), "cortado.p27");
    await expect(alert(page, "conferir-banco")).toContainText("não é igual a nenhuma cópia criada neste painel");
    await expect(header(page, "conferir-banco")).toContainText("Última tentativa em");
    await choose("#db-file", bytes, "banco.p27");
    await expect(page.getByText("O arquivo guardado está inteiro", { exact: true })).toBeVisible();
    await expect(step(page, "conferir-banco").getByText("Acabou: as quatro etapas estão concluídas.")).toBeVisible();
    await expect(page.getByText("As duas cópias estão guardadas e conferidas", { exact: true })).toBeVisible();
    await snap(page, "copias-pronto");

    // A conclusão continua depois de recarregar, e criar outra cópia não desfaz o que já está pronto.
    await page.reload();
    await expect(page.getByText("As duas cópias estão guardadas e conferidas", { exact: true })).toBeVisible();
    await expect(page.getByText(/não há nada a repetir/)).toBeVisible();
    await expect(page.locator('[data-step][data-done="sim"]')).toHaveCount(4);

    // No iPhone, guardar é pelo menu do sistema: fechar a janela não é confundido com "guardou".
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1" });
      let tries = 0;
      Object.assign(navigator, { canShare: () => true, share: () => (tries++ === 0 ? Promise.reject(new DOMException("fechou", "AbortError")) : Promise.resolve()) });
    });
    await page.reload();
    await header(page, "criar-banco").click();
    await page.getByRole("button", { name: "Criar cópia do banco" }).click();
    await page.getByRole("button", { name: "Salvar em Arquivos" }).click();
    await expect(alert(page, "criar-banco")).toContainText("A janela foi fechada antes de guardar.");
    await page.getByRole("button", { name: "Salvar em Arquivos" }).click();
    await expect(page.getByText(/^Pronto\. Confira se o arquivo aparece/)).toBeVisible();
    await expect(page.getByText("As duas cópias estão guardadas e conferidas", { exact: true })).toBeVisible();

    // Tudo fica no registro de segurança do painel, sem o que foi digitado.
    await page.goto("/admin/auditoria");
    for (const action of ["criou copia das chaves", "recusou copia das chaves", "conferiu copia das chaves", "recusou conferencia das chaves", "criou copia do banco", "conferiu copia do banco", "recusou conferencia do banco"]) {
      await expect(page.getByRole("cell", { name: action, exact: true }).first()).toBeAttached();
    }
    const audit = await page.content();
    for (const secret of ["e2e-only-secret-e2e-only-secret", passphrase, E2E.adminToken]) expect(audit).not.toContain(secret);
  });
});
