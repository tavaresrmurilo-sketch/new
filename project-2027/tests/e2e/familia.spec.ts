import { devices, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { birthDateForAge, E2E } from "./env";
import { asAutomatedTest, expect, serverAction, test } from "./fixtures";
import { linkFromInbox } from "./mail";

/**
 * Painel da família, de ponta a ponta, em dois aparelhos (adolescente e responsável): cadastro do
 * adolescente com o e-mail do responsável, autorização e criação do acesso ao painel, permissões
 * aplicadas na hora e visíveis ao adolescente, isolamento (outro vínculo não abre) e exclusão
 * pedida e cancelada. As duas contas de teste são excluídas no fim, também no app publicado.
 */
test.describe("Painel da família", () => {
  test.skip(!E2E.outboxSecret, "Precisa da caixa de saída de testes (E2E_OUTBOX_SECRET) para ler o e-mail do responsável.");
  test.setTimeout(240_000);

  const errors: string[] = [];
  async function device(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
    const context = await browser.newContext({
      ...devices["Pixel 7"],
      locale: "pt-BR",
      timezoneId: E2E.timezone,
      baseURL: E2E.baseURL,
      storageState: { cookies: [], origins: [] },
      ...(E2E.remote && (process.env.HTTPS_PROXY || process.env.https_proxy) ? { proxy: { server: (process.env.HTTPS_PROXY || process.env.https_proxy)! } } : {}),
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    // Como no fixture padrão: espera a página transmitida em partes terminar de se montar (sem a cópia oculta).
    const streamed = () => page.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), undefined, { timeout: 30_000 }).catch(() => {});
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (...args: Parameters<Page["goto"]>) => {
      const response = await goto(...args);
      await streamed();
      return response;
    };
    page.reload = async (...args: Parameters<Page["reload"]>) => {
      const response = await reload(...args);
      await streamed();
      return response;
    };
    return { context, page };
  }

  const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").getByText(text);
  /** Capturas opcionais das telas (E2E_SCREENSHOTS_DIR), para conferir o visual. */
  async function shot(page: Page, name: string, only?: Locator) {
    const dir = process.env.E2E_SCREENSHOTS_DIR;
    if (!dir) return;
    if (only) await only.screenshot({ path: `${dir}/${name}.png` });
    else await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
  }

  test("vínculo, permissões, transparência para o adolescente, isolamento e exclusão", async ({ browser }) => {
    const id = Date.now().toString(36);
    const teenEmail = `e2e.${id}t@example.com`;
    const guardianEmail = `e2e.${id}r@example.com`;
    const teenPassword = "familia-2027-adolescente";
    const guardianPassword = "familia-2027-responsavel";
    const teenDevice = await device(browser);
    const guardianDevice = await device(browser);
    const teen = teenDevice.page;
    const guardian = guardianDevice.page;
    let teenCreated = false;
    let guardianCreated = false;

    try {
      // 1) Cadastro do adolescente (15 anos), com o e-mail do responsável.
      await teen.goto("/cadastro");
      const loadedAt = Date.now();
      await teen.fill("#name", E2E.person.name);
      await teen.fill("#email", teenEmail);
      await teen.fill("#password", teenPassword);
      await teen.fill("#birthDate", birthDateForAge(15));
      await teen.fill("#guardianEmail", guardianEmail);
      await teen.check("#guardianConsent");
      await teen.check("#acceptTerms");
      await teen.check("#healthConsent");
      await teen.waitForTimeout(Math.max(0, 3_600 - (Date.now() - loadedAt)));
      await asAutomatedTest(teen, async () => {
        await teen.locator("button[type=submit]").click();
        await teen.waitForURL(/\/(onboarding|confirme-seu-email)/);
      });
      teenCreated = true;
      if (teen.url().includes("confirme-seu-email")) {
        await teen.goto(await linkFromInbox(teen.request, teenEmail, "/verificar-email"));
        await teen.getByRole("button", { name: "Confirmar meu e-mail" }).click();
        await teen.waitForURL("**/onboarding");
      }
      await expect(teen.getByText("Perder peso com saúde", { exact: true })).toHaveCount(0);
      await teen.getByText("Saúde e bem-estar", { exact: true }).click();
      for (let i = 0; i < 4; i++) await teen.getByRole("button", { name: "Continuar" }).click();
      await teen.getByRole("button", { name: "Começar" }).click();
      await teen.waitForURL("**/hoje");

      // 2) Antes do responsável: tudo o que compartilha dados ou envolve dinheiro fica desligado.
      await teen.goto("/ajustes#familia");
      const family = teen.locator("#familia");
      await expect(family.getByRole("heading", { name: "Família", exact: true })).toBeVisible();
      await expect(family.getByText(/Ninguém ainda/)).toBeVisible();
      await expect(teen.getByTestId("supervisao-ativa")).toHaveCount(0);
      await expect(family.getByText("Precisa de autorização", { exact: true })).toHaveCount(3);
      await expect(teen.getByText(/Criar links para profissionais precisa da autorização/)).toBeVisible();
      await shot(teen, "1-adolescente-familia-sem-responsavel", family);
      await teen.goto("/convites");
      await expect(teen.getByText("Indisponível para menores de 18 anos")).toBeVisible();

      // 3) O responsável autoriza pelo e-mail e cria o acesso próprio ao painel.
      await guardian.goto(await linkFromInbox(guardian.request, guardianEmail, "/responsavel"));
      await guardian.getByRole("button", { name: "Autorizo o uso" }).click();
      await expect(guardian.locator("p[role=status]", { hasText: "Autorização registrada. Obrigado!" })).toBeVisible();
      await guardian.getByRole("link", { name: "Criar meu acesso ao painel" }).click();
      await guardian.waitForURL(/\/responsavel\/vincular\?token=/);
      await shot(guardian, "2-responsavel-criar-acesso");
      await expect(guardian.getByText("não mostra", { exact: true })).toBeVisible();
      await expect(guardian.locator("#email")).toHaveValue(guardianEmail);
      await guardian.fill("#name", E2E.person.name);
      await guardian.fill("#birthDate", birthDateForAge(16));
      await guardian.fill("#password", guardianPassword);
      await guardian.check("#acceptTerms");
      await guardian.getByRole("button", { name: "Criar acesso e abrir o painel" }).click();
      await expect(toast(guardian, /maiores de 18 anos/)).toBeVisible();
      await guardian.fill("#birthDate", birthDateForAge(41));
      await guardian.getByRole("button", { name: "Criar acesso e abrir o painel" }).click();
      await guardian.waitForURL("**/familia");
      guardianCreated = true;

      // 4) Painel: a conta aparece, com as proteções fixas e as permissões desligadas.
      await guardian.getByRole("link", { name: /Alex.*15 anos/ }).click();
      await guardian.waitForURL(/\/familia\/[0-9a-f-]{36}$/);
      const panelUrl = new URL(guardian.url()).pathname;
      await expect(guardian.getByRole("heading", { name: "Proteções sempre ligadas" })).toBeVisible();
      await expect(guardian.getByText("Assistente no modo básico.", { exact: true })).toBeVisible();
      await expect(guardian.getByText("Nenhum link de profissional ativo.")).toBeVisible();
      await shot(guardian, "3-painel-adolescente");
      const professionals = guardian.getByRole("checkbox", { name: /Compartilhar com profissionais/ });
      await expect(professionals).not.toBeChecked();
      await guardian.getByText("Compartilhar com profissionais", { exact: true }).click();
      await expect(professionals).toBeChecked();
      await guardian.fill("#dailyLimitMin", "30");
      await serverAction(guardian, () => guardian.getByRole("button", { name: "Salvar permissões" }).click());
      await expect(toast(guardian, /Permissões salvas/)).toBeVisible();

      // 5) O adolescente vê o aviso de supervisão ativa, quem acompanha, o que mudou e já pode criar o link do profissional.
      await teen.goto("/hoje");
      await expect(teen.getByTestId("supervisao-ativa")).toBeVisible();
      await teen.goto("/ajustes#familia");
      await expect(family.getByText(E2E.person.name, { exact: true })).toBeVisible();
      await expect(family.getByText("Liberado", { exact: true })).toHaveCount(1);
      await expect(family.getByText("30 min por dia", { exact: true })).toBeVisible();
      await expect(family.getByText(/^Permissões alteradas/)).toBeVisible();
      await expect(family.getByText("Não vê", { exact: true })).toBeVisible();
      await shot(teen, "4-adolescente-familia-com-responsavel", family);
      await teen.fill("#share-label", "Personal Rui");
      await serverAction(teen, () => teen.getByRole("button", { name: "Gerar link" }).click());
      await expect(teen.getByRole("textbox", { name: "Link do profissional" })).toHaveValue(/\/instrutor\//);

      // 6) O responsável vê o link e o revoga; o adolescente é avisado.
      await guardian.reload();
      await expect(guardian.getByText("Personal Rui")).toBeVisible();
      await guardian.getByRole("button", { name: "Revogar" }).click();
      await serverAction(guardian, () => guardian.getByRole("button", { name: "Revogar?" }).click());
      await expect(toast(guardian, "Acesso do profissional revogado.")).toBeVisible();

      // 7) Isolamento: outro vínculo não abre; o adolescente não abre o painel; a conta do responsável não usa o app.
      await guardian.goto("/familia/00000000-0000-4000-8000-000000000000");
      await expect(guardian.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await teen.goto(panelUrl);
      await expect(teen.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await guardian.goto("/hoje");
      await expect(guardian).toHaveURL(/\/familia$/);

      // 8) Pedido de exclusão: confirmação por escrito, aviso ao adolescente e cancelamento.
      await guardian.goto(panelUrl);
      await guardian.fill("#confirm-delete", "EXCLUIR");
      await serverAction(guardian, () => guardian.getByRole("button", { name: "Agendar exclusão" }).click());
      await expect(guardian.getByText(/Exclusão já agendada para/)).toBeVisible();
      await expect(guardian.getByRole("button", { name: "Cancelar exclusão" })).toBeVisible();
      await teen.goto("/hoje");
      const notices = teen.getByRole("region", { name: "Avisos da conta" });
      await expect(notices.getByText(/Seu responsável pediu a exclusão da conta/)).toBeVisible();
      await serverAction(guardian, () => guardian.getByRole("button", { name: "Cancelar exclusão" }).click());
      await expect(toast(guardian, "Exclusão cancelada.")).toBeVisible();
      await teen.reload();
      await expect(notices.getByText(/Seu responsável pediu a exclusão da conta/)).toHaveCount(0);

      expect(errors, "erros não tratados nas páginas").toEqual([]);
    } finally {
      // Limpeza pelo próprio app (adolescente primeiro: assim não sobra exclusão agendada que impeça
      // excluir a conta do responsável). Falhas aqui não escondem o erro do teste; no app publicado,
      // a tarefa diária ainda remove contas de teste esquecidas depois de 6 horas.
      const cleanup = async (what: string, run: () => Promise<void>) => {
        try {
          await run();
        } catch (error) {
          console.warn(`[familia] limpeza (${what}) falhou: ${error instanceof Error ? error.message : error}`);
        }
      };
      if (teenCreated) {
        await cleanup("conta do adolescente", async () => {
          await teen.goto("/ajustes#dados");
          await teen.locator("summary", { hasText: "Excluir conta" }).click();
          await teen.fill("#del-confirm", "EXCLUIR");
          await teen.fill("#del-password", teenPassword);
          teen.once("dialog", (dialog) => dialog.accept());
          await teen.getByRole("button", { name: "Excluir minha conta" }).click();
          await teen.waitForURL(/conta=excluida/, { timeout: 20_000 });
        });
      }
      if (guardianCreated) {
        await cleanup("conta do responsável", async () => {
          await guardian.goto("/familia");
          await guardian.getByRole("button", { name: "Excluir minha conta" }).click();
          await guardian.getByRole("button", { name: "Toque de novo para excluir" }).click();
          await guardian.waitForURL(/conta=excluida/, { timeout: 20_000 });
        });
      }
      await teenDevice.context.close();
      await guardianDevice.context.close();
    }
  });
});
