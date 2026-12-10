import { expect, test as setup } from "./fixtures";
import { E2E } from "./env";

const { athlete } = E2E;

setup("cria a conta principal, conclui o onboarding e chega ao painel", async ({ page }) => {
  // Sem sessão, rotas internas levam ao login — e, sem nenhuma conta, ao cadastro da conta principal.
  await page.goto("/hoje");
  if (E2E.remote) {
    // No app publicado a conta do atleta pode já existir: o teste cria uma conta própria.
    await expect(page).toHaveURL(/\/(cadastro|entrar)/);
    if (!page.url().includes("/cadastro")) await page.goto("/cadastro");
    await expect(page.getByRole("heading", { name: /^(Vamos começar|Criar conta)$/ })).toBeVisible();
  } else {
    await expect(page).toHaveURL(/\/cadastro/);
    await expect(page.getByRole("heading", { name: "Vamos começar" })).toBeVisible();
  }
  // Com SIGNUP_CODE definido, até a conta principal exige o código de convite.
  await expect(page.locator("#code")).toBeVisible();

  await page.fill("#name", athlete.name);
  await page.fill("#email", athlete.email);
  await page.fill("#password", athlete.password);
  await page.fill("#code", "codigo-errado");
  await page.locator("button[type=submit]").click();
  await expect(page.getByText("Código de convite inválido.")).toBeVisible();

  // Código com maiúscula no início e espaços (como o teclado do celular costuma digitar) vale;
  // senha fraca é recusada.
  await expect(page.locator("#code")).toHaveAttribute("autocapitalize", "none");
  await page.fill("#code", ` ${E2E.signupCode.charAt(0).toUpperCase()}${E2E.signupCode.slice(1)} `);
  await page.fill("#password", "123");
  await page.locator("button[type=submit]").click();
  await expect(page).toHaveURL(/\/cadastro/);

  await page.fill("#password", athlete.password);
  await page.locator("button[type=submit]").click();
  await page.waitForURL("**/onboarding");

  // Passo 1: atleta
  await expect(page.locator("#name")).toHaveValue(athlete.name);
  await page.fill("#club", athlete.club);
  await page.fill("#coachName", athlete.coach);
  await page.getByText("Trampolim 3 m", { exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Passo 2: preparação
  await page.fill("#returnDate", "2027-01-11");
  await page.getByRole("button", { name: "Continuar" }).click();

  // Passo 3: rotina (dias de academia padrão: seg, qua, sex)
  await expect(page.locator("#gymTime")).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Passo 4: alimentação — alergia a amendoim
  await page.getByText("Amendoim", { exact: true }).click();
  await page.fill("#dislikes", "beterraba");
  await page.getByRole("button", { name: "Continuar" }).click();

  // Passo 5: conteúdo inicial
  await page.getByRole("button", { name: "Começar a preparação" }).click();
  await page.waitForURL("**/hoje");

  await expect(page.getByText(/(Bom dia|Boa tarde|Boa noite), Rafa/)).toBeVisible();
  await expect(page.getByText("Contagem regressiva")).toBeVisible();
  await expect(page.getByText("Resumo da semana")).toBeVisible();

  await page.context().storageState({ path: E2E.storageState });
});
