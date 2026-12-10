import { expect, test as teardown } from "./fixtures";
import { E2E } from "./env";

/**
 * Roda por último (teardown do "setup"), mesmo se outros testes falharem: exclui a conta de teste
 * pelo próprio app e confere que ela deixou de existir. No modo remoto, é o que garante que
 * nenhum dado de teste fica no app publicado.
 */
teardown("exclui a conta e todos os dados pelo app", async ({ page }) => {
  await page.goto("/ajustes#dados");
  await page.locator("summary", { hasText: "Excluir conta" }).click();

  // Sem a confirmação por escrito, nada acontece.
  await page.fill("#del-confirm", "apagar");
  await page.fill("#del-password", E2E.athlete.password);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect(page.locator("[data-sonner-toast]").getByText("Digite EXCLUIR para confirmar.")).toBeVisible();
  await expect(page).toHaveURL(/\/ajustes/);

  await page.fill("#del-confirm", "EXCLUIR");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect(page).toHaveURL(/conta=excluida/);
  await expect(page.getByText("Conta excluída. Todos os dados foram apagados.")).toBeVisible();

  // A sessão acabou e a conta não existe mais.
  await page.goto("/hoje");
  await expect(page).toHaveURL(/\/(entrar|cadastro)/);
  expect((await page.request.get("/api/export")).status()).toBe(401);
  if (page.url().includes("/entrar")) {
    await page.fill("#email", E2E.athlete.email);
    await page.fill("#password", E2E.athlete.password);
    await page.locator("button[type=submit]").click();
    await expect(page.getByText(/E-mail ou senha incorretos|incorret/i).first()).toBeVisible();
  }
});
