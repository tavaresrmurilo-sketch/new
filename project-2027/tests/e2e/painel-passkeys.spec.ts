import { devices, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import { totpAt, totpStep } from "../../src/lib/auth/totp";
import { E2E } from "./env";
import { expect, snap, test } from "./fixtures";
import { signUpWithCode } from "./signup";
import { virtualAuthenticator } from "./virtual-authenticator";

/**
 * Passkeys no painel administrativo, com autenticadores virtuais. Precisa do token do servidor
 * testado (E2E.adminToken): roda no servidor local e na prévia isolada, nunca contra a produção.
 */
const PASSWORD = "painel-2027-abc";
const loggedOut = { baseURL: E2E.baseURL, locale: "pt-BR", timezoneId: E2E.timezone, storageState: { cookies: [], origins: [] } };

async function newDevice(browser: Browser, name: "iPhone 13 Pro Max" | "Desktop Chrome", synced: boolean) {
  const { defaultBrowserType: _browser, ...device } = devices[name];
  const context = await browser.newContext({ ...device, ...loggedOut });
  const page = await context.newPage();
  return { context, page, authenticator: await virtualAuthenticator(page, { synced }) };
}

async function logIn(page: Page, email: string) {
  await page.goto("/entrar?next=/admin");
  await page.getByText("Prefere entrar com a sua senha?").click();
  await page.fill("#senha-email", email);
  await page.fill("#senha-password", PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/admin\/verificar/);
}

async function logOut(page: Page) {
  await page.goto("/ajustes#seguranca");
  await page.getByRole("button", { name: "Sair deste aparelho" }).click();
  await page.waitForURL(/\/entrar/);
}

/** Chave nova do autenticador, lida da tela (escondida até a pessoa pedir), e o primeiro código. */
async function confirmAuthenticator(page: Page, heading: string): Promise<string> {
  await page.goto("/admin/seguranca/autenticador");
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await expect(page.locator("#mfa-secret")).toBeHidden();
  await page.getByText("Não consigo ler: mostrar a chave").click();
  const secret = (await page.locator("#mfa-secret").innerText()).replace(/\s/g, "");
  await page.fill("#mfa-code", totpAt(secret, totpStep(Date.now())));
  await page.getByRole("button", { name: "Ativar esta chave" }).click();
  await expect(page.getByText(/Os seus códigos de recuperação continuam os mesmos/)).toBeVisible();
  return secret;
}

/** Conta de testes: primeira administradora (se ainda não houver) e verificada pelo token do servidor. */
async function openPanelAsOwner(page: Page) {
  await page.goto("/admin/ativar");
  if (await page.locator("#adm-token").count()) {
    await page.fill("#adm-token", E2E.adminToken);
    await page.getByRole("button", { name: "Ativar administração" }).click();
    await page.waitForURL(/\/admin\/seguranca$/);
  }
  await page.goto("/admin/verificar?confirmar=1&next=/admin");
  if (page.url().includes("/admin/verificar")) {
    const lost = page.getByText("Perdi os aparelhos e os códigos");
    if (await lost.count()) await lost.click();
    await page.fill("#server-token", E2E.adminToken);
    await page.getByRole("button", { name: "Confirmar com o token" }).click();
    await page.waitForURL(/\/admin(\/seguranca)?$/);
  }
  if (page.url().endsWith("/admin/seguranca")) {
    await virtualAuthenticator(page);
    await page.reload();
    await page.getByRole("button", { name: "Cadastrar este aparelho" }).click();
    await page.getByRole("button", { name: "Guardei os códigos: ir para o painel" }).click();
    await page.waitForURL(/\/admin$/);
  }
}

test.describe("Passkeys no painel administrativo", () => {
  test.skip(!E2E.adminToken, "Precisa do token do servidor testado (local ou prévia; nunca produção).");

  test("cadastro, Verificar identidade, vários aparelhos, revogação e recuperação", async ({ page, browser }) => {
    test.setTimeout(240_000);
    const email = `painel.${Date.now().toString(36)}@example.com`;
    const phone = await newDevice(browser, "iPhone 13 Pro Max", true);
    let recovery: string[] = [];
    let retired = "";
    let activation = "";

    await test.step("a administradora nomeia outra pessoa e recebe um código de ativação", async () => {
      await signUpWithCode(phone.page, { email, age: 41 });
      await phone.page.goto("/ajustes#seguranca");
      await phone.page.fill("#pw-next", PASSWORD);
      await phone.page.fill("#pw-confirm", PASSWORD);
      await phone.page.getByRole("button", { name: "Criar senha" }).click();
      await expect(phone.page.locator("[data-sonner-toast]").getByText(/Senha (criada|definida|alterada|salva)/i)).toBeVisible();

      await openPanelAsOwner(page);
      await page.goto(`/admin/usuarios?testes=1&q=${encodeURIComponent(email)}`);
      await page.getByRole("table").getByRole("link").first().click();
      await expect(page.getByText(email).first()).toBeVisible();
      await page.getByRole("button", { name: "Tornar administrador" }).click();
      await page.getByRole("button", { name: "Tornar admin?" }).click();
      await expect(page.getByRole("button", { name: "Retirar administrador" })).toBeVisible();
      activation = (await page.locator("#activation-code").innerText()).trim();
      expect(activation).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    });

    await test.step("só com o login, nenhuma tela de cadastro abre", async () => {
      for (const path of ["/admin", "/admin/dispositivos", "/admin/seguranca", "/admin/seguranca/autenticador"]) {
        await phone.page.goto(path);
        await expect(phone.page).toHaveURL(/\/admin\/verificar/);
        await expect(phone.page.getByRole("button", { name: "Cadastrar este aparelho" })).toHaveCount(0);
      }
    });

    await test.step("com o código de ativação, cadastra o iPhone e recebe os códigos de recuperação", async () => {
      await phone.page.goto("/admin");
      // Sem autenticador ativo, a dica só fala nos códigos que funcionam.
      await expect(phone.page.getByText("Um código de recuperação ou o código de ativação que você recebeu.", { exact: true })).toBeVisible();
      await phone.page.fill("#mfa-code", activation);
      await phone.page.getByRole("button", { name: "Verificar código" }).click();
      await phone.page.waitForURL(/\/admin\/seguranca$/);
      await expect(phone.page.getByRole("heading", { name: "Proteja o painel" })).toBeVisible();
      await expect(phone.page.locator("#passkey-label")).toHaveAttribute("placeholder", "iPhone");
      await snap(phone.page, "passkey-1-proteja-o-painel");
      await phone.page.getByRole("button", { name: "Cadastrar este aparelho" }).click();
      const list = phone.page.getByRole("list", { name: "Códigos de recuperação" }).getByRole("listitem");
      await expect(list).toHaveCount(10);
      recovery = (await list.allInnerTexts()).map((c) => c.trim());
      await snap(phone.page, "passkey-2-codigos");
      expect(await phone.authenticator.credentials()).toHaveLength(1);
      await phone.page.getByRole("button", { name: "Guardei os códigos: ir para o painel" }).click();
      await phone.page.waitForURL(/\/admin$/);
      await expect(phone.page.getByText("Ativos agora", { exact: true }).first()).toBeVisible();
    });

    await test.step("Verificar identidade: sem reconhecer a pessoa não entra; reconhecendo, entra", async () => {
      await logOut(phone.page);
      await logIn(phone.page, email);
      await snap(phone.page, "passkey-3-verificar-identidade");
      await phone.authenticator.setUserVerified(false);
      await phone.page.getByRole("button", { name: "Verificar identidade" }).click();
      await expect(phone.page.getByRole("alert").filter({ hasText: /cancelada ou o tempo acabou/ })).toBeVisible();
      await expect(phone.page).toHaveURL(/\/admin\/verificar/);
      await phone.authenticator.setUserVerified(true);
      await phone.page.getByRole("button", { name: "Verificar identidade" }).click();
      await phone.page.waitForURL(/\/admin$/);
      await expect(phone.page.getByText("Ativos agora", { exact: true }).first()).toBeVisible();
      await phone.page.goto("/admin/dispositivos");
      await expect(phone.page.getByRole("list", { name: "Aparelhos autorizados" }).getByRole("listitem")).toHaveCount(1);
      await expect(phone.page.getByText(/Cadastrada em .* · usada em/)).toBeVisible();
      await expect(phone.page.getByText("Sincronizada", { exact: true })).toBeVisible();
      await snap(phone.page, "passkey-4-dispositivos");
      await phone.page.goto("/admin/seguranca");
      await expect(phone.page.getByText("1 aparelho autorizado.")).toBeVisible();
      await expect(phone.page.getByText("Restam 10 códigos de recuperação.")).toBeVisible();
      await snap(phone.page, "passkey-6-seguranca");
    });

    const laptop = await newDevice(browser, "Desktop Chrome", false);
    await test.step("computador novo: entra com código de recuperação e cadastra o segundo aparelho", async () => {
      await logIn(laptop.page, email);
      // Este computador não tem a passkey do iPhone: o botão explica e a alternativa continua ali.
      await laptop.page.getByRole("button", { name: "Verificar identidade" }).click();
      await expect(laptop.page.getByRole("alert").filter({ hasText: /tentar de novo|outra forma/ })).toBeVisible();
      await laptop.page.getByText("Usar outra forma de verificação").click();
      await laptop.page.fill("#mfa-code", recovery[0]!);
      await laptop.page.getByRole("button", { name: "Verificar código" }).click();
      await laptop.page.waitForURL(/\/admin$/);
      await laptop.page.goto("/admin/dispositivos");
      await laptop.page.fill("#passkey-label", "Notebook do trabalho");
      await laptop.page.getByRole("button", { name: "Cadastrar este aparelho" }).click();
      const list = laptop.page.getByRole("list", { name: "Aparelhos autorizados" }).getByRole("listitem");
      await expect(list).toHaveCount(2);
      await expect(list.filter({ hasText: "Notebook do trabalho" }).getByText("Só neste aparelho")).toBeVisible();
      // O nome fica exatamente como foi digitado (e o do iPhone, com a sugestão, porque ficou em branco).
      await expect(laptop.page.getByRole("button", { name: "Revogar Notebook do trabalho", exact: true })).toBeVisible();
      await expect(laptop.page.getByRole("button", { name: "Revogar iPhone", exact: true })).toBeVisible();
      await snap(laptop.page, "passkey-5-dois-aparelhos");
      // Cadastrar de novo o mesmo aparelho é recusado por ele mesmo.
      await laptop.page.getByRole("button", { name: "Cadastrar este aparelho" }).click();
      await expect(laptop.page.getByRole("alert").filter({ hasText: /já está cadastrado/ })).toBeVisible();
      await logOut(laptop.page);
      await logIn(laptop.page, email);
      await laptop.page.getByRole("button", { name: "Verificar identidade" }).click();
      await laptop.page.waitForURL(/\/admin$/);
    });

    await test.step("autenticador como alternativa: configura, renova a chave e a antiga deixa de valer", async () => {
      const first = await confirmAuthenticator(laptop.page, "Configurar o autenticador");
      const second = await confirmAuthenticator(laptop.page, "Renovar o autenticador");
      expect(second).not.toBe(first);
      await logOut(laptop.page);
      await logIn(laptop.page, email);
      await laptop.page.getByText("Usar outra forma de verificação").click();
      await expect(laptop.page.getByText(/^Os 6 dígitos do aplicativo autenticador/)).toBeVisible();
      // O código seguinte: o servidor aceita 30 s de diferença e nunca o mesmo código duas vezes.
      await laptop.page.fill("#mfa-code", totpAt(first, totpStep(Date.now()) + 1));
      await laptop.page.getByRole("button", { name: "Verificar código" }).click();
      await expect(laptop.page.locator("[data-sonner-toast]").getByText(/Código incorreto ou já usado/)).toBeVisible();
      await laptop.page.fill("#mfa-code", totpAt(second, totpStep(Date.now()) + 1));
      await laptop.page.getByRole("button", { name: "Verificar código" }).click();
      await laptop.page.waitForURL(/\/admin$/);
    });

    await test.step("troca dos códigos de recuperação: mostra 10 novos e os antigos deixam de valer", async () => {
      await laptop.page.goto("/admin/seguranca");
      await expect(laptop.page.getByText("Restam 9 códigos de recuperação.")).toBeVisible();
      laptop.page.once("dialog", (dialog) => void dialog.accept());
      await laptop.page.getByRole("button", { name: "Gerar novos códigos de recuperação" }).click();
      const list = laptop.page.getByRole("list", { name: "Códigos de recuperação" }).getByRole("listitem");
      await expect(list).toHaveCount(10);
      await expect(laptop.page.getByText("Restam 10 códigos de recuperação.")).toBeVisible();
      const fresh = (await list.allInnerTexts()).map((c) => c.trim());
      expect(fresh.filter((c) => recovery.includes(c))).toHaveLength(0);
      retired = recovery[1]!;
      recovery = fresh;
    });

    if (!E2E.remote) {
      await test.step("página aberta há mais de 10 minutos: pede a identidade de novo e volta para Dispositivos", async () => {
        // Espera o desafio que a página deixa pronto ao abrir: só depois disso o tempo "passa".
        const ready = laptop.page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/admin/dispositivos");
        await laptop.page.goto("/admin/dispositivos");
        await (await ready).finished();
        const db = new Client({ connectionString: E2E.databaseUrl });
        await db.connect();
        const aged = await db.query("update sessions s set mfa_verified_at = now() - interval '11 minutes' from users u where u.id = s.user_id and u.email = $1 and s.mfa_verified_at is not null", [email]);
        await db.end();
        expect(aged.rowCount).toBeGreaterThan(0);
        await laptop.page.getByRole("button", { name: "Revogar iPhone" }).click();
        await laptop.page.getByRole("button", { name: "Revogar mesmo?" }).click();
        await expect(laptop.page).toHaveURL(/\/admin\/verificar\?confirmar=1/);
        await expect(laptop.page.getByText(/confirme de novo que é você/)).toBeVisible();
        await laptop.page.getByRole("button", { name: "Verificar identidade" }).click();
        await laptop.page.waitForURL(/\/admin\/dispositivos$/);
        // Nada foi revogado pelo toque de antes da confirmação.
        await expect(laptop.page.getByRole("list", { name: "Aparelhos autorizados" }).getByRole("listitem")).toHaveCount(2);
      });
    }

    await test.step("sem internet, o app avisa e conclui a verificação quando ela volta", async () => {
      await logOut(laptop.page);
      await logIn(laptop.page, email);
      await laptop.context.setOffline(true);
      await laptop.page.getByRole("button", { name: "Verificar identidade" }).click();
      await expect(laptop.page.getByText(/Sem conexão/)).toBeVisible();
      await expect(laptop.page).toHaveURL(/\/admin\/verificar/);
      await laptop.context.setOffline(false);
      await laptop.page.waitForURL(/\/admin$/);
    });

    await test.step("servidor com falha: o botão explica e volta a funcionar", async () => {
      await logOut(laptop.page);
      await laptop.page.route(/\/admin\/verificar/, (route) => (route.request().method() === "POST" ? route.fulfill({ status: 503, body: "" }) : route.continue()));
      await logIn(laptop.page, email);
      await laptop.page.getByRole("button", { name: "Verificar identidade" }).click();
      await expect(laptop.page.getByRole("alert").filter({ hasText: /Não foi possível falar com o servidor/ })).toBeVisible();
      await laptop.page.unroute(/\/admin\/verificar/);
      await laptop.page.getByRole("button", { name: "Verificar identidade" }).click();
      await laptop.page.waitForURL(/\/admin$/);
    });

    await test.step("revogar o iPhone: ele perde o acesso na hora e o computador continua", async () => {
      await laptop.page.goto("/admin/dispositivos");
      await laptop.page.getByRole("button", { name: "Revogar iPhone" }).click();
      await laptop.page.getByRole("button", { name: "Revogar mesmo?" }).click();
      await expect(laptop.page.getByRole("list", { name: "Aparelhos autorizados" }).getByRole("listitem")).toHaveCount(1);
      await expect(laptop.page.getByText("Revogados (1)")).toBeVisible();
      await expect(laptop.page.getByRole("list", { name: "Atividade de segurança" }).getByText("Aparelho revogado")).toBeVisible();

      await phone.page.goto("/admin/usuarios");
      await expect(phone.page).toHaveURL(/\/admin\/verificar/);
      await phone.page.getByRole("button", { name: "Verificar identidade" }).click();
      await expect(phone.page.getByRole("alert").filter({ hasText: /tentar de novo|outra forma/ })).toBeVisible();
      await expect(phone.page).toHaveURL(/\/admin\/verificar/);
      // Recuperação: um código da lista nova (um da lista antiga não vale mais) abre o painel no iPhone.
      await phone.page.getByText("Usar outra forma de verificação").click();
      await phone.page.fill("#mfa-code", retired);
      await phone.page.getByRole("button", { name: "Verificar código" }).click();
      await expect(phone.page.locator("[data-sonner-toast]").getByText(/Código incorreto ou já usado/)).toBeVisible();
      await phone.page.fill("#mfa-code", recovery[0]!);
      await phone.page.getByRole("button", { name: "Verificar código" }).click();
      await phone.page.waitForURL(/\/admin$/);
    });

    await test.step("tudo fica na auditoria, sem chaves nem códigos", async () => {
      await laptop.page.goto("/admin/auditoria");
      for (const action of ["concedeu admin", "cadastrou passkey", "verificou identidade", "revogou passkey", "usou codigo de recuperacao 2fa", "falhou verificacao", "ativou 2fa", "renovou autenticador", "gerou novos codigos 2fa"]) {
        await expect(laptop.page.getByText(action, { exact: true }).first()).toBeVisible();
      }
      const text = await laptop.page.locator("table").innerText();
      for (const secret of [activation, ...recovery]) expect(text).not.toContain(secret);
    });

    await test.step("retirar o papel encerra o acesso na hora", async () => {
      await page.reload();
      await page.getByRole("button", { name: "Retirar administrador" }).click();
      await page.getByRole("button", { name: "Retirar admin?" }).click();
      await expect(page.getByRole("button", { name: "Tornar administrador" })).toBeVisible();
      const denied = await laptop.page.goto("/admin/dispositivos");
      expect(denied?.status()).toBe(404);
    });
    await phone.context.close();
    await laptop.context.close();
  });
});
