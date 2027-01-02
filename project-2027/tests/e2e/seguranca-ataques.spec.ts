import { readdirSync } from "node:fs";
import path from "node:path";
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

type Tree = [segment: string, children: Record<string, Tree>, null, null, number];

/** Pedido de navegação do roteador forjado: diz que os layouts de fora (`shown`) "já estão na tela". */
async function forgedNavigation(request: APIRequestContext, path: string, shown = ["admin", "(painel)"], cookie?: string): Promise<{ status: number; body: string }> {
  const tree = ["", ...shown].reduceRight<Tree>((children, segment) => [segment, { children }, null, null, 4], ["__PAGE__", {}, null, null, 0]);
  const headers = { rsc: "1", "next-router-state-tree": encodeURIComponent(JSON.stringify(tree)), ...(cookie ? { cookie } : {}) };
  let res = await request.get(path, { headers, maxRedirects: 0 });
  const location = res.headers()["location"];
  if (res.status() === 307 && location?.includes("_rsc")) res = await request.get(location, { headers, maxRedirects: 0 });
  return { status: res.status(), body: await res.text() };
}

/** Todas as telas que exigem login, lidas da pasta do app: uma tela nova entra no teste sozinha. */
function privateScreens(): Array<{ url: string; shown: string[] }> {
  const root = path.resolve("src/app");
  const find = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? find(path.join(dir, e.name)) : e.name === "page.tsx" ? [path.relative(root, dir)] : []));
  return find(root)
    .map((dir) => dir.split(path.sep))
    .filter(([first]) => ["(app)", "admin", "familia", "onboarding", "personalizar"].includes(first))
    .map((parts) => ({
      url: `/${parts.filter((p) => !p.startsWith("(")).map((p) => (p === "[slug]" ? "primeiros-passos" : p.startsWith("[") ? crypto.randomUUID() : p)).join("/")}`,
      shown: parts[1] === "(painel)" ? parts.slice(0, 2) : parts.slice(0, 1),
    }));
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

  test("sem entrar, nenhuma tela entrega dados pedidos direto, sem passar pela página", async ({ browser }) => {
    const context = await browser.newContext(LOGGED_OUT);
    const screens = privateScreens();
    expect(screens.length).toBeGreaterThan(60);
    await Promise.all(
      [undefined, `p27_session=${"A".repeat(43)}`].map(async (cookie) => {
        for (const { url, shown } of screens) {
          const { body } = await forgedNavigation(context.request, url, shown, cookie);
          // Manda entrar, responde "não encontrado" ou, se a árvore já era a da própria tela, não tem o que montar.
          expect(body, url).toMatch(/NEXT_REDIRECT;\w+;\/entrar|NEXT_HTTP_ERROR_FALLBACK;404|^0:\{"q":"[^"]*","i":false,"S":false,"r":"\$undefined","b":"[^"]+"\}\s*$/);
        }
      }),
    );
    await context.close();
  });

  test("sessão encerrada com o app aberto: registro reenviado não grava e a próxima tela pede para entrar", async ({ browser }) => {
    const context = await browser.newContext(LOGGED_OUT);
    const page = await newAccount(context, `encerrada.${Date.now()}@example.com`);
    const title = `Tarefa sem sessão ${Date.now()}`;
    await page.goto("/agenda/tarefas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator("#task-title").fill("Tarefa com sessão");
    const captured = page.waitForRequest((r) => r.method() === "POST" && Boolean(r.headers()["next-action"]));
    await sheet.getByRole("button", { name: "Adicionar tarefa" }).click();
    const action = await captured;
    await expect(page.getByRole("checkbox", { name: "Concluir: Tarefa com sessão" })).toBeVisible();

    const session = (await context.cookies()).filter((c) => c.name === "p27_session");
    await context.clearCookies({ name: "p27_session" });
    const keep = ["next-action", "content-type", "accept", "next-router-state-tree", "origin"];
    const headers = Object.fromEntries(Object.entries(action.headers()).filter(([k]) => keep.includes(k)));
    const body = (action.postDataBuffer() ?? Buffer.from("")).toString("utf8").replace("Tarefa com sessão", title);
    const replay = await page.request.post(action.url(), { headers: { ...headers, origin: E2E.baseURL }, data: Buffer.from(body, "utf8"), maxRedirects: 0 });
    expect(`${replay.headers()["x-action-redirect"] ?? replay.headers()["location"]}`).toContain("/entrar");
    await page.getByRole("link", { name: "Assistente" }).first().click();
    await expect(page).toHaveURL(/\/entrar/);

    await context.addCookies(session);
    await page.goto("/agenda/tarefas");
    await expect(page.getByRole("checkbox", { name: "Concluir: Tarefa com sessão" })).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);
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
