import { ENTITLEMENT_LABEL, ENTITLEMENT_TEXT, PLANS } from "../../src/lib/plans";
import { E2E } from "./env";
import { expect, snap, test } from "./fixtures";

/**
 * Vitrine dos planos (Ajustes › Seu plano), no Android, no iPhone e no computador: apresenta o Free e o
 * Premium e não deixa contratar, testar nem resgatar nada.
 */
test.describe("Vitrine dos planos", () => {
  test("dois cartões, preço previsto, todos os benefícios e nada para contratar", async ({ page }, info) => {
    const phone = info.project.name !== "desktop";
    await page.goto("/ajustes");
    const entry = page.getByRole("navigation", { name: "Seções dos ajustes" }).getByRole("link", { name: /^Seu plano/ });
    // No app publicado, a equipe pode ter escondido a vitrine pelo painel.
    test.skip(E2E.remote && (await entry.count()) === 0, "A vitrine está escondida pelo painel.");
    if (phone) await expect(entry).toContainText("Free hoje, Premium em breve");
    await entry.click();
    await expect(page).toHaveURL(/\/ajustes#plano$/);

    const section = page.locator("#plano");
    await expect(section.getByRole("heading", { name: "Seu plano", exact: true })).toBeInViewport();
    await expect(section.getByText("Plano atual: Free", { exact: true })).toBeVisible();
    await expect(section.getByRole("article")).toHaveCount(2);

    const free = section.getByRole("article", { name: "Free", exact: true });
    await expect(free.getByText("Disponível", { exact: true })).toBeVisible();
    await expect(free.getByText("Grátis", { exact: true })).toBeVisible();
    for (const e of PLANS.free.entitlements) await expect(free.getByText(ENTITLEMENT_LABEL[e], { exact: true })).toBeVisible();

    const premium = section.getByRole("article", { name: "Premium", exact: true });
    await expect(premium.getByText("Em breve", { exact: true })).toBeVisible();
    await expect(premium.getByText("R$ 19,90/mês", { exact: true })).toBeVisible();
    await expect(premium.getByText("Preço previsto", { exact: true })).toBeVisible();
    await expect(premium.getByText("Tudo do Free", { exact: true })).toBeVisible();
    for (const e of PLANS.premium.entitlements.filter((x) => !PLANS.free.entitlements.includes(x))) {
      await expect(premium.getByText(ENTITLEMENT_LABEL[e], { exact: true })).toBeVisible();
      await expect(premium.getByText(ENTITLEMENT_TEXT[e], { exact: true })).toBeVisible();
    }

    // Só apresentação: nada para tocar, preencher ou enviar.
    await expect(section.getByText(/não há assinatura, pagamento, teste gratuito nem cupom/)).toBeVisible();
    await expect(section.locator("a, button, input, select, textarea, form, [role=button], [tabindex='0']")).toHaveCount(0);

    // Um embaixo do outro no celular; lado a lado, com a mesma altura, no computador. Nada cortado.
    const [a, b] = [(await free.boundingBox())!, (await premium.boundingBox())!];
    if (phone) {
      expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
      expect(Math.abs(a.x - b.x)).toBeLessThan(1);
    } else {
      expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
      expect(Math.abs(a.y - b.y)).toBeLessThan(1);
      expect(Math.abs(a.height - b.height)).toBeLessThan(1);
    }
    for (const card of [free, premium]) expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth && [...el.querySelectorAll("*")].every((x) => x.getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await snap(page, `vitrine-planos-${info.project.name}`);
  });

  test("a página inicial apresenta os mesmos planos, sem venda", async ({ browser }, info) => {
    const { defaultBrowserType: _unused, ...device } = info.project.use as Record<string, unknown>;
    void _unused;
    const context = await browser.newContext({ ...device, baseURL: E2E.baseURL, storageState: { cookies: [], origins: [] } });
    try {
      const page = await context.newPage();
      await page.goto("/");
      const plans = page.locator("#planos");
      await plans.scrollIntoViewIfNeeded();
      await expect(plans.getByText("Em breve · ainda sem cobrança", { exact: true })).toBeVisible();
      await expect(plans.getByText("R$ 19,90", { exact: true })).toBeVisible();
      await expect(plans.getByText("por mês (previsto)", { exact: true })).toBeVisible();
      for (const e of PLANS.premium.entitlements.filter((x) => !PLANS.free.entitlements.includes(x))) await expect(plans.getByText(new RegExp(`^${ENTITLEMENT_LABEL[e]}`))).toBeVisible();
      // O único caminho da seção é criar a conta grátis.
      await expect(plans.getByRole("link")).toHaveText(["Criar conta grátis"]);
      await expect(plans.getByRole("button")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
