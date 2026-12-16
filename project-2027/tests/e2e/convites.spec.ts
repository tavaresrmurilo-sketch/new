import { birthDateForAge, E2E } from "./env";
import { expect, snap, test } from "./fixtures";
import { linkFromInbox } from "./mail";

/** Convites: link e código próprios, compartilhamento e o caminho de quem recebe o convite. */
test.describe("Convidar amigos", () => {
  test("link e código próprios, WhatsApp com a mensagem pronta e regras claras", async ({ page }) => {
    await page.goto("/convites");
    await expect(page.getByRole("heading", { name: "Convidar amigos" })).toBeVisible();
    const code = (await page.getByTestId("codigo-convite").innerText()).trim();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    await expect(page.getByTestId("link-convite")).toHaveText(new RegExp(`/convite/${code}$`));
    const whatsapp = page.getByRole("link", { name: /Convidar pelo WhatsApp/ });
    await expect(whatsapp).toHaveAttribute("href", new RegExp(`^https://wa\\.me/\\?text=.*convite%2F${code}`));
    await expect(page.getByText(/usa o app em 2 dias diferentes/)).toBeVisible();
    await expect(page.getByText(/continuam privados/)).toBeVisible();
    // O código é estável: recarregar mostra o mesmo.
    await page.reload();
    await expect(page.getByTestId("codigo-convite")).toHaveText(code);
    await snap(page, "convites");
  });

  test("quem recebe o link vê o aviso, o código vai junto para o cadastro e a contagem aparece", async ({ page, browser }) => {
    test.skip(E2E.remote, "Cria uma conta extra: só no servidor local de testes.");
    test.setTimeout(120_000);
    await page.goto("/convites");
    const code = (await page.getByTestId("codigo-convite").innerText()).trim();

    const guest = await browser.newContext({ baseURL: E2E.baseURL, locale: "pt-BR", timezoneId: E2E.timezone, storageState: { cookies: [], origins: [] } });
    const g = await guest.newPage();
    await g.goto(`/convite/${code}`);
    await expect(g).toHaveURL(new RegExp(`/\\?ref=${code}$`));
    await expect(g.getByText("Você recebeu um convite!")).toBeVisible();
    await g.getByRole("link", { name: "Criar conta grátis" }).first().click();
    await g.waitForURL(`**/cadastro?convite=${code}`);
    await expect(g.locator("#referralCode")).toHaveValue(code);

    const email = `convidado.${Date.now().toString(36)}@example.com`;
    const loaded = Date.now();
    await g.fill("#name", "Convidado Teste");
    await g.fill("#email", email);
    await g.fill("#password", "convite-2027-ok");
    await g.fill("#birthDate", birthDateForAge(27));
    await g.check("#acceptTerms");
    await g.check("#healthConsent");
    await g.waitForTimeout(Math.max(0, 3_600 - (Date.now() - loaded)));
    await g.locator("button[type=submit]").click();
    await g.waitForURL(/\/(onboarding|confirme-seu-email)/);
    if (g.url().includes("confirme-seu-email")) {
      await g.goto(await linkFromInbox(g.request, email, "/verificar-email"));
      await g.getByRole("button", { name: "Confirmar meu e-mail" }).click();
      await g.waitForURL("**/onboarding");
    }
    await guest.close();

    // Conta de teste (example.com): entra na contagem como cadastro, mas não vale como convite.
    await page.reload();
    await expect(page.getByText("Cadastros pelo convite").locator("xpath=..")).toContainText("1");
    await expect(page.getByText("1 cadastro não contou por essas regras.")).toBeVisible();
  });
});
