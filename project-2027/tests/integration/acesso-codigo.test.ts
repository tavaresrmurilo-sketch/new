import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { completeSignupAction, requestCodeAction, verifyCodeAction } from "@/app/(auth)/acesso-actions";
import { completeGoogleSignup, registerAction } from "@/app/(auth)/actions";
import { updateBasics } from "@/app/(app)/ajustes/actions";
import { completeQuickSetup } from "@/app/onboarding/actions";
import { issueFormToken } from "@/lib/auth/form-token";
import { GOOGLE_SIGNUP_COOKIE, sealPendingSignup } from "@/lib/auth/google-login";
import { EMAIL_SIGNUP_COOKIE } from "@/lib/auth/signup";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { emailLog, featureFlags, loginCodes, oauthAccounts, profiles, sessions, users } from "@/lib/db/schema";
import { appSecret } from "@/lib/env";
import { setFlag } from "@/lib/flags";
import { birthDateForAge, expectRedirect, form, freshIp, signOut, signupForm, uniqueEmail } from "./helpers";
import { request } from "./request";

/**
 * Acesso por código enviado ao e-mail (Brevo simulada: e-mails para example.com ficam na caixa de
 * saída de testes). Cobre entrar e criar conta, o cadastro curto, os limites de tentativas e a
 * compatibilidade com as contas antigas (senha e Google).
 */

const ENV = {
  EMAIL_PROVIDER: "brevo",
  BREVO_API_KEY: "chave-falsa-de-teste",
  EMAIL_FROM: "PROJECT 2027 <no-reply@example.com>",
  APP_URL: "http://localhost:3000",
  GOOGLE_CLIENT_ID: "cliente-teste.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "segredo-teste",
};
const previous: Record<string, string | undefined> = {};

beforeAll(() => {
  for (const [k, v] of Object.entries(ENV)) {
    previous[k] = process.env[k];
    process.env[k] = v;
  }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    throw new Error(`rede bloqueada nos testes: ${url}`);
  }));
});
afterAll(async () => {
  await db.delete(featureFlags).where(eq(featureFlags.key, "cadastro"));
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.unstubAllGlobals();
});

const token = () => issueFormToken(appSecret(), "signup", Date.now() - 10_000);

async function lastCode(to: string): Promise<string> {
  const [row] = await db.select().from(emailLog).where(and(eq(emailLog.testTo, to.toLowerCase()), eq(emailLog.kind, "codigo"))).orderBy(desc(emailLog.id)).limit(1);
  const text = (JSON.parse(row?.testBody ?? "{}") as { text?: string }).text ?? "";
  const match = /Código: (\d{6})/.exec(text);
  if (!match) throw new Error(`nenhum código para ${to}`);
  return match[1]!;
}

async function ask(email: string, ip = freshIp()) {
  signOut();
  request.ip = ip;
  return requestCodeAction(form({ email, formToken: token(), website: "" }));
}

/** Volta o relógio do último código (para não esperar o intervalo entre pedidos). */
async function ageCodes(email: string) {
  const { emailKey } = await import("@/lib/auth/login-code");
  await db.update(loginCodes).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(loginCodes.emailHash, emailKey(email)));
}

const completeForm = (values: Record<string, string> = {}) =>
  form({ via: "codigo", birthDate: birthDateForAge(30), acceptTerms: "on", healthConsent: "on", timezone: "America/Sao_Paulo", ...values });

/** E-mail novo: pede, confere e conclui o cadastro curto. */
async function signupByCode(email: string, values: Record<string, string> = {}) {
  expect(await ask(email)).toMatchObject({ ok: true });
  await expectRedirect(verifyCodeAction(form({ email, code: await lastCode(email) })), "/cadastro/concluir");
  expect(request.cookies.has(EMAIL_SIGNUP_COOKIE)).toBe(true);
  await expectRedirect(completeSignupAction(completeForm(values)), "/hoje?bemvindo=1");
  const [user] = await db.select().from(users).where(eq(users.email, email));
  return user!;
}

describe("pedir o código", () => {
  it("mesma resposta exista ou não a conta; o código vai por e-mail e o banco guarda só HMACs", async () => {
    const fresh = uniqueEmail("novo");
    const r = await ask(fresh);
    expect(r).toMatchObject({ ok: true, data: { email: fresh, masked: expect.stringMatching(/^no•••@example\.com$/) } });
    const code = await lastCode(fresh);
    expect(code).toMatch(/^\d{6}$/);
    const [mail] = await db.select().from(emailLog).where(eq(emailLog.testTo, fresh)).orderBy(desc(emailLog.id)).limit(1);
    expect(JSON.parse(mail!.testBody!).subject).toBe(`${code} é o seu código do PROJECT 2027`);
    const rows = await db.select().from(loginCodes);
    expect(JSON.stringify(rows)).not.toContain(fresh);
    expect(JSON.stringify(rows)).not.toContain(`"${code}"`);

    // Conta existente: mesma resposta.
    const existing = await signupByCode(uniqueEmail("antiga"));
    await ageCodes(existing.email);
    const r2 = await ask(existing.email);
    expect(Object.keys(r2)).toEqual(Object.keys(r));
    expect(r2).toMatchObject({ ok: true });
  });

  it("recusa e-mail temporário, campo-isca preenchido e página não carregada", async () => {
    expect(await ask("alguem@mailinator.com")).toMatchObject({ ok: false, error: expect.stringMatching(/temporários/) });
    signOut();
    expect(await requestCodeAction(form({ email: uniqueEmail(), formToken: token(), website: "http://spam" }))).toMatchObject({ ok: false });
    expect(await requestCodeAction(form({ email: uniqueEmail(), formToken: "falso", website: "" }))).toMatchObject({ ok: false });
  });

  it("intervalo entre pedidos, limite por e-mail e o código anterior deixa de valer", async () => {
    const email = uniqueEmail("limite");
    expect(await ask(email)).toMatchObject({ ok: true });
    const first = await lastCode(email);
    expect(await ask(email)).toMatchObject({ ok: false, error: expect.stringMatching(/Aguarde \d+ segundos/) });
    await ageCodes(email);
    expect(await ask(email)).toMatchObject({ ok: true });
    const second = await lastCode(email);
    if (second !== first) {
      expect(await verifyCodeAction(form({ email, code: first }))).toMatchObject({ ok: false });
    }
    for (let i = 0; i < 4; i++) {
      await ageCodes(email);
      expect(await ask(email)).toMatchObject({ ok: true });
    }
    await ageCodes(email);
    expect(await ask(email)).toMatchObject({ ok: false, error: expect.stringMatching(/Muitos códigos/) });
  });
});

describe("conferir o código", () => {
  it("erro conta tentativas; na 5ª o código é bloqueado e nem o certo vale mais", async () => {
    const email = uniqueEmail("tentativas");
    await ask(email);
    const code = await lastCode(email);
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await verifyCodeAction(form({ email, code: wrong }))).toMatchObject({ ok: false, error: expect.stringMatching(/Restam 4 tentativas/) });
    for (let i = 0; i < 3; i++) await verifyCodeAction(form({ email, code: wrong }));
    expect(await verifyCodeAction(form({ email, code: wrong }))).toMatchObject({ ok: false, error: expect.stringMatching(/bloqueado/) });
    expect(await verifyCodeAction(form({ email, code }))).toMatchObject({ ok: false, error: expect.stringMatching(/bloqueado|expirou/) });
  });

  it("vale uma vez e expira em 10 minutos", async () => {
    const email = uniqueEmail("unico");
    await signupByCode(email);
    signOut();
    await ageCodes(email);
    await ask(email);
    const code = await lastCode(email);
    signOut();
    await expectRedirect(verifyCodeAction(form({ email, code })), "/hoje");
    signOut();
    expect(await verifyCodeAction(form({ email, code }))).toMatchObject({ ok: false, error: expect.stringMatching(/expirou/) });

    await ageCodes(email);
    await ask(email);
    const late = await lastCode(email);
    const { emailKey } = await import("@/lib/auth/login-code");
    await db.update(loginCodes).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(loginCodes.emailHash, emailKey(email)));
    expect(await verifyCodeAction(form({ email, code: late }))).toMatchObject({ ok: false, error: expect.stringMatching(/expirou/) });
  });

  it("muitos erros com o mesmo e-mail travam o acesso por código por um tempo", async () => {
    const email = uniqueEmail("travado");
    for (let round = 0; round < 3; round++) {
      await ageCodes(email);
      await ask(email);
      const code = await lastCode(email);
      const wrong = code === "000000" ? "111111" : "000000";
      for (let i = 0; i < 4; i++) await verifyCodeAction(form({ email, code: wrong }));
    }
    await ageCodes(email);
    await ask(email);
    expect(await verifyCodeAction(form({ email, code: await lastCode(email) }))).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas tentativas/) });
  });

  it("conta antiga (com senha, e-mail não confirmado) entra pelo código e fica confirmada; conta suspensa não entra", async () => {
    signOut();
    request.ip = freshIp();
    const old = signupForm({ email: uniqueEmail("senha") });
    await expectRedirect(registerAction(old), "/confirme-seu-email");
    const email = String(old.get("email")).toLowerCase();
    await ask(email);
    signOut();
    await expectRedirect(verifyCodeAction(form({ email, code: await lastCode(email), next: "/nutricao" })), "/nutricao");
    const [row] = await db.select().from(users).where(eq(users.email, email));
    expect(row!.emailVerifiedAt).toBeInstanceOf(Date);
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, row!.id)).orderBy(desc(sessions.createdAt)).limit(1);
    expect(session!.method).toBe("codigo");
    expect(request.cookies.has(SESSION_COOKIE)).toBe(true);

    await db.update(users).set({ suspendedAt: new Date() }).where(eq(users.id, row!.id));
    await ageCodes(email);
    await ask(email);
    signOut();
    expect(await verifyCodeAction(form({ email, code: await lastCode(email) }))).toMatchObject({ ok: false, error: expect.stringMatching(/suspensa/) });
  });
});

describe("cadastro curto", () => {
  it("adulto: só data de nascimento, peso e altura opcionais e aceites; perfil neutro, sem senha", async () => {
    const email = uniqueEmail("adulto");
    const user = await signupByCode(email, { weightKg: "70", heightCm: "175" });
    expect(user).toMatchObject({ passwordSet: false, guardianEmail: null, isTest: true });
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user.name).toBe("Adulto");
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
    expect(profile).toMatchObject({ goals: [], gymDays: [], activities: [], weightKg: 70, heightCm: 175, hydrationGoalMl: 2500 });
    expect(profile!.onboardedAt).toBeInstanceOf(Date);

    // Sem peso e altura também vale.
    const plain = await signupByCode(uniqueEmail("sem.peso"));
    const [p2] = await db.select().from(profiles).where(eq(profiles.userId, plain.id));
    expect(p2).toMatchObject({ weightKg: null, heightCm: null, hydrationGoalMl: 2500 });
  });

  it("adolescente: pede o responsável (e envia o pedido a ele); peso não muda a meta; menor de 13 não cria", async () => {
    const email = uniqueEmail("teen");
    await ask(email);
    await expectRedirect(verifyCodeAction(form({ email, code: await lastCode(email) })), "/cadastro/concluir");
    expect(await completeSignupAction(completeForm({ birthDate: birthDateForAge(15) }))).toMatchObject({ ok: false, error: expect.stringMatching(/responsável/) });
    expect(await completeSignupAction(completeForm({ birthDate: birthDateForAge(11) }))).toMatchObject({ ok: false, error: expect.stringMatching(/13 anos/) });
    const guardian = uniqueEmail("resp");
    await expectRedirect(
      completeSignupAction(completeForm({ birthDate: birthDateForAge(15), guardianEmail: guardian, guardianConsent: "on", weightKg: "60" })),
      "/hoje?bemvindo=1",
    );
    const [teen] = await db.select().from(users).where(eq(users.email, email));
    expect(teen!.guardianEmail).toBe(guardian);
    expect(teen!.guardianConsentAt).toBeInstanceOf(Date);
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, teen!.id));
    expect(profile).toMatchObject({ hydrationGoalMl: 2000, weightKg: 60 });
    const [mail] = await db.select().from(emailLog).where(eq(emailLog.testTo, guardian));
    expect(mail!.kind).toBe("responsavel");
  });

  it("sem os aceites não cria; o tempo para concluir expira; e-mail que já tem conta entra em vez de criar outra", async () => {
    const email = uniqueEmail("aceites");
    await ask(email);
    await expectRedirect(verifyCodeAction(form({ email, code: await lastCode(email) })), "/cadastro/concluir");
    expect(await completeSignupAction(form({ via: "codigo", birthDate: birthDateForAge(30) }))).toMatchObject({ ok: false, error: expect.stringMatching(/Termos/) });
    request.cookies.delete(EMAIL_SIGNUP_COOKIE);
    expect(await completeSignupAction(completeForm())).toMatchObject({ ok: false, error: expect.stringMatching(/tempo/) });
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);

    const existing = await signupByCode(uniqueEmail("ja.tem"));
    await ageCodes(existing.email);
    await ask(existing.email);
    signOut();
    await expectRedirect(verifyCodeAction(form({ email: existing.email, code: await lastCode(existing.email) })), "/hoje");
    expect(await db.select().from(users).where(eq(users.email, existing.email))).toHaveLength(1);
  });

  it("cadastro fechado: o código ainda funciona para quem tem conta, mas não cria contas novas", async () => {
    const existing = await signupByCode(uniqueEmail("fechado.antiga"));
    await setFlag("cadastro", false, existing.id);
    try {
      const email = uniqueEmail("fechado.nova");
      await ask(email);
      expect(await verifyCodeAction(form({ email, code: await lastCode(email) }))).toMatchObject({ ok: false, error: expect.stringMatching(/fechados/) });
      await ageCodes(existing.email);
      await ask(existing.email);
      signOut();
      await expectRedirect(verifyCodeAction(form({ email: existing.email, code: await lastCode(existing.email) })), "/hoje");
    } finally {
      await setFlag("cadastro", true, existing.id);
    }
  });

  it("Google: o mesmo formulário curto, com o nome vindo do Google e o vínculo do login", async () => {
    signOut();
    request.ip = freshIp();
    const email = uniqueEmail("google");
    request.cookies.set(GOOGLE_SIGNUP_COOKIE, sealPendingSignup({ sub: `sub-${Date.now()}`, email, name: "Gabi Google" }));
    await expectRedirect(completeGoogleSignup(form({ birthDate: birthDateForAge(25), acceptTerms: "on", healthConsent: "on" })), "/hoje?bemvindo=1");
    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(user).toMatchObject({ name: "Gabi Google", passwordSet: false });
    expect(await db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, user!.id))).toHaveLength(1);
  });
});

describe("contas antigas e Ajustes", () => {
  it("conta sem data de nascimento completa só o essencial; peso e altura editáveis em Ajustes", async () => {
    const email = uniqueEmail("legado");
    const user = await signupByCode(email);
    await db.update(users).set({ birthDate: null }).where(eq(users.id, user.id));
    await db.update(profiles).set({ onboardedAt: null }).where(eq(profiles.userId, user.id));
    expect(await completeQuickSetup(form({ birthDate: "" }))).toMatchObject({ ok: false });
    await expectRedirect(completeQuickSetup(form({ birthDate: birthDateForAge(40), heightCm: "180" })), "/hoje?bemvindo=1");
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
    expect(profile).toMatchObject({ heightCm: 180 });
    expect(profile!.onboardedAt).toBeInstanceOf(Date);

    expect(await updateBasics(form({ name: "Novo Nome", timezone: "America/Sao_Paulo", weightKg: "500" }))).toMatchObject({ ok: false, error: expect.stringMatching(/peso/) });
    expect(await updateBasics(form({ name: "Novo Nome", timezone: "America/Sao_Paulo", weightKg: "72,4", heightCm: "" }))).toMatchObject({ ok: true });
    const [after] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
    expect(after).toMatchObject({ weightKg: expect.closeTo(72.4, 1), heightCm: null });
    const [renamed] = await db.select({ name: users.name }).from(users).where(eq(users.id, user.id));
    expect(renamed!.name).toBe("Novo Nome");
  });
});
