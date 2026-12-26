import type { BrowserContext, Page, Request } from "@playwright/test";
import { expect, serverAction, test } from "./fixtures";

/** Telas que o app guarda no aparelho para a próxima abertura. */
const kept = (page: Page) =>
  page.evaluate(async () => ((await caches.has("p27-abertura")) ? (await (await caches.open("p27-abertura")).keys()).map((k) => new URL(k.url).pathname).filter((p) => p.endsWith(".html")).sort() : []));

/** Abre o app como quem toca no ícone: numa janela nova, sem outra à vista. Anota cada página que aparece nela. */
async function launch(context: BrowserContext, path: string): Promise<{ page: Page; seen: () => Promise<string[]> }> {
  await Promise.all(context.pages().map((p) => p.close()));
  const page = await context.newPage();
  await page.addInitScript(() => {
    // Assim que o corpo existe: com o servidor rápido, a estrutura dá lugar à tela antes de terminar de carregar.
    const watch = new MutationObserver(() => {
      if (!document.body) return;
      watch.disconnect();
      const seen = JSON.parse(sessionStorage.getItem("teste-paginas") ?? "[]") as string[];
      seen.push(document.body.hasAttribute("data-abertura") ? "estrutura" : "tela");
      sessionStorage.setItem("teste-paginas", JSON.stringify(seen));
    });
    watch.observe(document, { childList: true, subtree: true });
  });
  await page.goto(path, { waitUntil: "commit" });
  return { page, seen: () => page.evaluate(() => JSON.parse(sessionStorage.getItem("teste-paginas") ?? "[]") as string[]) };
}

/** Pedidos de telas do app feitos por dentro (sem recarregar a página). */
function screenRequests(page: Page) {
  const asked: string[] = [];
  const done = new Set<string>();
  const isScreen = (r: Request) => Boolean(r.headers()["rsc"]) && !r.headers()["next-router-prefetch"];
  page.on("request", (r) => isScreen(r) && asked.push(new URL(r.url()).pathname));
  page.on("requestfinished", (r) => isScreen(r) && done.add(new URL(r.url()).pathname));
  return { asked, done };
}

const tab = (page: Page, name: string) => page.locator('nav[aria-label="Principal"]').getByRole("link", { name, exact: true }).locator("visible=true");

test.describe("Abertura do app", () => {
  test("da segunda vez em diante, a estrutura aparece na hora e a tela de verdade entra no lugar", async ({ page, context }) => {
    await page.goto("/treino");
    await page.evaluate(() => navigator.serviceWorker.ready);
    // A tela Hoje fica guardada junto: é ela que o ícone do app abre.
    await expect.poll(() => kept(page)).toEqual(["/abertura/hoje.html", "/abertura/treino.html"]);

    const app = await launch(context, "/hoje");
    const real = app.page.getByRole("region", { name: "Água", exact: true });
    await expect(real).toBeVisible();
    expect(await app.seen()).toEqual(["estrutura", "tela"]);
    // A tela que ficou tem a política de segurança do servidor, com o código próprio desta resposta.
    const policy = await app.page.evaluate(() => document.querySelector("script[nonce]")?.outerHTML.length ?? 0);
    expect(policy).toBeGreaterThan(0);
    await expect(app.page.getByRole("status", { name: "Carregando" })).toHaveCount(0);

    // Pelo endereço do site, vai direto para Hoje, também com a estrutura.
    const root = await launch(context, "/");
    await expect(root.page.getByRole("region", { name: "Água", exact: true })).toBeVisible();
    expect(new URL(root.page.url()).pathname).toBe("/hoje");
    expect(await root.seen()).toEqual(["estrutura", "tela"]);

    // Uma tela dentro de uma seção já visitada abre do mesmo jeito; o endereço é o pedido.
    const inside = await launch(context, "/treino/historico");
    await expect(inside.page.getByRole("heading", { level: 1, name: "Histórico" })).toBeVisible();
    expect(await inside.seen()).toEqual(["estrutura", "tela"]);
    expect(new URL(inside.page.url()).pathname).toBe("/treino/historico");
  });

  test("a estrutura guardada segue a aparência escolhida e não tem nenhum dado da pessoa", async ({ page }) => {
    await page.goto("/hoje");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => kept(page)).toContain("/abertura/hoje.html");
    const html = await page.evaluate(async () => (await (await caches.open("p27-abertura")).match("/abertura/hoje.html"))!.text());
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(html).toContain(`data-theme="${theme}"`);
    expect(html).not.toMatch(/Alex|example\.com|Boa (tarde|noite)|Bom dia/);
    // Nenhuma resposta do servidor com dados fica guardada no aparelho: só arquivos do app e a estrutura.
    const stored = await page.evaluate(async () => {
      const out: string[] = [];
      for (const name of await caches.keys()) for (const k of await (await caches.open(name)).keys()) out.push(new URL(k.url).pathname);
      return out;
    });
    expect(stored.filter((p) => !/^\/(_next\/static|icons|fonts|abertura)\/|^\/offline\.html$/.test(p))).toEqual([]);
  });

  test("sessão vencida: a estrutura dá lugar à tela de entrar, que apaga o que estava guardado", async ({ page, context }) => {
    await page.goto("/hoje");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => kept(page)).toContain("/abertura/hoje.html");
    const [session] = (await context.cookies()).filter((c) => c.name === "p27_session");
    try {
      // Sem o cookie, quem responde é a porta de entrada; com um cookie que não vale mais, é a própria tela.
      for (const value of [null, "sessao-que-nao-existe-mais"]) {
        await context.clearCookies({ name: "p27_session" });
        if (value) await context.addCookies([{ ...session!, value }]);
        const app = await launch(context, "/hoje");
        await expect(app.page).toHaveURL(/\/entrar/);
        await expect(app.page.getByRole("heading", { name: "Bem-vindo de volta" })).toBeVisible();
        await expect.poll(() => kept(app.page)).toEqual([]);
        // Para a segunda volta, a estrutura precisa estar guardada de novo.
        await context.addCookies([session!]);
        const again = await launch(context, "/hoje");
        await expect.poll(() => kept(again.page)).toContain("/abertura/hoje.html");
      }
    } finally {
      // Os próximos testes partem desta sessão.
      await context.addCookies([session!]);
    }
  });

  test("abrir o endereço do site com a conta conectada leva a Hoje já na porta de entrada", async ({ page }) => {
    const res = await page.request.get("/", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers()["location"]!, "http://x").pathname).toBe("/hoje");
  });
});

test.describe("Troca de telas", () => {
  test("as abas mais usadas ficam prontas: o toque não espera o servidor", async ({ page }) => {
    const screens = screenRequests(page);
    await page.goto("/hoje");
    await expect.poll(() => [...screens.done].sort(), { timeout: 20_000 }).toEqual(["/agenda", "/nutricao", "/treino"]);
    // Uma vez cada, sem repetir enquanto nada muda.
    await page.waitForTimeout(1_500);
    expect(screens.asked.toSorted()).toEqual(["/agenda", "/nutricao", "/treino"]);

    screens.asked.length = 0;
    await tab(page, "Treino").click();
    await expect(page.getByRole("heading", { level: 1, name: "Treino" })).toBeVisible();
    await expect(page).toHaveURL(/\/treino$/);
    await tab(page, "Nutrição").click();
    await expect(page.getByRole("heading", { level: 1, name: "Alimentação" })).toBeVisible();
    expect(screens.asked).toEqual([]);
  });

  test("um registro descarta o que estava pronto: a outra aba já mostra o valor novo", async ({ page }) => {
    const screens = screenRequests(page);
    await page.goto("/nutricao");
    const total = page.locator(".rounded-card", { hasText: "Hidratação" }).locator("span.num.text-4xl").first();
    const read = async () => Number((await total.innerText()).replace(",", "."));
    const before = await read();
    await tab(page, "Hoje").click();
    const water = page.getByRole("region", { name: "Água", exact: true });
    await expect(water).toBeVisible();
    await expect.poll(() => screens.done.has("/nutricao") || screens.done.has("/treino"), { timeout: 20_000 }).toBe(true);

    const add = water.getByRole("button", { name: /^Registrar \d+ ml de água/ });
    const ml = Number((await add.getAttribute("aria-label"))!.match(/(\d+) ml/)![1]);
    await serverAction(page, () => add.click());
    await tab(page, "Nutrição").click();
    await expect(page.getByRole("heading", { level: 1, name: "Alimentação" })).toBeVisible();
    await expect.poll(read).toBeCloseTo(before + ml / 1000, 2);
  });

  test("conexão lenta: a aba acende no toque e a estrutura da próxima tela aparece com o título dela", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "4g" } }));
    const screens = screenRequests(page);
    await page.goto("/hoje");
    // Com a economia de dados ligada, nada é carregado sem a pessoa pedir.
    await page.waitForTimeout(3_000);
    expect(screens.asked).toEqual([]);

    let release!: () => void;
    const arrived = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/treino?_rsc=*", async (route) => {
      await arrived;
      await route.continue();
    });
    const link = tab(page, "Treino");
    const idle = await link.evaluate((el) => getComputedStyle(el).color);
    await link.click();
    await expect.poll(() => link.evaluate((el) => getComputedStyle(el).color)).not.toBe(idle);
    await expect(page.getByRole("heading", { level: 1, name: "Treino" })).toBeVisible();
    await expect(page.getByRole("status", { name: "Carregando" })).toBeVisible();
    await expect(page).toHaveURL(/\/hoje$/);
    release();
    await expect(page.getByRole("status", { name: "Carregando" })).toHaveCount(0);
    await expect(page.getByText("Esta semana").first()).toBeVisible();
    await expect(page).toHaveURL(/\/treino$/);
  });

  test("aparelho lento: rolar a tela antes de o app acordar não é desfeito", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const scrollEarly = () => {
        const section = document.getElementById("seguranca");
        if (!section?.offsetHeight || document.documentElement.scrollHeight < innerHeight + 60) return requestAnimationFrame(scrollEarly);
        document.documentElement.dataset.rolouAntes = String(section.className.includes("target:block"));
        scrollTo(0, 60);
      };
      requestAnimationFrame(scrollEarly);
    });
    await page.goto("/ajustes#seguranca");
    // Até acordar, quem mostra a seção do endereço é o CSS; depois, o próprio app.
    await expect(page.locator("#seguranca")).not.toHaveClass(/target:block/);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [document.documentElement.dataset.rolouAntes, scrollY])).toEqual(["true", 60]);
  });
});
