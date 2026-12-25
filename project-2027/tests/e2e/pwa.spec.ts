import { expect, test } from "./fixtures";
import { E2E } from "./env";

test.describe("App instalável (PWA)", () => {
  test("manifesto com ícones, atalhos e abertura em tela cheia", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/hoje");
    expect(manifest.name).toBe("PROJECT 2027");
    expect(manifest.description).toMatch(/saúde|alimentação|treinos|hábitos/i);
    expect(manifest.categories).toEqual(expect.arrayContaining(["health", "fitness"]));
    expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toEqual(["/treino", "/nutricao/agua", "/nutricao", "/assistente"]);

    // Ícones: SVG, PNG 192/512 e versões "maskable" (Android recorta em círculo ou gota).
    const icons = manifest.icons as Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    expect(icons.some((i) => i.type === "image/svg+xml")).toBe(true);
    for (const size of ["192x192", "512x512"]) {
      expect(icons.some((i) => i.sizes === size && i.purpose !== "maskable"), `ícone ${size}`).toBe(true);
      expect(icons.some((i) => i.sizes === size && i.purpose === "maskable"), `ícone maskable ${size}`).toBe(true);
    }
    for (const icon of icons) {
      const file = await request.get(icon.src);
      expect(file.status(), icon.src).toBe(200);
      expect(file.headers()["content-type"], icon.src).toContain(icon.type);
      if (icon.type === "image/png") {
        const png = await file.body();
        const [w, h] = icon.sizes.split("x").map(Number);
        expect([png.readUInt32BE(16), png.readUInt32BE(20)], icon.src).toEqual([w, h]);
      }
    }
  });

  test("abertura: o conteúdo aparece assim que chega, sem a espera do React entre revelações", async ({ page }) => {
    // Se esta comparação falhar depois de atualizar o Next, rever SHOW_CONTENT_AT_ONCE em src/app/layout.tsx.
    const html = await (await page.request.get("/treino")).text();
    expect(html).toContain('"number"!==typeof $RT?requestAnimationFrame(');
    // O ajuste roda no cabeçalho, antes de qualquer parte da página, e sob a política de segurança (nonce).
    expect(html).toMatch(/<script nonce="[^"]+">Object\.defineProperty\(window,"\$RT".*<\/head>/s);
    await page.goto("/treino");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => ["$RT" in window, typeof (window as unknown as { $RT?: number }).$RT])).toEqual([true, "undefined"]);
  });

  test("favicon e ícones da página", async ({ request }) => {
    const ico = await request.get("/favicon.ico");
    expect(ico.status()).toBe(200);
    const svg = await request.get("/icons/icon.svg");
    expect(await svg.text()).toMatch(/<svg[^>]+viewBox="0 0 64 64"/);
    const apple = await request.get("/icons/apple-touch-icon.png");
    expect(apple.status()).toBe(200);
    const png = await apple.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
  });

  test("service worker ativo e tela offline sem conexão", async ({ page, context }) => {
    await page.goto("/hoje");
    const active = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(active).toBe(true);

    // Garante que o service worker já controla a página antes de cortar a rede.
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    await context.setOffline(true);
    await page.goto("/evolucao").catch(() => {});
    await expect(page.getByRole("heading", { name: "Sem conexão" })).toBeVisible();
    await context.setOffline(false);
  });

  test("ajustes mostram o estado real das notificações e integrações", async ({ page }) => {
    await page.goto("/ajustes#notificacoes");
    const push = page.locator("#notificacoes");
    if (E2E.expect.push) {
      // Chaves VAPID no servidor: o aparelho pode ativar (ou o navegador bloqueou), nunca "não configuradas".
      await expect(push.getByText(/Ativar notificações neste aparelho|Desativadas neste aparelho|Notificações bloqueadas neste navegador|Ativas neste aparelho/).first()).toBeVisible();
      await expect(push.getByText("Notificações não configuradas no servidor")).toHaveCount(0);
    } else {
      // Sem chaves VAPID no servidor de testes: o app explica como configurar em vez de fingir que funciona.
      await expect(push.getByText("Notificações não configuradas no servidor")).toBeVisible();
    }

    await page.goto("/ajustes#integracoes");
    const google = page.locator("#integracoes");
    if (E2E.expect.google) {
      await expect(google.getByRole("link", { name: "Conectar Google Agenda" })).toBeVisible();
      // O botão leva ao consentimento do Google pedindo só a agenda e voltando para este app.
      const res = await page.request.get("/api/google/connect", { maxRedirects: 0 });
      expect([302, 303, 307]).toContain(res.status());
      const target = new URL(res.headers()["location"]);
      expect(target.origin).toBe("https://accounts.google.com");
      expect(target.searchParams.get("redirect_uri")).toBe(`${E2E.baseURL}/api/google/callback`);
      expect(target.searchParams.get("scope")).toContain("calendar");
      expect(target.searchParams.get("state")).toBeTruthy();
    } else {
      await expect(google.getByText(/Não configurado no servidor/)).toBeVisible();
    }
  });

  test("exportação dos dados em JSON", async ({ page }) => {
    const res = await page.request.get("/api/export");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="project-2027-dados-/);
    const data = await res.json();
    expect(JSON.stringify(data)).toContain(E2E.person.name);
    expect(JSON.stringify(data)).not.toMatch(/passwordHash|tokenHash|refreshToken/);
  });
});
