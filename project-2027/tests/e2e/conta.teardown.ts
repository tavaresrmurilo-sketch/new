import { expect, test as teardown } from "./fixtures";
import { E2E } from "./env";
import { codeFromInbox } from "./mail";

/**
 * Roda por último (teardown do "setup"), mesmo se outros testes falharem: exclui a conta de teste
 * pelo próprio app e confere que ela deixou de existir. No modo remoto, é o que garante que
 * nenhum dado de teste fica no app publicado.
 */
teardown("exclui a conta e todos os dados pelo app", async ({ page }) => {
  await page.goto("/ajustes#dados");
  await page.locator("summary", { hasText: "Excluir conta" }).click();

  // Sem a confirmação por escrito, nada acontece. (Conta criada por código, sem senha: confirma
  // com o e-mail; se tiver senha, com a senha.)
  const withPassword = (await page.locator("#del-password").count()) > 0;
  const confirm = async () => {
    if (withPassword) await page.fill("#del-password", E2E.person.password);
    else await page.fill("#del-email", E2E.person.email);
  };
  await page.fill("#del-confirm", "apagar");
  await confirm();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect(page.locator("[data-sonner-toast]").getByText("Digite EXCLUIR para confirmar.")).toBeVisible();
  await expect(page).toHaveURL(/\/ajustes/);

  await page.fill("#del-confirm", "EXCLUIR");
  // Login feito há mais de 15 minutos numa conta sem senha: a tela pede também um código por e-mail.
  if ((await page.locator("#del-code").count()) > 0) {
    await page.locator("form", { has: page.locator("#del-code") }).getByRole("button", { name: "Enviar código" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText(/Enviamos um código/)).toBeVisible();
    await page.fill("#del-code", await codeFromInbox(page.request, E2E.person.email, 20_000, undefined, /confirmar a mudança/));
  }
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect(page).toHaveURL(/conta=excluida/);
  await expect(page.getByText("Conta excluída. Todos os dados foram apagados.")).toBeVisible();

  // A sessão acabou e a conta não existe mais.
  await page.goto("/hoje");
  await expect(page).toHaveURL(/\/(entrar|cadastro)/);
  expect((await page.request.get("/api/export")).status()).toBe(401);
});
