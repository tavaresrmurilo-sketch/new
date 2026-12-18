import { expect, test } from "./fixtures";
import { codeFromInbox, linkFromInbox } from "./mail";
import { logInWithCode, signUpWithCode } from "./signup";

// Conta separada da principal, sem sessão salva.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Conta: código de acesso, senha opcional e sessões", () => {
  test("cadastro por código → senha opcional → entra por código e por senha → nova senha → sair de todos → excluir", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/entrar");
    test.skip((await page.getByRole("button", { name: "Receber código de acesso" }).count()) === 0, "Servidor sem envio de e-mails.");

    const email = `recuperacao.${Date.now().toString(36)}@example.com`;
    const startedAt = Date.now();
    await signUpWithCode(page, { email, age: 28 });
    const firstCode = await codeFromInbox(page.request, email);

    // Senha é opcional: dá para criar uma em Ajustes › Segurança.
    await page.goto("/ajustes#seguranca");
    await page.fill("#pw-next", "conta-2027-abc");
    await page.fill("#pw-confirm", "conta-2027-abc");
    await page.getByRole("button", { name: "Criar senha" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText(/Senha (criada|definida|alterada|salva)/i)).toBeVisible();

    // Sai e volta só com e-mail e código (o próximo código pode ser pedido 45 s depois do anterior).
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    await page.waitForTimeout(Math.max(0, 47_000 - (Date.now() - startedAt)));
    await logInWithCode(page, email, firstCode);

    // Também entra pela senha, em "Prefere entrar com a sua senha?".
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    await page.getByText("Prefere entrar com a sua senha?").click();
    await page.fill("#senha-email", email);
    await page.fill("#senha-password", "senha-errada-1");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
    await page.fill("#senha-password", "conta-2027-abc");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL(/\/hoje/);

    // Esqueci a senha: link por e-mail → nova senha.
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    await page.goto("/recuperar-senha");
    await page.fill("#email", email);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("status").getByText(/Se houver uma conta com este e-mail/)).toBeVisible();
    await page.goto(await linkFromInbox(page.request, email, "/redefinir-senha"));
    await page.fill("#password", "nova-2027-xyz");
    await page.fill("#confirm", "nova-2027-xyz");
    await page.getByRole("button", { name: "Salvar nova senha" }).click();
    await page.waitForURL(/\/hoje/);
    await expect(page.locator("[data-sonner-toast]").getByText(/Senha alterada/)).toBeVisible();

    // Sair de todos os aparelhos encerra a sessão atual também.
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair de todos os aparelhos" }).click();
    await page.waitForURL(/\/entrar/);
    await page.goto("/hoje");
    await expect(page).toHaveURL(/\/entrar/);

    // Exclusão definitiva (com senha criada, ela é pedida).
    await page.getByText("Prefere entrar com a sua senha?").click();
    await page.fill("#senha-email", email);
    await page.fill("#senha-password", "nova-2027-xyz");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL(/\/hoje/);
    await page.goto("/ajustes#dados");
    await page.locator("summary", { hasText: "Excluir conta" }).click();
    await page.fill("#del-confirm", "EXCLUIR");
    await page.fill("#del-password", "nova-2027-xyz");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Excluir minha conta" }).click();
    await expect(page).toHaveURL(/conta=excluida/);
  });
});
