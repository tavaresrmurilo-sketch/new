import { asAutomatedTest, expect, test as setup } from "./fixtures";
import { birthDateForAge, E2E } from "./env";
import { codeFromInbox } from "./mail";

const { person } = E2E;
/** Capturas opcionais das telas do cadastro (E2E_SCREENSHOTS_DIR), para conferir o visual. */
const shot = async (page: import("@playwright/test").Page, name: string) => {
  if (process.env.E2E_SCREENSHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SCREENSHOTS_DIR}/${name}.png`, fullPage: true });
};

setup("cria a conta, conclui a configuração inicial e chega ao painel", async ({ page }) => {
  setup.setTimeout(150_000);
  // Quem não está logado vê a apresentação pública; as telas internas pedem login.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sua melhor versão começa hoje.");
  await page.goto("/hoje");
  await expect(page).toHaveURL(/\/entrar/);

  // Cadastro rápido: e-mail → código → data de nascimento (peso e altura opcionais) e aceites.
  await page.goto("/cadastro");
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  await expect(page.locator("#password")).toHaveCount(0);
  await expect(page.locator("#name")).toHaveCount(0);
  await page.fill("#email", person.email);
  await shot(page, "cadastro-1-email");
  await asAutomatedTest(page, async () => {
    await page.getByRole("button", { name: "Criar conta com e-mail" }).click();
    await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
  });
  await expect(page.getByText(/pe•••@example\.com|e2•••@example\.com/)).toBeVisible();
  await shot(page, "cadastro-2-codigo");
  // Código errado não entra; o certo (lido da caixa de saída de testes) entra sozinho ao completar.
  const code = await codeFromInbox(page.request, person.email);
  await page.fill("#code", code === "000000" ? "111111" : "000000");
  await expect(page.locator("[data-sonner-toast]").getByText(/Código incorreto/)).toBeVisible();
  await page.fill("#code", code);
  await page.waitForURL("**/cadastro/concluir");

  // Idade: menores de 13 não podem; de 13 a 17, aparece o responsável; adulto, peso e altura.
  await expect(page.getByRole("heading", { name: "Quase lá" })).toBeVisible();
  // O aviso do código errado some ao enviar o certo: não acompanha a pessoa para a tela seguinte.
  await expect(page.locator("[data-sonner-toast]").getByText(/Código incorreto/)).toHaveCount(0, { timeout: 1_500 });
  if (!E2E.remote || !E2E.signupCode) await expect(page.locator("#code")).toHaveCount(0);
  else await page.fill("#code", E2E.signupCode);
  await page.fill("#birthDate", birthDateForAge(11));
  await expect(page.getByText("O PROJECT 2027 é para pessoas a partir de 13 anos.")).toBeVisible();
  await page.fill("#birthDate", birthDateForAge(15));
  await expect(page.locator("#guardianEmail")).toBeVisible();
  await expect(page.locator("#guardianConsent")).toBeVisible();
  await expect(page.locator("#weightKg")).toHaveCount(0);
  await page.fill("#birthDate", birthDateForAge(32));
  await expect(page.locator("#guardianEmail")).toHaveCount(0);
  // Peso e altura são opcionais e ficam recolhidos: só aparecem para quem quiser informar.
  await expect(page.locator("#weightKg")).toHaveCount(0);
  await page.getByRole("button", { name: "Adicionar peso e altura (opcional)" }).click();
  await page.fill("#weightKg", "72,5");
  await page.fill("#heightCm", "178");
  await shot(page, "cadastro-3-concluir");
  await page.check("#acceptTerms");
  await page.check("#healthConsent");
  await asAutomatedTest(page, async () => {
    await page.getByRole("button", { name: "Criar minha conta" }).click();
    await page.waitForURL(/\/hoje/);
  });
  await expect(page.locator("[data-sonner-toast]").getByText(/Conta pronta/)).toBeVisible();

  // O passo a passo é opcional: a conta de testes responde para os outros testes usarem.
  await page.goto("/ajustes");
  await page.getByRole("link", { name: /Personalizar em 1 minuto/ }).click();
  await page.waitForURL("**/personalizar");
  await expect(page.getByRole("link", { name: "Agora não" })).toBeVisible();

  // Etapa 1: objetivos e experiência (para adultos, inclusive perda de peso).
  await expect(page.getByRole("heading", { name: "Sobre você" })).toBeVisible();
  await page.fill("#name", person.name);
  await expect(page.getByText("Perder peso com saúde", { exact: true })).toBeVisible();
  await page.getByText("Força e massa muscular", { exact: true }).click();
  await page.getByText("Mais energia no dia a dia", { exact: true }).click();
  await page.getByText("Intermediário", { exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Etapa 2: atividade física (academia).
  await expect(page.getByRole("heading", { name: "Atividade física" })).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Etapa 3: rotina. Dias de treino são opcionais (o horário só aparece com algum dia); a conta de
  // testes escolhe seg, qua e sex.
  await expect(page.getByRole("heading", { name: "Sua rotina" })).toBeVisible();
  await expect(page.locator("#gymTime")).toBeHidden();
  for (const day of ["Seg", "Qua", "Sex"]) await page.getByText(day, { exact: true }).click();
  await expect(page.locator("#gymTime")).toBeVisible();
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
  await page.waitForURL(/\/hoje/);
  await expect(page.locator("[data-sonner-toast]").getByText(/Tudo certo!/)).toBeVisible();

  await expect(page.getByRole("heading", { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), Alex!$/ })).toBeVisible();
  await expect(page.getByText("Dia 1 da sua jornada")).toBeVisible();
  // Conta nova: água e calorias no alto, a rotina do dia já montada com os horários dela e os pontos em zero.
  for (const region of ["Água", "Calorias"]) await expect(page.getByRole("region", { name: region, exact: true })).toBeVisible();
  await expect(page.getByTestId("botao-pontos")).toContainText(/\d+ de 100 pontos hoje/);
  await page.getByRole("button", { name: "Ver o dia inteiro" }).click();
  const routine = page.getByRole("list", { name: "Rotina de hoje, por horário" });
  for (const item of [/Acordar/, /Café da manhã/, /Almoço/, /Hora de dormir/]) await expect(routine.getByRole("button", { name: item }).first()).toBeVisible();
  for (const card of ["Progresso de hoje", "Resumo da semana"]) await expect(page.getByText(card, { exact: true }).first()).toBeVisible();

  await page.context().storageState({ path: E2E.storageState });
});
