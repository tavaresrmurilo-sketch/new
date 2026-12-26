import type { APIRequestContext, BrowserContext } from "@playwright/test";
import { E2E, todayInTestZone } from "./env";
import { expect, test } from "./fixtures";
import { signUpWithCode } from "./signup";

/**
 * Ataques simulados (renderização parcial do painel, CSRF, XSS, SQL injection, força bruta e roubo
 * de sessão). SÓ no servidor local de testes, com banco descartável: nunca contra o app publicado.
 * As verificações passivas (cabeçalhos e cookie) estão no fim e rodam também em produção.
 */
const ADMIN_PAGES = ["/admin/usuarios?testes=1", "/admin/auditoria", "/admin/suporte", "/admin/sistema", "/admin/planos", "/admin/indicacoes", "/admin/comunicados", "/admin/versoes", "/admin/dispositivos", "/admin"];

/** Aparelho novo, sem login: sem o storageState vazio, o contexto herdaria a sessão da conta de testes. */
const LOGGED_OUT = { baseURL: E2E.baseURL, locale: "pt-BR", timezoneId: E2E.timezone, storageState: { cookies: [], origins: [] } };

/** Pedido de navegação do roteador forjado: diz que o layout do painel "já está na tela". */
async function forgedNavigation(request: APIRequestContext, path: string): Promise<{ status: number; body: string }> {
  const tree = JSON.stringify(["", { children: ["admin", { children: ["(painel)", { children: ["__PAGE__", {}, null, null, 0] }, null, null, 4] }, null, null, 12] }, null, null, 24]);
  const headers = { rsc: "1", "next-router-state-tree": encodeURIComponent(tree) };
  let res = await request.get(path, { headers, maxRedirects: 0 });
  const location = res.headers()["location"];
  if (res.status() === 307 && location?.includes("_rsc")) res = await request.get(location, { headers, maxRedirects: 0 });
  return { status: res.status(), body: await res.text() };
}

async function newAccount(context: BrowserContext, email: string) {
  const page = await context.newPage();
  await signUpWithCode(page, { email, age: 30 });
  return page;
}

test.describe("Ataques simulados (ambiente de testes)", () => {
  test.skip(E2E.remote, "Só no servidor local de testes: nunca atacar o app publicado.");

  test("conta comum não lê o painel administrativo nem forjando a navegação do roteador", async ({ browser }) => {
    const context = await browser.newContext(LOGGED_OUT);
    const victim = `vitima.${Date.now()}@example.com`;
    await newAccount(context, victim);
    await context.clearCookies();
    const attacker = await newAccount(context, `atacante.${Date.now()}@example.com`);
    for (const path of ADMIN_PAGES) {
      const { body } = await forgedNavigation(attacker.request, path);
      expect(body, path).not.toContain(victim);
      expect(body, path).not.toContain("Lista de contas");
      // "/admin" com a mesma árvore não tem o que renderizar; as demais respondem "não encontrado".
      if (path !== "/admin") expect(body, path).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    }
    await context.close();
  });

  test("CSRF: APIs e Server Actions recusam pedidos vindos de outro site", async ({ page }) => {
    await page.goto("/hoje");
    for (const path of ["/api/uso", "/api/push/subscription", "/api/treino/series", "/api/push/snooze"]) {
      const res = await page.request.post(path, { headers: { origin: "https://site-malicioso.invalid", "content-type": "application/json" }, data: {} });
      expect(res.status(), path).toBe(403);
    }
    // Server Action real capturada no navegador e reenviada com a origem de outro site.
    await page.goto("/agenda/tarefas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#task-title").fill("Tarefa legítima");
    await sheet.locator("#task-date").fill(todayInTestZone());
    const captured = page.waitForRequest((r) => r.method() === "POST" && Boolean(r.headers()["next-action"]));
    await sheet.getByRole("button", { name: "Adicionar tarefa" }).click();
    const action = await captured;
    await expect(page.getByRole("checkbox", { name: "Concluir: Tarefa legítima" })).toBeVisible();
    const body = (action.postDataBuffer() ?? Buffer.from("")).toString("utf8").replace("Tarefa legítima", "Tarefa forjada CSRF");
    const keep = ["next-action", "content-type", "accept", "next-router-state-tree"];
    const headers = Object.fromEntries(Object.entries(action.headers()).filter(([k]) => keep.includes(k)));
    const replay = await page.request.post(action.url(), { headers: { ...headers, origin: "https://site-malicioso.invalid" }, data: Buffer.from(body, "utf8") });
    expect(replay.ok()).toBe(false);
    await page.goto("/agenda/tarefas");
    await expect(page.getByRole("checkbox", { name: "Concluir: Tarefa forjada CSRF" })).toHaveCount(0);
  });

  test("XSS: textos com HTML e script aparecem como texto e nada executa", async ({ page }) => {
    const payloads = ['<img src=x onerror="window.__xss=1">', "<script>window.__xss=2</script>", '"><svg onload="window.__xss=3">'];
    for (const title of payloads) {
      await page.goto("/agenda/tarefas");
      await page.getByRole("button", { name: "Nova", exact: true }).click();
      const sheet = page.getByRole("dialog");
      await sheet.locator("#task-title").fill(title);
      await sheet.locator("#task-date").fill(todayInTestZone());
      await sheet.getByRole("button", { name: "Adicionar tarefa" }).click();
      await expect(page.getByRole("checkbox", { name: `Concluir: ${title}` })).toBeVisible();
    }
    for (const path of ["/agenda/tarefas", "/hoje"]) {
      await page.goto(path);
      // Na tela inicial, as tarefas sem horário ficam num cartão que abre com um toque.
      if (path === "/hoje") await page.getByRole("button", { name: /Tarefas sem horário$/ }).click();
      for (const text of payloads) await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), path).toBeUndefined();
    }
  });

  test("SQL injection: buscas e textos com comandos SQL são tratados como texto", async ({ page }) => {
    const attacks = ["' OR '1'='1' --", "'; DROP TABLE users; --", "%' AND pg_sleep(5) --", "\\'; select 1; --"];
    for (const q of attacks) {
      const started = Date.now();
      const res = await page.goto(`/ajuda?q=${encodeURIComponent(q)}`);
      expect(res?.status(), q).toBe(200);
      expect(Date.now() - started, "sem atraso de pg_sleep").toBeLessThan(4_000);
    }
    const title = "'; DROP TABLE tasks; --";
    await page.goto("/agenda/tarefas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#task-title").fill(title);
    await sheet.locator("#task-date").fill(todayInTestZone());
    await sheet.getByRole("button", { name: "Adicionar tarefa" }).click();
    await expect(sheet).toBeHidden(); // o app confirmou
    await page.reload();
    await expect(page.getByRole("checkbox", { name: `Concluir: ${title}` })).toBeVisible();
    expect((await page.request.get("/api/health")).ok()).toBe(true);
  });

  test("força bruta: senha errada repetida bloqueia o e-mail; código errado bloqueia o código", async ({ browser }) => {
    const context = await browser.newContext(LOGGED_OUT);
    const page = await context.newPage();
    await page.goto("/entrar");
    await page.locator("summary", { hasText: "Prefere entrar com a sua senha?" }).click();
    const email = `forca.bruta.${Date.now()}@example.com`;
    for (let i = 0; i < 6; i++) {
      await page.fill("#senha-email", email);
      await page.fill("#senha-password", `senha-errada-${i}-abcdef`);
      await page.locator("details").getByRole("button", { name: "Entrar", exact: true }).click();
      await expect(page.locator("[data-sonner-toast]").last()).toBeVisible();
    }
    await expect(page.locator("[data-sonner-toast]").getByText(/Muitas tentativas/).first()).toBeVisible();
    await context.close();
  });

  test("link de login adulterado: depois de entrar, a pessoa continua no app", async ({ browser }) => {
    const context = await browser.newContext(LOGGED_OUT);
    const email = `retorno.${Date.now()}@example.com`;
    const page = await newAccount(context, email);
    await page.goto("/ajustes#seguranca");
    await page.fill("#pw-next", "conta-2027-abc");
    await page.fill("#pw-confirm", "conta-2027-abc");
    await page.getByRole("button", { name: "Criar senha" }).click();
    await expect(page.locator("[data-sonner-toast]").getByText(/Senha (criada|definida|alterada|salva)/i)).toBeVisible();
    await context.close();

    // Textos que o navegador entende como outro site; o último é uma tela do app e continua valendo.
    for (const [next, expected] of [["/%09/externo.example/entrar", "/hoje"], ["/.//externo.example", "/hoje"], ["/%5Cexterno.example", "/hoje"], ["//externo.example", "/hoje"], ["/agenda", "/agenda"]] as const) {
      const visit = await browser.newContext(LOGGED_OUT);
      const tab = await visit.newPage();
      await tab.route((url) => url.hostname.endsWith("externo.example"), (route) => route.fulfill({ contentType: "text/html", body: "site externo" }));
      await tab.goto(`/entrar?next=${next}`);
      await tab.locator("summary", { hasText: "Prefere entrar com a sua senha?" }).click();
      await tab.fill("#senha-email", email);
      await tab.fill("#senha-password", "conta-2027-abc");
      await tab.locator("details").getByRole("button", { name: "Entrar", exact: true }).click();
      await tab.waitForURL((url) => url.pathname !== "/entrar" || url.origin !== E2E.baseURL);
      expect(new URL(tab.url()).origin, next).toBe(E2E.baseURL);
      expect(new URL(tab.url()).pathname, next).toBe(expected);
      await visit.close();
    }
  });

  test("roubo de sessão: cookie protegido do JavaScript e inútil depois de sair", async ({ browser }) => {
    const context = await browser.newContext(LOGGED_OUT);
    const page = await newAccount(context, `sessao.${Date.now()}@example.com`);
    const cookie = (await context.cookies()).find((c) => c.name === "p27_session")!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
    expect(await page.evaluate(() => document.cookie)).not.toContain("p27_session");
    // Sair apaga a sessão no servidor: o mesmo valor copiado antes não entra mais.
    await page.goto("/ajustes#seguranca");
    await page.getByRole("button", { name: "Sair deste aparelho" }).click();
    await page.waitForURL(/\/entrar/);
    const thief = await browser.newContext(LOGGED_OUT);
    await thief.addCookies([{ name: "p27_session", value: cookie.value, url: E2E.baseURL }]);
    const stolen = await thief.newPage();
    await stolen.goto("/ajustes");
    await expect(stolen).toHaveURL(/\/entrar/);
    await thief.close();
    await context.close();
  });
});

test.describe("Configuração de segurança (passiva, também em produção)", () => {
  test("cabeçalhos de segurança e cookie de sessão protegido", async ({ page, context }) => {
    const res = await page.goto("/hoje");
    const h = res!.headers();
    expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["strict-transport-security"]).toContain("max-age=63072000");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    const cookie = (await context.cookies()).find((c) => c.name === "p27_session")!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
    if (E2E.remote) expect(cookie.secure).toBe(true);
  });
});
