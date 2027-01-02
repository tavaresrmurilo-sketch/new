import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { E2E } from "./env";
import { expect, serverAction, SETTINGS_PATHS, snap, test } from "./fixtures";

/** Envia uma mensagem e espera a resposta do assistente terminar. */
async function ask(page: Page, text: string, timeout = 30_000) {
  const items = page.locator("ol[aria-live] > li");
  const before = await items.count();
  await page.locator("#assistant-input").fill(text);
  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(before + 2, { timeout });
  await expect(page.locator("#assistant-input")).not.toHaveAttribute("placeholder", /^Respondendo/, { timeout: timeout * 2 });
  return items.last();
}

async function chooseTheme(page: Page, label: "Escuro" | "Claro" | "Automático") {
  await page.goto("/ajustes#aparencia");
  const section = page.locator("#aparencia");
  await section.getByText(label, { exact: true }).click();
  await serverAction(page, () => section.getByRole("button", { name: "Salvar aparência" }).click());
}

const bodyBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const liters = async (page: Page) => Number((await page.locator("span.num.text-4xl").first().innerText()).replace(/\./g, "").replace(",", "."));

/** Problemas sérios ou críticos de acessibilidade (WCAG 2.1 A/AA) na tela atual. */
async function a11yProblems(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

test.describe("Etapa 6: aparência", () => {
  test("tema claro vale em todas as telas, fica salvo e o automático segue o aparelho", async ({ page }) => {
    await chooseTheme(page, "Claro");
    for (const path of ["/hoje", "/treino", "/nutricao/agua", "/evolucao/conquistas", "/evolucao/ranking", "/assistente"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "claro");
      expect(await bodyBackground(page)).toBe("rgb(255, 255, 255)");
      await snap(page, `tema-claro${path.replace(/\//g, "-")}`);
    }
    // A cor da barra do navegador acompanha o tema.
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#ffffff");

    await chooseTheme(page, "Automático");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/hoje");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "auto");
    expect(await bodyBackground(page)).toBe("rgb(4, 5, 31)");
    await page.emulateMedia({ colorScheme: "light" });
    expect(await bodyBackground(page)).toBe("rgb(255, 255, 255)");

    await chooseTheme(page, "Escuro");
    await page.goto("/hoje");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "escuro");
    expect(await bodyBackground(page)).toBe("rgb(4, 5, 31)");
  });

  test("acessibilidade: telas do app sem problemas sérios, nos temas escuro e claro", async ({ page }) => {
    test.setTimeout(420_000);
    const pages: string[] = [
      "/hoje",
      "/agenda",
      "/agenda/tarefas",
      "/agenda/rotina",
      "/treino",
      "/treino/fichas",
      "/treino/historico",
      "/treino/exercicios",
      "/treino/evolucao",
      "/treino/importar",
      "/convites",
      "/notificacoes",
      "/nutricao/mes",
      "/ajuda",
      "/ajuda/contato",
      "/nutricao",
      "/nutricao/agua",
      "/nutricao/diario",
      "/nutricao/receitas",
      "/nutricao/geladeira",
      "/nutricao/compras",
      "/evolucao",
      "/evolucao/conquistas",
      "/evolucao/ranking",
      "/evolucao/metas",
      "/evolucao/recordes",
      "/evolucao/diario",
      "/evolucao/relatorio",
      "/recuperacao",
      "/recuperacao/sono",
      "/recuperacao/mobilidade",
      "/assistente",
      ...SETTINGS_PATHS,
      "/ajustes/lembretes",
    ];
    // Telas de detalhe: a primeira receita, ficha e rotina de mobilidade, e o treino ao vivo.
    for (const [list, link] of [
      ["/nutricao/receitas", 'a[href^="/nutricao/receitas/"]'],
      ["/treino/fichas", 'a[href^="/treino/fichas/"]'],
      ["/recuperacao/mobilidade", 'a[href^="/recuperacao/mobilidade/"]'],
    ] as const) {
      await page.goto(list);
      pages.push((await page.locator(link).first().getAttribute("href"))!);
    }
    await page.goto(pages.find((p) => p.startsWith("/treino/fichas/"))!);
    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\//);
    pages.push(new URL(page.url()).pathname);

    const problems: string[] = [];
    for (const theme of ["Escuro", "Claro"] as const) {
      await chooseTheme(page, theme);
      for (const path of pages) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        // Espera as animações de entrada terminarem (no meio de um esmaecimento, o contraste cai).
        await page.waitForTimeout(1_200);
        for (const p of await a11yProblems(page)) problems.push(`[${theme}] ${path}: ${p}`);
      }
    }
    await chooseTheme(page, "Claro");
    // Descarta o treino aberto só para a verificação.
    await page.goto(pages[pages.length - 1]!, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Descartar treino" }).click();
    await page.getByRole("button", { name: "Descartar mesmo?" }).click();
    await page.waitForURL(/\/treino(?!\/sessao)/);
    expect(problems).toEqual([]);
  });

  test("acessibilidade: páginas públicas sem problemas sérios, nos temas escuro e claro", async ({ browser }) => {
    test.setTimeout(180_000);
    const problems: string[] = [];
    for (const theme of ["escuro", "claro"] as const) {
      // Contexto novo, sem a sessão da conta de teste.
      const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
      // Estado vazio explícito: contextos criados no teste herdariam a sessão da conta de teste.
      // "Reduzir movimento": as seções da página inicial aparecem já no estado final (sem a animação de rolagem no meio).
      const context = await browser.newContext({
        baseURL: E2E.baseURL,
        locale: "pt-BR",
        reducedMotion: "reduce",
        storageState: { cookies: [], origins: [] },
        ...(E2E.remote && proxy ? { proxy: { server: proxy } } : {}),
      });
      await context.addCookies([{ name: "p27_tema", value: theme, url: E2E.baseURL }]);
      const page = await context.newPage();
      for (const path of ["/", "/entrar", "/cadastro", "/recuperar-senha", "/privacidade", "/termos"]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        expect(new URL(page.url()).pathname, "a página pública abriu sem sessão").toBe(path);
        for (const p of await a11yProblems(page)) problems.push(`[${theme}] ${path}: ${p}`);
      }
      await context.close();
    }
    expect(problems).toEqual([]);
  });
});

test.describe("Etapa 6: gráfico sem conexão", () => {
  // Sem o service worker, todo download passa pela interceptação abaixo (ele buscaria o arquivo por conta própria).
  test.use({ serviceWorkers: "block" });

  test("o gráfico já vem pronto na página: aparece sem baixar nenhum script e continua legível quando a conexão cai", async ({ page, context }) => {
    // Interceptar os arquivos do próprio servidor só é confiável no servidor local de testes (na produção há a CDN).
    test.skip(E2E.remote, "Simulação só no servidor local de testes.");
    const chart = page.getByRole("img", { name: "Água por dia, em litros" });
    // Conexão que cai logo depois de a página chegar: nenhum script é baixado e o gráfico está lá, com os dias.
    await page.route("**/_next/static/chunks/*.js", (route) => route.abort("internetdisconnected"));
    await page.goto("/nutricao/agua");
    await expect(chart).toBeVisible();
    expect((await chart.boundingBox())!.height).toBeGreaterThan(100);

    // Com a página completa, a queda da conexão não muda nada: os valores continuam ao alcance do toque e do teclado.
    await page.unroute("**/_next/static/chunks/*.js");
    await page.goto("/nutricao/agua");
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await chart.focus();
    await page.keyboard.press("End");
    await expect(page.getByText(/^\d+(,\d+)? L$/).last()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Não foi possível carregar")).toHaveCount(0);
    await context.setOffline(false);
  });
});

test.describe("Etapa 6: uso sem internet", () => {

  test("água registrada offline aparece no total e sincroniza quando a conexão volta", async ({ page, context }) => {
    await page.goto("/nutricao/agua");
    const before = await liters(page);
    const button = page.getByRole("button", { name: /^Registrar \d+ ml .+$/ }).first();
    const ml = Number((await button.innerText()).match(/(\d+) ml/)![1]);

    await context.setOffline(true);
    await expect(page.getByText("Sem conexão. As ações serão reenviadas quando a internet voltar.")).toBeVisible();
    await button.click();
    await expect(page.getByText(/^Sem conexão: registro guardado no aparelho/)).toBeVisible();
    await expect(page.getByText(/L aguardando conexão para sincronizar\.$/)).toBeVisible();
    await expect.poll(() => liters(page)).toBeCloseTo(before + ml / 1000, 2);
    // Ainda dá para registrar de novo sem internet (a tela não trava) e o total não conta em dobro.
    await button.click();
    await expect.poll(() => liters(page)).toBeCloseTo(before + (2 * ml) / 1000, 2);
    await page.waitForTimeout(500);
    expect(await liters(page)).toBeCloseTo(before + (2 * ml) / 1000, 2);
    const queue = await page.evaluate(() => JSON.parse(localStorage.getItem("p27-agua-pendente") ?? "[]") as Array<{ offline?: boolean }>);
    expect(queue).toHaveLength(2);
    expect(queue.every((q) => q.offline)).toBe(true);
    // O copo também inclui a água pendente.
    const pendingTotal = (before + (2 * ml) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    await expect(page.getByRole("img", { name: new RegExp(`^Copo \\d+% cheio: ${pendingTotal} de`) })).toBeVisible();
    await snap(page, "agua-offline");

    await context.setOffline(false);
    await expect(page.getByText("2 registros de água feitos offline foram sincronizados.")).toBeVisible();
    await expect(page.getByText(/L aguardando conexão para sincronizar\.$/)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("p27-agua-pendente"))).toBeNull();
    await page.reload();
    await expect.poll(() => liters(page)).toBeCloseTo(before + (2 * ml) / 1000, 2);
  });
});

test.describe("Etapa 6: treino sem internet", () => {
  test("série marcada sem conexão fica na tela e é enviada sozinha quando a internet volta", async ({ page, context }) => {
    await page.goto("/treino/fichas");
    await page.locator('a[href^="/treino/fichas/"]').first().click();
    await page.waitForURL(/\/treino\/fichas\/[0-9a-f-]{36}/);
    await page.getByRole("button", { name: "Iniciar" }).first().click();
    await page.waitForURL(/\/treino\/sessao\//);
    const row = page.locator('input[id^="load-"]').first().locator("xpath=ancestor::li[1]");
    await serverAction(page, async () => {
      await row.locator('input[id^="load-"]').fill("10");
      await row.locator('input[id^="reps-"]').fill("8");
      await row.locator('input[id^="reps-"]').blur();
    });

    await context.setOffline(true);
    await expect(page.getByText("Sem conexão. As ações serão reenviadas quando a internet voltar.")).toBeVisible();
    await row.getByRole("button", { name: /como feita/ }).click();
    await expect(row.getByRole("button", { name: /Desmarcar série/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("status").filter({ hasText: "Salvo no aparelho" })).toBeVisible();

    // Ao reconectar, o que ficou guardado no aparelho é enviado sozinho; depois de recarregar, a série continua feita.
    const sent = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/api/treino/series") && r.status() === 200, { timeout: 30_000 });
    await context.setOffline(false);
    await sent;
    await expect(page.getByRole("status").filter({ hasText: /^Salvo$/ })).toBeVisible();
    await page.reload();
    await expect(page.locator('button[aria-pressed="true"][aria-label^="Desmarcar"]').first()).toBeVisible();

    // Limpa: descarta o treino de teste.
    await page.getByRole("button", { name: "Descartar treino" }).click();
    await page.getByRole("button", { name: "Descartar mesmo?" }).click();
    await page.waitForURL(/\/treino(?!\/sessao)/);
  });
});

test.describe("Etapa 6: assistente", () => {
  test.skip(E2E.expect.ai, "respostas do modo básico (o servidor testado tem IA configurada)");

  test("guarda uma preferência só depois de confirmar, mostra em Ajustes e permite apagar", async ({ page }) => {
    await page.goto("/assistente");
    const reply = await ask(page, "Lembre que eu prefiro treinar de manhã");
    await expect(reply).toContainText("Eu prefiro treinar de manhã");
    const conversation = page.url();

    // Antes de confirmar, nada foi guardado.
    await page.goto("/ajustes#memoria");
    await expect(page.locator("#memoria").getByText("Nenhuma lembrança guardada.")).toBeVisible();

    await page.goto(conversation);
    const card = page.locator("ol[aria-live] > li").last();
    await serverAction(page, () => card.getByRole("button", { name: "Confirmar" }).click());
    await expect(card.getByText(/^Lembrança guardada/)).toBeVisible();

    const remembered = await ask(page, "O que você lembra sobre mim?");
    await expect(remembered).toContainText("Eu prefiro treinar de manhã");

    await page.goto("/ajustes#memoria");
    const memory = page.locator("#memoria");
    await expect(memory.getByRole("list", { name: "Lembranças do assistente" }).getByText("Eu prefiro treinar de manhã")).toBeVisible();
    await memory.scrollIntoViewIfNeeded();
    await snap(page, "memoria-ajustes");
    const remove = memory.getByRole("button", { name: "Apagar a lembrança: Eu prefiro treinar de manhã" });
    await remove.click();
    await serverAction(page, () => memory.getByRole("button", { name: "Apagar?" }).click());
    await expect(memory.getByText("Nenhuma lembrança guardada.")).toBeVisible();
  });

  test("ditado por voz: o que a pessoa fala vai para a conversa e o assistente explica o exercício", async ({ page }) => {
    // Reconhecimento de fala simulado no navegador de teste (o real depende do microfone).
    await page.addInitScript(() => {
      type Handler = ((e: unknown) => void) | null;
      class FakeRecognition {
        lang = "";
        interimResults = false;
        continuous = false;
        maxAlternatives = 1;
        onresult: Handler = null;
        onerror: Handler = null;
        onend: (() => void) | null = null;
        private ended = false;
        start() {
          const result = (text: string, isFinal: boolean) => Object.assign([{ transcript: text }], { isFinal });
          setTimeout(() => this.onresult?.({ resultIndex: 0, results: [result("Como faço", false)] }), 100);
          setTimeout(() => this.onresult?.({ resultIndex: 0, results: [result("Como faço prancha?", true)] }), 300);
          setTimeout(() => this.finish(), 400);
        }
        stop() {
          this.finish();
        }
        private finish() {
          if (this.ended) return;
          this.ended = true;
          this.onend?.();
        }
      }
      Object.assign(window, { webkitSpeechRecognition: FakeRecognition, SpeechRecognition: FakeRecognition });
    });
    await page.goto("/assistente");
    const items = page.locator("ol[aria-live] > li");
    await page.getByRole("button", { name: "Falar com o assistente" }).click();
    await expect(items).toHaveCount(2, { timeout: 30_000 });
    await expect(items.first()).toHaveText("Como faço prancha?");
    await expect(items.last()).toContainText("Prancha", { timeout: 30_000 });
    await expect(items.last()).toContainText("Como fazer:");
    await expect(items.last().getByRole("link", { name: "Treino › Exercícios" })).toHaveAttribute("href", "/treino/exercicios");
    await snap(page, "assistente-voz-exercicio");
  });

  test("monta ficha de treino com confirmação; integrações nativas aparecem com o status real", async ({ page }) => {
    await page.goto("/assistente");
    const reply = await ask(page, "Monte uma ficha de treino para mim");
    await expect(reply).toContainText("o plano recomendado é");
    await expect(reply.getByRole("button", { name: "Confirmar" })).toBeVisible();
    // Cancela: as fichas da conta de teste são usadas por outros testes.
    await serverAction(page, () => reply.getByRole("button", { name: "Cancelar" }).click());
    await expect(reply.getByText("Cancelado")).toBeVisible();

    await page.goto("/ajustes#outras-integracoes");
    const block = page.locator("#outras-integracoes");
    await expect(block.getByText("Requer app nativo")).toHaveCount(4);
    await expect(block.getByText("Disponível", { exact: true })).toHaveCount(1);
    await expect(block.getByText("Apple Saúde (iPhone)")).toBeVisible();
    await expect(block.getByText("Health Connect (Android)")).toBeVisible();
  });
});
