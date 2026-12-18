import { E2E } from "./env";
import { expect, test } from "./fixtures";

/**
 * IA externa (Cloudflare Workers AI) configurada, mas desligada para o público até a revisão dos
 * termos e da privacidade: Ajustes mostra o modo básico e não pede consentimento, e a rota de
 * diagnóstico (só com o segredo dos testes) confirma a situação sem expor token nem conta.
 * Local: a Cloudflare é "configurada" com valores falsos (nada é enviado). Remoto: defina
 * E2E_EXPECT_AI_PENDING=1 quando o servidor tiver a Cloudflare configurada e ainda não liberada.
 */
test.describe("IA externa desligada para o público", () => {
  test.skip(E2E.remote && !process.env.E2E_EXPECT_AI_PENDING, "servidor sem a Cloudflare pendente de liberação");

  test("Ajustes mostra o modo básico sem pedir consentimento; o diagnóstico confirma a liberação desligada", async ({ page, request }) => {
    await page.goto("/ajustes#assistente");
    await expect(page.getByText(/A IA externa ainda não foi liberada no app/)).toBeVisible();
    await expect(page.getByText(/Li e concordo com o envio desses dados/)).toHaveCount(0);

    const res = await request.get("/api/test/ia", { headers: { authorization: `Bearer ${E2E.outboxSecret}` } });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ configured: true, provider: "cloudflare", publicEnabled: false, limits: { free: 10000 } });
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/token-falso|0123456789abcdef0123456789abcdef/);
    expect((await request.get("/api/test/ia", { headers: { authorization: "Bearer errado" } })).status()).toBe(401);
  });
});
