import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { registerAction } from "@/app/(auth)/actions";
import { GET as inviteLink } from "@/app/convite/[codigo]/route";
import { getActivityTotals } from "@/lib/data/gamification";
import { db } from "@/lib/db";
import { dailyActivity, referrals, users } from "@/lib/db/schema";
import { evaluateReferrals, getOrCreateReferralCode, REFERRAL_COOKIE, referralOverview, referralStats } from "@/lib/referrals";
import { createUser, expectRedirect, freshIp, register, signOut, signupForm, type TestUser } from "./helpers";
import { request } from "./request";

const run = Date.now().toString(36);
let seq = 0;
/** E-mail de conta "real" (fora dos domínios de teste), único por chamada. */
const realEmail = (prefix = "amigo") => `${prefix}.${run}.${++seq}@gmail.com`;

async function referralOf(userId: string) {
  const [row] = await db.select().from(referrals).where(eq(referrals.referredId, userId));
  return row;
}

/** Cadastro pelo link de convite (cookie aberto por /convite/CODIGO), a partir de um IP. */
async function signupWithCookie(code: string, email: string, ip = freshIp()): Promise<string> {
  signOut();
  request.ip = ip;
  request.cookies.set(REFERRAL_COOKIE, code);
  await expectRedirect(registerAction(signupForm({ email })), "/onboarding");
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return row!.id;
}

async function newReferrer(email = realEmail("convida")): Promise<{ user: TestUser; code: string }> {
  const user = await register({ email });
  return { user, code: await getOrCreateReferralCode(user.id) };
}

describe("código e link de convite", () => {
  it("cada pessoa tem um código próprio e estável", async () => {
    const a = await newReferrer();
    const b = await newReferrer();
    expect(a.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(await getOrCreateReferralCode(a.user.id)).toBe(a.code);
    expect(b.code).not.toBe(a.code);
  });

  it("o link guarda o convite num cookie e leva à página inicial; quem está logado vai para o app", async () => {
    const { code } = await newReferrer();
    const open = (cookie?: string) =>
      inviteLink(new NextRequest(`http://localhost/convite/${code.toLowerCase()}`, { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({ codigo: code.toLowerCase() }) });
    const res = await open();
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`http://localhost/?ref=${code}`);
    expect(res.cookies.get(REFERRAL_COOKIE)?.value).toBe(code);
    expect(res.cookies.get(REFERRAL_COOKIE)?.httpOnly).toBe(true);
    expect(res.cookies.get("p27_origem")?.value).toBe("indicacao");

    const logged = await open("p27_session=qualquer");
    expect(logged.headers.get("location")).toBe("http://localhost/hoje");
    expect(logged.cookies.get(REFERRAL_COOKIE)).toBeUndefined();

    const invalid = await inviteLink(new NextRequest("http://localhost/convite/NAOEXISTE"), { params: Promise.resolve({ codigo: "ZZZZZZZZ" }) });
    expect(invalid.headers.get("location")).toBe("http://localhost/");
    expect(invalid.cookies.get(REFERRAL_COOKIE)).toBeUndefined();
  });
});

describe("cadastro pelo convite", () => {
  it("pelo link: o convite fica aguardando uso, a origem é 'indicação' e o cookie é apagado", async () => {
    const { user: referrer, code } = await newReferrer();
    const id = await signupWithCookie(code, realEmail());
    const ref = await referralOf(id);
    expect(ref).toMatchObject({ referrerId: referrer.id, code, status: "pendente", reason: null });
    expect(ref!.ipHash).toBeTruthy();
    expect(ref!.ipHash).not.toContain(request.ip.split("::")[0]); // só o código irreversível do IP
    const [row] = await db.select({ source: users.signupSource }).from(users).where(eq(users.id, id));
    expect(row!.source).toBe("indicacao");
    expect(request.cookies.has(REFERRAL_COOKIE)).toBe(false);
  });

  it("pelo código digitado (minúsculas e hífen valem); código inexistente não atrapalha o cadastro", async () => {
    const { user: referrer, code } = await newReferrer();
    const typed = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();
    const a = await register({ email: realEmail(), referralCode: typed });
    expect(await referralOf(a.id)).toMatchObject({ referrerId: referrer.id, status: "pendente" });
    const b = await register({ email: realEmail(), referralCode: "ZZZZ2222" });
    expect(await referralOf(b.id)).toBeUndefined();
  });

  it("antifraude: variação do próprio e-mail, conta de teste, mesma rede e limite por dia", async () => {
    const { code } = await newReferrer(`nome.sobrenome.${run}@gmail.com`);
    const alias = await signupWithCookie(code, `nomesobrenome.${run}+outra@gmail.com`);
    expect(await referralOf(alias)).toMatchObject({ status: "invalida", reason: "propria_conta" });
    const testAccount = await signupWithCookie(code, `teste.${run}@example.com`);
    expect(await referralOf(testAccount)).toMatchObject({ status: "invalida", reason: "conta_teste" });

    // Mesma rede: até 3 cadastros em 30 dias; o 4º não vale.
    const net = (await newReferrer()).code;
    const ip = freshIp();
    const sameNetwork: string[] = [];
    for (let i = 0; i < 4; i++) sameNetwork.push(await signupWithCookie(net, realEmail("rede"), ip));
    expect((await referralOf(sameNetwork[2]!))!.status).toBe("pendente");
    expect(await referralOf(sameNetwork[3]!)).toMatchObject({ status: "invalida", reason: "mesma_rede" });

    // Mais de 5 cadastros no mesmo dia, de redes diferentes: o 6º não vale.
    const busy = (await newReferrer()).code;
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push(await signupWithCookie(busy, realEmail("dia")));
    expect((await referralOf(ids[4]!))!.status).toBe("pendente");
    expect(await referralOf(ids[5]!)).toMatchObject({ status: "invalida", reason: "limite_diario" });
  });
});

describe("validação, conquistas e painel", () => {
  it("vale com uso real em 2 dias; sem uso por 14 dias, não vale; conta excluída deixa de contar", async () => {
    const { user: referrer, code } = await newReferrer();
    // Pessoa que concluiu a configuração inicial e usou o app em 2 dias.
    const active = await createUser({ signup: { email: realEmail("ativa"), referralCode: code } });
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await db.insert(dailyActivity).values([{ userId: active.id, date: yesterday }, { userId: active.id, date: today }]).onConflictDoNothing();
    // Pessoa que só criou a conta, há 15 dias.
    const idle = await createUser({ signup: { email: realEmail("parada"), referralCode: code } });
    await db.update(referrals).set({ createdAt: new Date(Date.now() - 15 * 86_400_000) }).where(eq(referrals.referredId, idle.id));
    await db.delete(dailyActivity).where(eq(dailyActivity.userId, idle.id));

    const result = await evaluateReferrals(new Date(), referrer.id);
    expect(result).toEqual({ validated: 1, expired: 1 });
    expect(await referralOf(active.id)).toMatchObject({ status: "valida" });
    expect(await referralOf(idle.id)).toMatchObject({ status: "invalida", reason: "sem_uso" });

    const stats = await referralStats(referrer.id);
    expect(stats).toMatchObject({ total: 2, valid: 1, pending: 0, invalid: 1 });
    expect(stats.milestones.map((m) => m.unlocked)).toEqual([true, false, false]);
    expect((await getActivityTotals(referrer.id, 2000, today)).validReferrals).toBe(1);

    // O painel conta só contas reais e mostra quem mais convidou.
    const overview = await referralOverview(30);
    expect(overview.valid).toBeGreaterThanOrEqual(1);
    expect(overview.top.some((t) => t.id === referrer.id && t.valid === 1)).toBe(true);
    expect(overview.byDay).toHaveLength(30);

    // Conta excluída: o convite some junto (exclusão em cascata).
    await db.delete(users).where(eq(users.id, active.id));
    expect((await referralStats(referrer.id)).valid).toBe(0);
    expect(await db.select().from(referrals).where(and(eq(referrals.referrerId, referrer.id), eq(referrals.status, "valida")))).toHaveLength(0);
  });
});
