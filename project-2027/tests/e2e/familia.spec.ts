import { devices, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { birthDateForAge, E2E } from "./env";
import { expect, serverAction, test } from "./fixtures";
import { linkFromInbox } from "./mail";
import { signUpWithCode } from "./signup";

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
    const guardianPassword = "familia-2027-responsavel";
    const teenDevice = await device(browser);
    const guardianDevice = await device(browser);
    const teen = teenDevice.page;
    const guardian = guardianDevice.page;
    let teenCreated = false;
    let guardianCreated = false;

    try {
      // 1) Cadastro do adolescente (15 anos) pelo código, com o e-mail do responsável; o nome
      // fica o de teste (Ajustes › Perfil), como as outras contas de teste.
      teenCreated = true;
      await signUpWithCode(teen, { email: teenEmail, age: 15, guardianEmail });
      await teen.goto("/ajustes#perfil");
      await teen.fill("#s-name", E2E.person.name);
      await serverAction(teen, () => teen.getByRole("button", { name: "Salvar perfil" }).click());
      await expect(teen.getByText("Perder peso com saúde", { exact: true })).toHaveCount(0);

      // 2) Antes do responsável: tudo o que compartilha dados ou envolve dinheiro fica desligado.
      await teen.goto("/ajustes#familia");
      const family = teen.locator("#familia");
      await expect(family.getByRole("heading", { name: "Família", exact: true })).toBeVisible();
      await expect(family.getByText(/Ninguém ainda/)).toBeVisible();
      await expect(teen.getByTestId("supervisao-ativa")).toHaveCount(0);
      await expect(family.getByText("Precisa de autorização", { exact: true })).toHaveCount(3);
      await shot(teen, "1-adolescente-familia-sem-responsavel", family);
      await teen.goto("/ajustes#profissional");
      await expect(teen.getByText(/Criar links para profissionais precisa da autorização/)).toBeVisible();
      await teen.goto("/ajustes#plano");
      const plans = teen.locator("#plano");
      await expect(plans.getByText("Para menores de 18 anos, contratar o Premium vai depender da autorização do responsável.", { exact: true })).toBeVisible();
      await expect(plans.locator("a, button, input, form")).toHaveCount(0);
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
      // Menores não veem calorias: o cartão do alto fala em refeições.
      await expect(teen.getByRole("region", { name: "Refeições", exact: true })).toBeVisible();
      await expect(teen.locator("main").getByText(/caloria|kcal/i)).toHaveCount(0);
      // Tempo de uso: os minutos vão juntos, a cada 5 ou quando a tela some, e o aviso combinado (30 min) aparece na hora.
      const usage = await teenDevice.context.newPage();
      const sent: number[] = [];
      const total = () => sent.reduce((sum, n) => sum + n, 0);
      await usage.route("**/api/uso", async (route) => {
        sent.push((route.request().postDataJSON() as { minutes: number }).minutes);
        await route.fulfill({ json: { ok: true, counted: true, minutes: total(), limit: 30 } });
      });
      await usage.clock.install();
      // Adiantar o relógio antes de a tela ligar o contador não contaria minuto nenhum.
      await usage.goto("/hoje", { waitUntil: "networkidle" });
      await expect(usage.getByTestId("supervisao-ativa")).toBeVisible();
      // De minuto em minuto, como no aparelho: a resposta de um envio chega bem antes de o próximo estar pronto.
      const fiveMinutes = async () => {
        const answered = usage.waitForResponse("**/api/uso").then((res) => res.finished());
        for (let i = 0; i < 5; i++) await usage.clock.runFor("01:00");
        await answered;
      };
      for (let block = 1; block <= 5; block++) {
        await fiveMinutes();
        expect(total()).toBe(block * 5);
      }
      expect(sent).toHaveLength(5);
      await expect(usage.getByTestId("aviso-tempo")).toHaveCount(0);
      await fiveMinutes();
      await expect(usage.getByTestId("aviso-tempo")).toContainText("Você já usou o app por 30 min hoje");
      await usage.clock.runFor("02:10");
      await expect(usage.getByTestId("aviso-tempo")).toContainText("32 min");
      await usage.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await expect.poll(total).toBe(32);
      await usage.close();
      // Os pontos do adolescente são só dele: sem ranking e sem convite para entrar, com qualquer permissão.
      await teen.goto("/evolucao/ranking");
      await expect(teen.getByTestId("pontos-hoje")).toBeVisible();
      await expect(teen.getByTestId("ranking-fechado")).toContainText("O ranking é só para maiores de 18 anos.");
      await expect(teen.getByRole("button", { name: "Participar do ranking" })).toHaveCount(0);
      await teen.goto("/ajustes#familia");
      await expect(family.getByText(E2E.person.name, { exact: true })).toBeVisible();
      await expect(family.getByText("Liberado", { exact: true })).toHaveCount(1);
      await expect(family.getByText("30 min por dia", { exact: true })).toBeVisible();
      await expect(family.getByText(/^Permissões alteradas/)).toBeVisible();
      await expect(family.getByText("Não vê", { exact: true })).toBeVisible();
      await shot(teen, "4-adolescente-familia-com-responsavel", family);
      await teen.goto("/ajustes#profissional");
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
      await guardian.fill("#teen-del-password", "senha-errada-2027");
      await serverAction(guardian, () => guardian.getByRole("button", { name: "Agendar exclusão" }).click());
      await expect(toast(guardian, "Senha atual incorreta.")).toBeVisible();
      await guardian.fill("#teen-del-password", guardianPassword);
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

      // 9) Senha e aparelhos do responsável, no próprio painel.
      await guardian.goto("/familia");
      await expect(guardian.getByRole("button", { name: "Alterar senha" })).toBeVisible();
      await expect(guardian.getByRole("button", { name: "Sair de todos os aparelhos" })).toBeVisible();
      await shot(guardian, "7-responsavel-senha-aparelhos-exclusao");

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
          await teen.fill("#del-email", teenEmail);
          teen.once("dialog", (dialog) => dialog.accept());
          await teen.getByRole("button", { name: "Excluir minha conta" }).click();
          await teen.waitForURL(/conta=excluida/, { timeout: 20_000 });
        });
      }
      if (guardianCreated) {
        await cleanup("conta do responsável", async () => {
          await guardian.goto("/familia");
          await guardian.fill("#del-confirm", "EXCLUIR");
          await guardian.fill("#del-password", guardianPassword);
          guardian.once("dialog", (dialog) => dialog.accept());
          await guardian.getByRole("button", { name: "Excluir minha conta" }).click();
          await guardian.waitForURL(/conta=excluida/, { timeout: 20_000 });
        });
      }
      await teenDevice.context.close();
      await guardianDevice.context.close();
    }
  });
});
