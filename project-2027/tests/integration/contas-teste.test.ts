import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { registerAction } from "@/app/(auth)/actions";
import { overview } from "@/lib/admin/metrics";
import { isTestAccountEmail } from "@/lib/auth/test-accounts";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { expectRedirect, freshIp, register, signOut, signupForm } from "./helpers";
import { request } from "./request";

const SECRET = "segredo-dos-testes-automaticos-0123456789";

async function attempt(email: string, ip: string) {
  signOut();
  request.ip = ip;
  return registerAction(signupForm({ email }));
}

afterEach(() => {
  request.headers.clear();
  delete process.env.E2E_OUTBOX_SECRET;
});

describe("contas de teste", () => {
  it("e-mail de domínio reservado a testes vira conta de teste; e-mail comum, não", async () => {
    expect(isTestAccountEmail("pessoa@example.com")).toBe(true);
    expect(isTestAccountEmail("pessoa@app.test")).toBe(true);
    expect(isTestAccountEmail("pessoa@gmail.com")).toBe(false);
    const testUser = await register();
    const [row] = await db.select({ isTest: users.isTest }).from(users).where(eq(users.id, testUser.id));
    expect(row!.isTest).toBe(true);
    const real = await register({ email: `real.${Date.now().toString(36)}@gmail.com` });
    const [realRow] = await db.select({ isTest: users.isTest }).from(users).where(eq(users.id, real.id));
    expect(realRow!.isTest).toBe(false);
  });

  it("contas de teste ficam fora das métricas do painel", async () => {
    const before = await overview();
    await register();
    const afterTest = await overview();
    expect(afterTest.totalUsers).toBe(before.totalUsers);
    await register({ email: `outra.${Date.now().toString(36)}@gmail.com` });
    const afterReal = await overview();
    expect(afterReal.totalUsers).toBe(before.totalUsers + 1);
  });

  it("o limite de cadastros por rede só é dispensado para testes automáticos com o segredo e e-mail de teste", async () => {
    const ip = freshIp();
    for (let i = 0; i < 8; i++) await register({}, ip);
    const blocked = /Muitas contas/;
    const testEmail = () => `e2e.${Math.random().toString(36).slice(2, 10)}@example.com`;
    // Sem segredo configurado no servidor: nada é dispensado, mesmo com o cabeçalho.
    request.headers.set("x-e2e-key", SECRET);
    expect(await attempt(testEmail(), ip)).toMatchObject({ ok: false, error: expect.stringMatching(blocked) });
    // Com o segredo configurado, mas cabeçalho errado: bloqueado.
    process.env.E2E_OUTBOX_SECRET = SECRET;
    request.headers.set("x-e2e-key", "segredo-errado-errado-errado-errado");
    expect(await attempt(testEmail(), ip)).toMatchObject({ ok: false, error: expect.stringMatching(blocked) });
    // Segredo certo, mas e-mail comum: bloqueado.
    request.headers.set("x-e2e-key", SECRET);
    expect(await attempt(`gente.${Date.now().toString(36)}@gmail.com`, ip)).toMatchObject({ ok: false, error: expect.stringMatching(blocked) });
    // Segredo certo e e-mail de teste: a conta é criada (e segue para a configuração inicial).
    await expectRedirect(attempt(testEmail(), ip), /onboarding/);
  });

  it("a conta do teste automático não gasta a cota de cadastros da rede", async () => {
    const ip = freshIp();
    process.env.E2E_OUTBOX_SECRET = SECRET;
    request.headers.set("x-e2e-key", SECRET);
    await expectRedirect(attempt(`e2e.${Math.random().toString(36).slice(2, 10)}@example.com`, ip), /onboarding/);
    request.headers.delete("x-e2e-key");
    // Depois dela, a rede ainda tem os 8 cadastros do dia; o 9º é bloqueado.
    for (let i = 0; i < 8; i++) await register({}, ip);
    expect(await attempt(`gente.${Date.now().toString(36)}@gmail.com`, ip)).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas contas/) });
  });
});
