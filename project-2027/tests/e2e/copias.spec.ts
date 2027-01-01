import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import { openPanelAsOwner } from "./admin-panel";
import { E2E } from "./env";
import { expect, snap, test } from "./fixtures";
import { virtualAuthenticator } from "./virtual-authenticator";

/**
 * Cópias de segurança no painel: criar e guardar os dois arquivos, e conferir os dois juntos, com os tropeços de
 * quem usa o celular (token e senha trocados, tela recarregada, identidade vencida, arquivo errado). A restauração
 * do banco está em tests/integration/copias.test.ts. Nunca contra a produção.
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
  /** A linha de um dos arquivos no título da etapa. */
  const line = (page: Page, id: string, file: string) => step(page, id).locator(`[data-file="${file}"]`);
  /** Como se 11 minutos tivessem passado desde a última confirmação. */
  const age = async () => {
    const db = new Client({ connectionString: E2E.databaseUrl });
    await db.connect();
    const aged = await db.query("update sessions s set mfa_verified_at = now() - interval '11 minutes' from users u where u.id = s.user_id and u.email = $1 and s.mfa_verified_at is not null", [E2E.person.email]);
    await db.end();
    expect(aged.rowCount).toBeGreaterThan(0);
  };

  test("duas etapas, com erros que ficam na tela e conclusão clara", async ({ page, browser }, info) => {
    test.setTimeout(240_000);
    // Pelo conteúdo: o caminho da pasta de saída tem acentos, que o navegador de testes não lê.
    const choose = (...files: Array<[name: string, buffer: Buffer]>) => page.setInputFiles("#copy-files", files.map(([name, buffer]) => ({ name, mimeType: "application/octet-stream", buffer })));
    if (!(await openPanelAsOwner(page))) {
      // Este aparelho confirma a identidade com o autenticador virtual.
      await virtualAuthenticator(page);
      await page.goto("/admin/dispositivos");
      await page.fill("#passkey-label", "Aparelho das cópias");
      await page.getByRole("button", { name: "Cadastrar este aparelho" }).click();
      await expect(page.getByRole("list", { name: "Aparelhos autorizados" }).getByText("Aparelho das cópias").first()).toBeVisible();
    }

    await page.goto("/admin/copias");
    await expect(page.getByText("Faltam 2 de 2 etapas", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Identidade confirmada até \d{2}:\d{2}\.$/)).toBeVisible();
    await expect(header(page, "guardar")).toHaveAttribute("aria-expanded", "true");
    const keys = page.getByRole("checkbox", { name: /^Arquivo das chaves/ });
    const database = page.getByRole("checkbox", { name: /^Cópia do banco/ });
    await expect(keys).toBeChecked();
    await expect(database).toBeChecked();
    await expect(page.getByRole("button", { name: "Criar os dois arquivos" })).toBeVisible();
    await snap(page, "copias-inicio");

    // 1. A senha nasce aqui e já vai para a área de transferência. Cada esquecimento é explicado e fica na tela.
    await database.uncheck();
    const create = page.getByRole("button", { name: "Criar o arquivo das chaves", exact: true });
    await create.click();
    await expect(alert(page, "guardar")).toContainText("Gere a senha do arquivo ou cole a que você guardou.");
    await page.getByRole("button", { name: "Gerar e copiar a senha" }).click();
    await expect(step(page, "guardar").getByRole("status").filter({ hasText: /Senha copiada|não deixou copiar/ })).toBeVisible();
    const passphrase = await page.locator("#key-pass").inputValue();
    expect(passphrase).toMatch(/^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/);
    // A mesma coisa nos dois campos (a área de transferência não trocou): avisa antes de enviar.
    await page.fill("#key-token", passphrase);
    await create.click();
    await expect(alert(page, "guardar")).toContainText("um deles foi colado no campo errado");
    await page.fill("#key-token", "token-errado-0000000000000000");
    await create.click();
    await expect(alert(page, "guardar")).toContainText("Guarde a senha no seu app de senhas e marque a confirmação");
    const kept = page.getByRole("checkbox", { name: /^Já guardei esta senha/ });
    await kept.check();
    await create.click();
    await expect(alert(page, "guardar")).toContainText("Token do servidor incorreto.");
    // O erro continua na tela, a senha também, e a etapa conta o que houve mesmo depois de recarregar.
    await page.waitForTimeout(6_000);
    await expect(alert(page, "guardar")).toContainText("Token do servidor incorreto.");
    expect(await page.locator("#key-pass").inputValue()).toBe(passphrase);
    await snap(page, "copias-erro-que-fica");
    await page.reload();
    await expect(line(page, "guardar", "chaves")).toContainText(/Última tentativa em .*: o token do servidor estava incorreto\./);

    // O celular recarregou a tela ao voltar do app de senhas: basta colar a senha guardada.
    await database.uncheck();
    await page.fill("#key-pass", ` ${passphrase} `);
    await kept.check();
    await page.fill("#key-token", E2E.adminToken);
    await create.click();
    await expect(page.getByText("O arquivo está pronto. Agora guarde-o.")).toBeVisible();
    await expect(page.locator("[data-passphrase]")).toHaveText(passphrase);
    await expect(line(page, "guardar", "chaves")).toHaveAttribute("data-done", "sim");
    await expect(line(page, "guardar", "chaves")).not.toContainText("Última tentativa");
    await expect(line(page, "guardar", "banco")).toHaveAttribute("data-done", "nao");
    const keysFile = info.outputPath("chaves.html");
    expect(await save(page, "Baixar as chaves", keysFile)).toMatch(/^nexvita-chaves-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.html$/);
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

    // Quem já tinha o arquivo das chaves não precisa refazer nada: só falta a cópia do banco, que não pede senha nem token.
    await page.reload();
    await expect(keys).not.toBeChecked();
    await expect(database).toBeChecked();
    await expect(step(page, "guardar").getByText(/O que foi criado em .* continua valendo\./)).toBeVisible();
    await expect(page.locator("#key-pass")).toHaveCount(0);
    await age();
    const confirm = page.getByRole("dialog", { name: "Confirme que é você" });
    await page.getByRole("button", { name: "Criar a cópia do banco", exact: true }).click();
    await confirm.getByRole("button", { name: "Verificar identidade" }).click();
    await expect(page.getByText(/^Chegou inteira, com \d+ KB\.$/)).toBeVisible();
    await expect(page.getByText("Falta 1 de 2 etapas", { exact: true })).toBeVisible();
    await expect(step(page, "guardar")).toHaveAttribute("data-done", "sim");
    const dbFile = info.outputPath("banco.p27");
    expect(await save(page, "Baixar o banco", dbFile)).toMatch(/^nexvita-banco-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.p27$/);
    await snap(page, "copias-arquivo-pronto");
    const bytes = readFileSync(dbFile);
    expect(bytes.subarray(0, 10).toString()).toBe("P27BANCO1\n");
    expect(bytes.includes(E2E.person.email)).toBe(false);

    // 2. Conferir os dois juntos: arquivo estranho, senha errada, banco cortado, identidade vencida no meio e, enfim, tudo certo.
    await page.getByRole("button", { name: "Já guardei: conferir agora" }).click();
    await expect(header(page, "conferir")).toHaveAttribute("aria-expanded", "true");
    const check = page.getByRole("button", { name: "Conferir", exact: true });
    await check.click();
    await expect(alert(page, "conferir")).toContainText("Escolha os arquivos que você guardou.");
    await choose(["outra.html", Buffer.from("<html>outra página</html>")]);
    await expect(alert(page, "conferir")).toContainText("“outra.html” não é uma cópia do NEXVITA.");
    await choose(["cortado.p27", bytes.subarray(0, bytes.length - 10)], ["chaves.html", readFileSync(keysFile)]);
    const chosen = page.getByRole("list", { name: "Arquivos escolhidos" }).getByRole("listitem");
    await expect(chosen).toHaveText([/^Arquivo das chaves: escolhido, de \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}\.$/, /^Cópia do banco: escolhido, de \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}\.$/]);
    await expect(alert(page, "conferir")).toHaveCount(0);
    await check.click();
    await expect(alert(page, "conferir")).toContainText("Cole a senha que você guardou para o arquivo das chaves.");
    await page.fill("#key-check-pass", "senha errada mas comprida");
    await age();
    await check.click();
    await expect(confirm).toBeVisible();
    await snap(page, "copias-confirmar-identidade");
    // Desistir não perde nada do que já foi preenchido.
    await confirm.getByRole("button", { name: "Fechar" }).click();
    await expect(alert(page, "conferir").first()).toContainText("A identidade não foi confirmada");
    expect(await page.locator("#key-check-pass").inputValue()).toBe("senha errada mas comprida");
    await check.click();
    await confirm.getByRole("button", { name: "Verificar identidade" }).click();
    // Confirmada, a conferência segue sozinha, sem sair da tela, e diz o que houve com cada arquivo.
    await expect(alert(page, "conferir").nth(0)).toContainText(/A senha não abriu o arquivo criado em/);
    await expect(alert(page, "conferir").nth(1)).toContainText("não é igual a nenhuma cópia criada neste painel");
    await expect(confirm).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/copias$/);
    await expect(line(page, "conferir", "chaves")).toContainText(/Última tentativa em .*: a senha não abriu o arquivo\./);
    await expect(line(page, "conferir", "banco")).toContainText("Última tentativa em");
    await snap(page, "copias-senha-errada");
    // Só o arquivo errado é trocado: o outro continua escolhido.
    await choose(["banco.p27", bytes]);
    await expect(chosen.nth(0)).toContainText("escolhido, de");
    await page.fill("#key-check-pass", passphrase);
    await check.click();
    await expect(page.getByText("Arquivo das chaves: completo e atual", { exact: true })).toBeVisible();
    await expect(page.getByText("Cópia do banco: inteira", { exact: true })).toBeVisible();
    await expect(page.getByRole("list", { name: "Resultado da conferência" }).getByRole("listitem")).toHaveText(["DATA_ENCRYPTION_KEY: igual à do servidor", "APP_SECRET: igual à do servidor"]);
    await expect(step(page, "conferir").getByText("Acabou: as duas cópias estão guardadas e conferidas.")).toBeVisible();
    await expect(page.getByText("As duas cópias estão guardadas e conferidas", { exact: true })).toBeVisible();
    await expect(line(page, "conferir", "chaves")).toContainText(/conferido em .*\. Abre com a senha e tem todas as chaves em uso\./);
    expect(await page.content()).not.toContain("e2e-only-secret-e2e-only-secret");
    await snap(page, "copias-pronto");

    // A conclusão continua depois de recarregar, e criar os dois de novo não desfaz o que já está pronto.
    await page.reload();
    await expect(page.getByText("As duas cópias estão guardadas e conferidas", { exact: true })).toBeVisible();
    await expect(page.getByText(/não há nada a repetir/)).toBeVisible();
    await expect(page.locator('[data-step][data-done="sim"]')).toHaveCount(2);
    await header(page, "guardar").click();
    await expect(database).toBeChecked();
    await keys.check();
    await page.fill("#key-pass", passphrase);
    await kept.check();
    await page.fill("#key-token", E2E.adminToken);
    await page.getByRole("button", { name: "Criar os dois arquivos" }).click();
    await expect(page.getByText("Os dois arquivos estão prontos. Agora guarde cada um.")).toBeVisible();
    await expect(page.getByRole("list", { name: "Arquivos prontos" }).getByRole("listitem")).toHaveCount(2);
    await expect(page.getByText("As duas cópias estão guardadas e conferidas", { exact: true })).toBeVisible();
    await snap(page, "copias-dois-arquivos");

    // No iPhone, guardar é pelo menu do sistema: fechar a janela não é confundido com "guardou".
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1" });
      let tries = 0;
      Object.assign(navigator, { canShare: () => true, share: () => (tries++ === 0 ? Promise.reject(new DOMException("fechou", "AbortError")) : Promise.resolve()) });
    });
    await page.reload();
    await header(page, "guardar").click();
    await page.getByRole("button", { name: "Criar a cópia do banco", exact: true }).click();
    const keep = page.getByRole("button", { name: "Guardar o banco em Arquivos" });
    await keep.click();
    await expect(alert(page, "guardar")).toContainText("A janela foi fechada antes de guardar.");
    await keep.click();
    await expect(page.getByText(/^Pronto\. Confira se o arquivo aparece/)).toBeVisible();
    // A conferência semanal do banco não pede senha.
    await page.getByRole("button", { name: "Já guardei: conferir agora" }).click();
    await expect(page.locator("#key-check-pass")).toHaveCount(0);
    await choose(["banco.p27", bytes]);
    await check.click();
    await expect(page.getByText("Cópia do banco: inteira", { exact: true })).toBeVisible();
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
