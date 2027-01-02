import { E2E } from "./env";
import { expect, serverAction, test } from "./fixtures";
import { logInWithCode } from "./signup";
import { totpAt, totpStep } from "../../src/lib/auth/totp";

/**
 * Painel administrativo (só no servidor local: no app publicado, a conta de teste não deve
 * virar a primeira administradora).
 */
test.describe("Painel administrativo", () => {
  test.skip(E2E.remote, "Executado só no servidor local de testes.");

  test("conta comum não vê o painel; ativação inicial com o token; métricas, comunicados, flags e auditoria", async ({ page, browser }) => {
    test.setTimeout(180_000);
    const denied = await page.goto("/admin");
    expect(denied?.status()).toBe(404);
    const deniedUsers = await page.goto("/admin/usuarios");
    expect(deniedUsers?.status()).toBe(404);

    await page.goto("/admin/ativar");
    await page.fill("#adm-token", "token-errado-0000000000000000");
    await page.getByRole("button", { name: "Ativar administração" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Token incorreto." })).toBeVisible();
    await page.fill("#adm-token", E2E.adminToken);
    await page.getByRole("button", { name: "Ativar administração" }).click();

    // Verificação em duas etapas obrigatória. Aqui, pela alternativa do aplicativo autenticador: QR code +
    // chave (escondida até a pessoa pedir), código errado recusado, certo ativa. Passkeys: painel-passkeys.spec.ts.
    await page.waitForURL(/\/admin\/seguranca$/);
    await expect(page.getByRole("heading", { name: "Proteja o painel" })).toBeVisible();
    await page.getByRole("link", { name: "Prefiro usar um aplicativo autenticador" }).click();
    await expect(page.getByRole("heading", { name: "Configurar o autenticador" })).toBeVisible();
    await expect(page.getByRole("img", { name: "QR code para o aplicativo autenticador" })).toBeVisible();
    await expect(page.getByText("Não fotografe nem compartilhe esta tela.")).toBeVisible();
    await expect(page.locator("#mfa-secret")).toBeHidden();
    await page.getByText("Não consigo ler: mostrar a chave").click();
    const secret = (await page.locator("#mfa-secret").innerText()).replace(/\s/g, "");
    const code = totpAt(secret, totpStep(Date.now()));
    await page.fill("#mfa-code", code === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Ativar esta chave" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /Código incorreto/ })).toBeVisible();
    await page.fill("#mfa-code", totpAt(secret, totpStep(Date.now())));
    await page.getByRole("button", { name: "Ativar esta chave" }).click();
    await expect(page.getByRole("list", { name: "Códigos de recuperação" }).getByRole("listitem")).toHaveCount(10);
    const recovery = (await page.getByRole("list", { name: "Códigos de recuperação" }).getByRole("listitem").allInnerTexts()).map((c) => c.trim());
    await page.getByRole("button", { name: "Guardei os códigos: ir para o painel" }).click();
    await page.waitForURL(/\/admin$/);
    await expect(page.getByText("Ativos agora", { exact: true }).first()).toBeVisible();

    // Visão geral com indicadores e gráficos interativos (com tabela acessível).
    for (const label of ["Usuários", "Ativos agora", "Ativos hoje (DAU)", "Cadastros em 30 dias"]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText("Pessoas ativas e cadastros por dia", { exact: true })).toBeVisible();
    await expect(page.getByText("Quem volta nas semanas seguintes ao cadastro", { exact: true })).toBeVisible();

    // Comunicado aparece no app e pode ser dispensado.
    await page.goto("/admin/comunicados");
    await page.fill("#an-title", "Aviso de teste");
    await page.fill("#an-body", "Este comunicado foi publicado pelo teste ponta a ponta.");
    await page.getByRole("button", { name: "Publicar comunicado" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText(/Comunicado publicado/)).toBeVisible();
    await page.goto("/hoje");
    const region = page.getByRole("region", { name: "Comunicados" });
    await expect(region.getByText("Aviso de teste")).toBeVisible();
    await serverAction(page, () => region.getByRole("button", { name: "Dispensar" }).click());
    await page.reload();
    await expect(page.getByText("Aviso de teste")).toHaveCount(0);

    // Suporte: a pessoa abre uma solicitação; a equipe responde pelo painel; a resposta chega na central.
    await page.goto("/ajuda/contato");
    await page.fill("#sp-subject", "Dúvida para a equipe");
    await page.fill("#sp-body", "Como faço para importar a ficha do meu personal?");
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await page.waitForURL(/\/ajuda\/solicitacoes\/[0-9a-f-]{36}\?nova=1$/);
    await page.goto("/admin/suporte");
    await page.getByRole("link", { name: /Dúvida para a equipe/ }).click();
    await page.fill("#adm-reply", "Use Treino › Fichas › Importar e confira a revisão antes de salvar.");
    await page.getByRole("button", { name: "Enviar resposta" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText(/Resposta enviada/)).toBeVisible();
    await page.goto("/notificacoes");
    await page.locator("li[data-notification]", { hasText: "A equipe respondeu" }).first().getByRole("link").click();
    await page.waitForURL(/\/ajuda\/solicitacoes\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Use Treino › Fichas › Importar e confira a revisão antes de salvar.")).toBeVisible();
    await expect(page.getByText("Respondida", { exact: true })).toBeVisible();

    // Versões: a página mostra a versão no ar (local: fora da Vercel).
    await page.goto("/admin/versoes");
    await expect(page.getByText(/Versão no ar agora:/)).toBeVisible();

    // Planos e benefícios: a equipe deixa um cupom pronto, mas ninguém resgata (o Premium é só apresentado).
    await page.goto("/admin/planos");
    await expect(page.getByText("Cobrança:", { exact: false })).toBeVisible();
    await expect(page.getByText(/Nesta versão o servidor recusa todos/)).toBeVisible();
    await page.fill("#cp-code", "E2ETESTE");
    await page.fill("#cp-desc", "Cupom do teste ponta a ponta");
    await page.fill("#cp-days", "7");
    await page.getByRole("button", { name: "Criar cupom" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText("Cupom criado (sem cobrança).")).toBeVisible();
    await expect(page.locator("code", { hasText: "E2ETESTE" })).toBeVisible();
    // Vitrine visível por padrão: o painel mostra como ela fica, e as pessoas a veem em Ajustes.
    await expect(page.getByText("Visível", { exact: true })).toBeVisible();
    await page.getByText("Ver como as pessoas veem", { exact: true }).click();
    await expect(page.getByRole("article", { name: "Premium", exact: true }).getByText("Em breve", { exact: true })).toBeVisible();
    const plan = page.locator("#plano");
    await page.goto("/ajustes#plano");
    await expect(plan.getByText("Plano atual: Free", { exact: true })).toBeVisible();
    await expect(plan.getByRole("article")).toHaveCount(2);
    await expect(plan.locator("a, button, input, form")).toHaveCount(0);
    // Esconder: some de Ajustes (a seção e o atalho).
    await page.goto("/admin/planos");
    await page.getByRole("button", { name: "Esconder a vitrine" }).click();
    await expect(page.getByText("Escondida", { exact: true })).toBeVisible();
    await page.goto("/ajustes#plano");
    await expect(page.locator("#seguranca")).toBeAttached();
    await expect(plan).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Seu plano/ })).toHaveCount(0);
    // A mesma opção aparece em Sistema › Funcionalidades; a ativação de testes e cupons está travada, sem botão.
    await page.goto("/admin/sistema");
    const showcaseRow = page.locator("li", { hasText: "Vitrine de planos" });
    await expect(showcaseRow.getByText("Desligado", { exact: true })).toBeVisible();
    const activationRow = page.locator("li", { hasText: "Ativação de testes e cupons" });
    await expect(activationRow.getByText("Travado", { exact: true })).toBeVisible();
    await expect(activationRow.getByRole("button")).toHaveCount(0);
    await showcaseRow.getByRole("button", { name: "Ligar" }).click();
    await expect(showcaseRow.getByText("Ligado", { exact: true })).toBeVisible();
    await page.goto("/ajustes#plano");
    await expect(plan.getByRole("article")).toHaveCount(2);

    // Feature flag: desligar e religar as receitas com IA.
    await page.goto("/admin/sistema");
    await expect(page.getByText("Status dos serviços", { exact: true })).toBeVisible();
    await expect(page.getByText("Banco de dados (Neon)", { exact: true })).toBeVisible();
    // Cotas gratuitas: as oito, com quanto já foi de cada uma, e o que o app faz para poupar.
    const quotas = page.locator("#cotas").locator("..");
    await expect(quotas.getByRole("listitem")).toHaveCount(8);
    await expect(quotas.getByRole("listitem").filter({ hasText: /% do limite|\(\d+%\)/ })).toHaveCount(8);
    await expect(quotas.getByText(/^Economia desligada/)).toBeVisible();
    await expect(quotas.getByText(/pelo menos 10 pessoas ativas por dia/)).toBeVisible();
    const row = page.locator("li", { hasText: "Receitas com IA" });
    await row.getByRole("button", { name: "Desligar" }).click();
    await expect(row.getByText("Desligado", { exact: true })).toBeVisible();
    await row.getByRole("button", { name: "Ligar" }).click();
    await expect(row.getByText("Ligado", { exact: true })).toBeVisible();

    // E-mails: configuração sem a chave, e-mail de teste para o próprio administrador (conta de
    // teste: fica na caixa de saída do servidor) e a lista dos últimos envios sem endereços.
    const emails = page.locator("#emails").locator("..");
    await expect(emails.getByText("Envio pela Brevo", { exact: true })).toBeVisible();
    await expect(emails.getByText("NEXVITA <no-reply@example.com>")).toBeVisible();
    await expect(emails.getByText("e2e-chave-falsa")).toHaveCount(0);
    await emails.getByRole("button", { name: "Enviar e-mail de teste para mim" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText(/E-mail de teste aceito pela Brevo/)).toBeVisible();

    // Gerenciar a própria conta na lista; plano sem cobrança.
    await page.goto(`/admin/usuarios?q=${encodeURIComponent(E2E.person.email)}`);
    await page.getByRole("link", { name: E2E.person.name }).click();
    await expect(page.getByText("Informações da conta", { exact: true })).toBeVisible();
    await expect(page.getByText(/não mostra treinos, refeições, sono/)).toBeVisible();
    // Benefício da equipe: vira Premium sem prazo e volta ao Free.
    await page.getByRole("button", { name: "Mudar para Premium" }).click();
    await expect(page.getByText(/Plano: Premium sem prazo/)).toBeVisible();
    await page.getByRole("button", { name: "Mudar para Free" }).click();
    await expect(page.getByRole("button", { name: "Mudar para Premium" })).toBeVisible();

    // Auditoria registra tudo.
    await page.goto("/admin/auditoria");
    for (const action of ["ativou primeiro admin", "criou comunicado", "respondeu solicitacao", "criou cupom", "desligou funcionalidade", "ligou funcionalidade", "alterou plano", "enviou email teste"]) {
      await expect(page.getByText(action, { exact: true }).first()).toBeVisible();
    }

    // Outro aparelho (sessão nova da mesma conta): o painel pede o código antes de mostrar qualquer dado.
    const other = await browser.newContext({ baseURL: E2E.baseURL, locale: "pt-BR", timezoneId: E2E.timezone, storageState: { cookies: [], origins: [] } });
    const second = await other.newPage();
    // O cadastro acabou de pedir um código para este e-mail: espera o intervalo mínimo entre pedidos (45 s).
    await expect(async () => logInWithCode(second, E2E.person.email)).toPass({ timeout: 90_000, intervals: [5_000] });
    await second.goto("/admin/usuarios");
    await second.waitForURL(/\/admin\/verificar/);
    await expect(second.getByText("Lista de contas")).toHaveCount(0);
    await second.fill("#mfa-code", "000000");
    await second.getByRole("button", { name: "Verificar código" }).click();
    await expect(second.getByRole("alert").filter({ hasText: /Código incorreto ou já usado/ })).toBeVisible();
    await second.fill("#mfa-code", recovery[0]!);
    await second.getByRole("button", { name: "Verificar código" }).click();
    await second.waitForURL(/\/admin$/);
    await expect(second.getByText("Ativos agora", { exact: true }).first()).toBeVisible();
    await second.getByRole("link", { name: "Segurança", exact: true }).click();
    await expect(second.getByText(/Ativo desde/)).toBeVisible();
    await expect(second.getByText(/Restam 9 códigos de recuperação/)).toBeVisible();
    await other.close();
  });
});
