import { asAutomatedTest, expect, test as setup } from "./fixtures";
import { birthDateForAge, E2E } from "./env";
import { linkFromInbox } from "./mail";

const { person } = E2E;

setup("cria a conta, conclui a configuração inicial e chega ao painel", async ({ page }) => {
  // Quem não está logado vê a apresentação pública; as telas internas pedem login.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sua melhor versão começa hoje.");
  await page.goto("/hoje");
  await expect(page).toHaveURL(/\/entrar/);

  await page.goto("/cadastro");
  const loadedAt = Date.now();
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  // Cadastro aberto: ninguém precisa de código de convite (a não ser que o servidor esteja em modo convite).
  if (!E2E.remote || !E2E.signupCode) await expect(page.locator("#code")).toHaveCount(0);
  else await page.fill("#code", E2E.signupCode);

  await page.fill("#name", person.name);
  await page.fill("#email", person.email);
  await page.fill("#password", "123");

  // Idade: menores de 13 não podem; de 13 a 17, aparece a ciência do responsável.
  await page.fill("#birthDate", birthDateForAge(11));
  await expect(page.getByText("O PROJECT 2027 é para pessoas a partir de 13 anos.")).toBeVisible();
  await page.fill("#birthDate", birthDateForAge(15));
  await expect(page.locator("#guardianConsent")).toBeVisible();
  await page.fill("#birthDate", birthDateForAge(32));
  await expect(page.locator("#guardianConsent")).toHaveCount(0);
  await page.check("#acceptTerms");
  await page.check("#healthConsent");

  // O formulário só é aceito depois de alguns segundos aberto (barreira contra robôs).
  await page.waitForTimeout(Math.max(0, 3_500 - (Date.now() - loadedAt)));
  // Conta de teste identificada (cabeçalho com o segredo dos testes): não conta no limite por rede.
  await asAutomatedTest(page, async () => {
    await page.locator("button[type=submit]").click();
    await expect(page.getByText("A senha precisa ter pelo menos 8 caracteres.")).toBeVisible();

    await page.fill("#password", person.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL(/\/(onboarding|confirme-seu-email)/);
  });

  // Com o envio de e-mails ativo, a conta só é liberada depois de confirmar o endereço.
  if (page.url().includes("/confirme-seu-email")) {
    await expect(page.getByRole("heading", { name: "Confira seu e-mail" })).toBeVisible();
    await expect(page.getByText(/pe•••@example\.com|e2•••@example\.com/)).toBeVisible();
    const link = await linkFromInbox(page.request, person.email, "/verificar-email");
    await page.goto(link);
    await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
    await page.waitForURL("**/onboarding");
  }

  // Etapa 1: objetivos e experiência (para adultos, inclusive perda de peso).
  await expect(page.getByRole("heading", { name: "Sobre você" })).toBeVisible();
  await expect(page.locator("#name")).toHaveValue(person.name);
  await expect(page.getByText("Perder peso com saúde", { exact: true })).toBeVisible();
  await page.getByText("Força e massa muscular", { exact: true }).click();
  await page.getByText("Mais energia no dia a dia", { exact: true }).click();
  await page.getByText("Intermediário", { exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Etapa 2: atividade física (academia; dias padrão seg, qua e sex).
  await expect(page.getByRole("heading", { name: "Atividade física" })).toBeVisible();
  await expect(page.locator("#gymTime")).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Etapa 3: rotina.
  await expect(page.getByRole("heading", { name: "Sua rotina" })).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Etapa 4: alimentação — alergia a amendoim e um alimento que a pessoa não come.
  await expect(page.getByRole("heading", { name: "Alimentação" })).toBeVisible();
  await page.getByText("Amendoim", { exact: true }).click();
  await page.getByRole("button", { name: "Beterraba", exact: true }).click();
  await expect(page.getByRole("button", { name: "Beterraba", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Continuar" }).click();

  // Etapa 5: plano de treino e hábitos sugeridos para o nível e o local escolhidos.
  await expect(page.getByRole("heading", { name: "Tudo pronto" })).toBeVisible();
  await expect(page.getByText(/Academia · intermediário/)).toBeVisible();
  // O treino pronto é opcional e vem desligado (a ficha principal é a do instrutor): a conta de
  // testes escolhe o pronto, que os outros testes de treino usam.
  const ready = page.getByRole("checkbox", { name: /Usar um treino pronto/ });
  await expect(ready).not.toBeChecked();
  await page.getByText("Usar um treino pronto (opcional)", { exact: true }).click();
  await expect(ready).toBeChecked();
  await page.getByRole("button", { name: "Começar" }).click();
  await page.waitForURL("**/hoje");

  await expect(page.getByText(/(Bom dia|Boa tarde|Boa noite), Alex/)).toBeVisible();
  await expect(page.getByText("Dia 1 da sua jornada")).toBeVisible();
  for (const card of ["Progresso de hoje", "Resumo da semana", "Água", "Compromissos de hoje", "Sono e disposição"]) {
    await expect(page.getByText(card, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText(/^(Treino de hoje|Próximo treino)$/).first()).toBeVisible();
  await expect(page.getByText(/^(Próxima refeição|Amanhã cedo)$/).first()).toBeVisible();

  await page.context().storageState({ path: E2E.storageState });
});
