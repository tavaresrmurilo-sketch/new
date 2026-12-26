import type { Page } from "@playwright/test";
import { E2E } from "./env";
import { expect, serverAction, SETTINGS_PATHS, test } from "./fixtures";

/**
 * iPhone 13 Pro Max emulado no Chromium: tela de 428 pt de largura (viewport do Safari: 428 × 746),
 * densidade 3x, toque e user agent do Safari do iPhone. O entalhe e a barra de início usam as áreas
 * seguras reais do aparelho (47 pt no topo e 34 pt embaixo). A instalação de verdade (Safari →
 * Compartilhar → Adicionar à Tela de Início) só dá para fazer no aparelho; aqui conferimos tudo o
 * que o Safari lê para instalar e o que muda no iPhone.
 */
const SAFE_AREA = { top: 47, bottom: 34 };

async function emulateNotch(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = cdp.send.bind(cdp) as (method: string, params: object) => Promise<unknown>;
  await send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: SAFE_AREA.top, topMax: SAFE_AREA.top, bottom: SAFE_AREA.bottom, bottomMax: SAFE_AREA.bottom, left: 0, leftMax: 0, right: 0, rightMax: 0 },
  });
}

/** Simula o app aberto pela Tela de Início, ainda sem decisão sobre as notificações (como no 1º uso). */
async function emulateHomeScreenApp(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });
    Object.defineProperty(Notification, "permission", { get: () => "default", configurable: true });
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (descriptor: PermissionDescriptor) =>
      descriptor.name === "notifications"
        ? Promise.resolve({ state: "prompt", addEventListener() {}, removeEventListener() {} } as unknown as PermissionStatus)
        : query(descriptor);
  });
}

/** Campos de texto com fonte menor que 16 px fazem o Safari do iPhone dar zoom ao tocar. */
async function smallFields(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("input, textarea, select")]
      .filter((el) => {
        const type = (el.getAttribute("type") ?? "text").toLowerCase();
        if (["hidden", "checkbox", "radio", "range", "file", "submit", "button", "color"].includes(type)) return false;
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && parseFloat(getComputedStyle(el).fontSize) < 16;
      })
      .map((el) => `${el.tagName.toLowerCase()}#${el.id || el.getAttribute("name") || el.getAttribute("aria-label") || "?"} (${getComputedStyle(el).fontSize})`),
  );
}

test.describe("iPhone 13 Pro Max", () => {
  test("Safari encontra tudo para instalar o app na Tela de Início", async ({ page }) => {
    await page.goto("/hoje");
    expect(await page.evaluate(() => navigator.userAgent)).toMatch(/iPhone.*Safari/);
    expect(page.viewportSize()).toEqual({ width: 428, height: 746 });

    const head = await page.evaluate(() => {
      const meta = (name: string) => document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ?? "";
      return {
        webAppCapable: meta("mobile-web-app-capable") || meta("apple-mobile-web-app-capable"),
        title: meta("apple-mobile-web-app-title"),
        statusBar: meta("apple-mobile-web-app-status-bar-style"),
        viewport: meta("viewport"),
        manifest: document.querySelector('link[rel="manifest"]')?.getAttribute("href") ?? "",
        touchIcon: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href") ?? "",
      };
    });
    expect(head.webAppCapable).toBe("yes");
    expect(head.title).toBe("PROJECT 2027");
    // Fundo branco: o relógio do iPhone fica escuro, sobre a barra branca.
    expect(head.statusBar).toBe("default");
    expect(head.viewport).toContain("viewport-fit=cover");
    // O zoom com os dedos continua permitido (acessibilidade).
    expect(head.viewport).not.toMatch(/user-scalable=(no|0)|maximum-scale=1(\.0)?(,|$)/);

    // Ícone da Tela de Início: PNG de 180 × 180.
    const icon = await page.request.get(head.touchIcon);
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-type"]).toContain("image/png");
    const png = await icon.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);

    // Imagem de lançamento: a que o iPhone mostra entre o toque no ícone e a primeira tela, no tamanho deste aparelho.
    const launch = await page.evaluate(() => ({
      app: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute("content"),
      images: [...document.querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-startup-image"]')].filter((l) => matchMedia(l.media).matches).map((l) => l.getAttribute("href")!),
    }));
    expect(launch.app).toBe("yes");
    expect(launch.images).toEqual(["/icons/splash/1284x2778-claro.png"]);
    expect((await page.request.get(launch.images[0]!)).headers()["content-type"]).toContain("image/png");

    // Manifesto: abre como app (sem a barra do Safari), começando no painel do dia.
    const manifest = await (await page.request.get(head.manifest)).json();
    expect(manifest).toMatchObject({ display: "standalone", start_url: "/hoje", scope: "/", name: "PROJECT 2027" });

    // Service worker ativo: necessário para as notificações e para a tela sem conexão.
    expect(await page.evaluate(async () => Boolean((await navigator.serviceWorker.ready).active))).toBe(true);
  });

  test("telas cabem na largura e respeitam o entalhe e a barra de início", async ({ page }) => {
    await emulateNotch(page);
    const paths = ["/hoje", "/agenda", "/agenda/tarefas", "/treino", "/treino/fichas", "/nutricao", "/nutricao/receitas", "/evolucao", "/recuperacao", "/assistente", ...SETTINGS_PATHS];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      const m = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        // O menu inferior (a barra lateral, do computador, fica oculta no celular).
        const nav = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Principal"]')].find((el) => el.getBoundingClientRect().height > 0)!;
        // Elementos mais largos que a tela do iPhone (o navegador "afasta" o zoom e o menu sai do lugar).
        const wide = [...document.querySelectorAll<HTMLElement>("body *")]
          .filter((el) => el.getBoundingClientRect().right > 429 && getComputedStyle(el).position !== "fixed")
          .slice(0, 4)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} (${Math.round(el.getBoundingClientRect().right)})`);
        return {
          layoutWidth: window.innerWidth,
          wide,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          mainPaddingTop: parseFloat(getComputedStyle(main).paddingTop),
          navPaddingBottom: parseFloat(getComputedStyle(nav).paddingBottom),
          navBottom: Math.round(nav.getBoundingClientRect().bottom),
          smallestTarget: Math.min(...[...nav.querySelectorAll("a, button")].map((el) => Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height))),
        };
      });
      expect(m.layoutWidth, `página mais larga que a tela em ${path}: ${m.wide.join(", ")}`).toBe(428);
      expect(m.overflow, `rolagem lateral em ${path}`).toBeLessThanOrEqual(0);
      // Abaixo da barra de status, com a folga da referência visual: 22 de 941 unidades, 10 px nesta largura.
      expect(m.mainPaddingTop, `conteúdo encostado na barra de status em ${path}`).toBeGreaterThanOrEqual(SAFE_AREA.top + 10);
      expect(m.navPaddingBottom, `menu sob a barra de início em ${path}`).toBe(SAFE_AREA.bottom);
      expect(m.navBottom).toBe(746);
      expect(m.smallestTarget, `botões do menu menores que 44 pt em ${path}`).toBeGreaterThanOrEqual(44);
    }

    // Painéis de formulário: o botão final fica acima da barra de início.
    await page.goto("/agenda/tarefas");
    await page.getByRole("button", { name: "Nova", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("button", { name: "Adicionar tarefa" })).toBeVisible();
    const bodyPadding = await sheet.locator("form").first().evaluate((form) => parseFloat(getComputedStyle(form.parentElement!).paddingBottom));
    expect(bodyPadding).toBeGreaterThanOrEqual(SAFE_AREA.bottom + 16);
  });

  test("toda tela nova começa no topo, com a marca à vista; voltar mantém o ponto da leitura", async ({ page }) => {
    const menu = page.getByRole("navigation", { name: "Principal" });
    const position = () => page.evaluate(() => Math.round(window.scrollY));
    const scroll = (top: number) => page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
    await page.goto("/hoje");
    await expect(page.getByTestId("perfil")).toBeVisible();
    // Rolagens pequenas são as que o navegador deixaria como estão, cortando o alto da tela seguinte.
    for (const [name, url, top] of [["Treino", /\/treino$/, 30], ["Nutrição", /\/nutricao$/, 55], ["Agenda", /\/agenda$/, 300]] as const) {
      await scroll(top);
      await menu.getByRole("link", { name, exact: true }).click();
      await page.waitForURL(url);
      await expect.poll(position, { message: name }).toBe(0);
      await expect(page.locator("[data-brand-bar]").getByRole("link", { name: /^PROJECT 2027/ })).toBeInViewport({ ratio: 1 });
    }
    await page.goBack();
    await page.waitForURL(/\/nutricao$/);
    await expect.poll(position).toBe(300);
  });

  test("Ajustes: índice, uma seção por vez, voltar e links diretos", async ({ page }) => {
    // Também em iPhones sem a Navigation API (versões mais antigas do iOS).
    await page.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
    const index = page.getByRole("navigation", { name: "Seções dos ajustes" });
    const open = () => page.locator("main [data-secao]").evaluateAll((all) => all.filter((s) => (s as HTMLElement).offsetParent !== null).map((s) => s.id));
    await page.goto("/ajustes");
    await expect(index.getByRole("link", { name: /^Segurança/ })).toBeVisible();
    expect(await open()).toEqual([]);

    // O que foi digitado e ainda não foi salvo continua lá ao ir para outra seção e voltar.
    await index.getByRole("link", { name: /^Perfil/ }).click();
    await expect(page.locator("#s-name")).toBeVisible();
    await page.locator("#s-name").fill("Nome ainda não salvo");
    await page.locator("main").getByRole("link", { name: "Ajustes", exact: true }).click();
    await index.getByRole("link", { name: /^Segurança/ }).click();
    await expect(page.getByRole("button", { name: "Sair deste aparelho" })).toBeVisible();
    expect(await open()).toEqual(["seguranca"]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.goBack();
    await expect(index.getByRole("link", { name: /^Perfil/ })).toBeVisible();
    await index.getByRole("link", { name: /^Perfil/ }).click();
    await expect(page.locator("#s-name")).toHaveValue("Nome ainda não salvo");

    // "Mais › Ajustes" volta ao índice mesmo com uma seção aberta.
    await page.getByRole("button", { name: /^Mais/ }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Ajustes", exact: true }).click();
    await expect(index.getByRole("link", { name: /^Segurança/ })).toBeVisible();
    // Endereço de um item dentro de uma seção: abre a seção certa.
    await page.goto("/ajustes#memoria");
    await expect(page.locator("#memoria")).toBeInViewport();
    expect(await open()).toEqual(["assistente"]);
  });

  test("Ajustes: salvar mantém a seção aberta", async ({ page }) => {
    // O toque no índice muda o endereço sem passar pelo Next: ao salvar, ele devolvia o endereço de antes.
    const open = () => page.locator("main [data-secao]").evaluateAll((all) => all.filter((s) => (s as HTMLElement).offsetParent !== null).map((s) => s.id));
    await page.goto("/ajustes");
    await page.getByRole("navigation", { name: "Seções dos ajustes" }).getByRole("link", { name: /^Perfil/ }).click();
    await serverAction(page, () => page.getByRole("button", { name: "Salvar perfil" }).click());
    await expect(page.getByText("Perfil atualizado.")).toBeVisible();
    expect(await open()).toEqual(["perfil"]);
    await expect(page).toHaveURL(/\/ajustes#perfil$/);
    await page.goBack();
    await expect(page.getByRole("navigation", { name: "Seções dos ajustes" })).toBeVisible();
    expect(await open()).toEqual([]);
  });

  test("Ajustes: a seção trocada enquanto a tela ainda carrega continua aberta ao salvar", async ({ page }) => {
    // Troca o endereço logo depois de o Next assumir a página e antes de a tela acordar.
    await page.addInitScript(() => {
      const original = window.history.replaceState;
      let changed = false;
      window.history.replaceState = function (this: History, data: unknown, unused: string, url?: string | URL | null) {
        original.call(this, data, unused, url);
        if (changed || !(data as { __NA?: boolean } | null)?.__NA) return;
        changed = true;
        window.location.hash = "#perfil";
      };
    });
    await page.goto("/ajustes#aparencia");
    await expect(page.locator("#s-name")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await serverAction(page, () => page.getByRole("button", { name: "Salvar perfil" }).click());
    await expect(page.getByText("Perfil atualizado.")).toBeVisible();
    await expect(page.locator("#s-name")).toBeVisible();
    await expect(page).toHaveURL(/\/ajustes#perfil$/);
  });

  test("campos de texto não fazem o Safari dar zoom ao tocar (fonte ≥ 16 px)", async ({ page }) => {
    const offenders: string[] = [];
    const check = async (label: string) => offenders.push(...(await smallFields(page)).map((f) => `${label}: ${f}`));

    for (const path of [...SETTINGS_PATHS, "/assistente", "/nutricao/geladeira", "/nutricao/compras", "/nutricao/receitas", "/evolucao/diario", "/treino/exercicios"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await check(path);
    }
    for (const [path, button] of [
      ["/agenda/tarefas", "Nova"],
      ["/agenda", "Novo"],
      ["/evolucao/metas", "Nova"],
      ["/evolucao/recordes", "Nova"],
    ] as const) {
      await page.goto(path);
      await page.getByRole("button", { name: button, exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await check(`${path} (formulário)`);
    }

    expect(offenders).toEqual([]);
  });

  test("notificações: no Safari orienta a instalar; aberto pela Tela de Início, oferece ativar", async ({ page }) => {
    await page.goto("/ajustes#notificacoes");
    const section = page.locator("#notificacoes");
    if (!E2E.expect.push) {
      await expect(section.getByText("Notificações não configuradas no servidor")).toBeVisible();
      return;
    }
    // No Safari (fora da Tela de Início), o iOS não entrega notificações web: o app explica o caminho.
    await expect(section.getByText("Instale o app para receber notificações")).toBeVisible();
    await expect(section.getByText(/Compartilhar → “Adicionar à Tela de Início”/)).toBeVisible();

    // Aberto pela Tela de Início, o mesmo aparelho pode ativar (iOS 16.4 ou mais novo).
    const app = await page.context().newPage();
    await emulateHomeScreenApp(app);
    await app.goto("/ajustes#notificacoes");
    await expect(app.locator("#notificacoes").getByRole("button", { name: "Ativar notificações neste aparelho" })).toBeVisible();
    await app.close();
  });
});

test.describe("iPhone 13 Pro Max — sem login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("página de apresentação, termos e privacidade cabem na tela do iPhone", async ({ page }) => {
    await emulateNotch(page);
    for (const path of ["/", "/termos", "/privacidade"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `rolagem lateral em ${path}`).toBeLessThanOrEqual(0);
    }
    await page.goto("/");
    await expect(page.getByRole("link", { name: /Criar conta/ }).first()).toBeVisible();
  });

  test("cadastro: teclados certos, sem zoom nos campos e sem rolagem lateral", async ({ page }) => {
    await page.goto("/cadastro");
    await expect(page.locator("#email")).toHaveAttribute("inputmode", "email");
    await expect(page.locator("#email")).toHaveAttribute("autocomplete", "email");
    await expect(page.locator("#password")).toHaveCount(0);
    expect(await smallFields(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test("entrar: teclado de e-mail, código com preenchimento automático e senha opcional do iCloud", async ({ page }) => {
    await page.goto("/entrar");
    const email = page.locator("#email");
    await expect(email).toHaveAttribute("type", "email");
    await expect(email).toHaveAttribute("autocomplete", /^(email|username)$/);
    await page.getByText("Prefere entrar com a sua senha?").click();
    await expect(page.locator("#senha-password")).toHaveAttribute("autocomplete", "current-password");
    expect(await smallFields(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
