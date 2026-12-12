import { birthDateForAge, E2E } from "./env";
import { expect, test } from "./fixtures";
import { linkFromInbox } from "./mail";

// Conta separada da principal, sem sessão salva.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Conta: confirmação de e-mail, nova senha e sessões", () => {
  test("esqueci a senha → link por e-mail → nova senha → sair de todos os aparelhos → excluir conta", async ({ page }) => {
    await page.goto("/recuperar-senha");
    const emailOn = (await page.getByText("A recuperação por e-mail ainda não está ativa").count()) === 0;
    test.skip(!emailOn || !E2E.outboxSecret, "Servidor sem envio de e-mails (ou sem acesso à caixa de saída de testes).");

    const email = `recuperacao.${Date.now().toString(36)}@example.com`;
    const first = "conta-2027-abc";
    const second = "nova-2027-xyz";

    // Cadastro com confirmação por e-mail.
    await page.goto("/cadastro");
    const loadedAt = Date.now();
    await page.fill("#name", "Rê Teste");
    await page.fill("#email", email);
    await page.fill("#password", first);
    await page.fill("#birthDate", birthDateForAge(28));
    await page.check("#acceptTerms");
    await page.check("#healthConsent");
    await page.waitForTimeout(Math.max(0, 3_500 - (Date.now() - loadedAt)));
    await page.locator("button[type=submit]").click();
    await page.waitForURL("**/confirme-seu-email");
    await page.goto(await linkFromInbox(page.request, email, "/verificar-email"));
    await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
    await page.waitForURL("**/onboarding");

    // Configuração inicial mínima.
    await page.getByText("Saúde e bem-estar", { exact: true }).click();
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Começar" }).click();
    await page.waitForURL("**/hoje");

    // Sai e pede uma nova senha.
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    await page.getByRole("link", { name: "Esqueci minha senha" }).click();
    await page.waitForURL("**/recuperar-senha");
    await expect(page.getByRole("heading", { name: "Esqueci minha senha" })).toBeVisible();
    await page.fill("#email", email);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("status").getByText(/Se houver uma conta com este e-mail/)).toBeVisible();

    await page.goto(await linkFromInbox(page.request, email, "/redefinir-senha"));
    await page.fill("#password", second);
    await page.fill("#confirm", second);
    await page.getByRole("button", { name: "Salvar nova senha" }).click();
    await page.waitForURL(/\/hoje/);
    await expect(page.locator("[data-sonner-toast]").getByText(/Senha alterada/)).toBeVisible();

    // Sair de todos os aparelhos encerra a sessão atual também.
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair de todos os aparelhos" }).click();
    await page.waitForURL(/\/entrar/);
    await page.goto("/hoje");
    await expect(page).toHaveURL(/\/entrar/);

    // Senha antiga recusada, nova aceita.
    await page.fill("#email", email);
    await page.fill("#password", first);
    await page.locator("button[type=submit]").click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
    await page.fill("#password", second);
    await page.locator("button[type=submit]").click();
    await page.waitForURL(/\/hoje/);

    // Exclusão definitiva.
    await page.goto("/ajustes#dados");
    await page.locator("summary", { hasText: "Excluir conta" }).click();
    await page.fill("#del-confirm", "EXCLUIR");
    await page.fill("#del-password", second);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Excluir minha conta" }).click();
    await expect(page).toHaveURL(/conta=excluida/);
  });
});
