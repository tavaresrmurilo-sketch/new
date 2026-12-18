import { and, desc, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  completeGoogleSignup,
  confirmEmailAction,
  guardianDecisionAction,
  loginAction,
  registerAction,
  requestResetAction,
  resendPendingVerification,
  resetPasswordAction,
} from "@/app/(auth)/actions";
import { deleteAccount, logoutEverywhere, resendVerificationEmail } from "@/app/(app)/ajustes/actions";
import { GET as googleCallback } from "@/app/api/auth/google/callback/route";
import { GET as outboxRoute } from "@/app/api/test/outbox/route";
import { peekEmailToken } from "@/lib/auth/email-tokens";
import { GOOGLE_SIGNUP_COOKIE } from "@/lib/auth/google-login";
import { hashPassword } from "@/lib/auth/password";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { emailLog, emailTokens, oauthAccounts, sessions, users } from "@/lib/db/schema";
import { dailyCleanup } from "@/lib/reminders-runner";
import { birthDateForAge, expectRedirect, form, freshIp, signOut, signupForm, uniqueEmail } from "./helpers";
import { request } from "./request";

const ENV = {
  EMAIL_PROVIDER: "brevo",
  BREVO_API_KEY: "chave-falsa-de-teste",
  EMAIL_FROM: "PROJECT 2027 <no-reply@example.com>",
  APP_URL: "http://localhost:3000",
  GOOGLE_CLIENT_ID: "cliente-teste.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "segredo-teste",
  E2E_OUTBOX_SECRET: "segredo-da-caixa-de-saida-0123456789",
};
const previous: Record<string, string | undefined> = {};

beforeAll(() => {
  for (const [k, v] of Object.entries(ENV)) {
    previous[k] = process.env[k];
    process.env[k] = v;
  }
  // Nenhum e-mail para domínios de teste sai do servidor: se algo chamar a rede, o teste falha.
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    throw new Error(`rede bloqueada nos testes: ${url}`);
  }));
});
afterAll(() => {
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.unstubAllGlobals();
});

async function inbox(to: string) {
  const rows = await db.select().from(emailLog).where(eq(emailLog.testTo, to.toLowerCase())).orderBy(desc(emailLog.id));
  return rows.map((r) => ({ kind: r.kind, ...(JSON.parse(r.testBody ?? "{}") as { subject: string; text: string }) }));
}

function tokenFrom(text: string, path: string): string {
  const match = new RegExp(`${path}\\?token=([A-Za-z0-9_-]+)`).exec(text);
  if (!match) throw new Error(`link ${path} não encontrado no e-mail`);
  return match[1]!;
}

async function safeSignup(overrides: Record<string, string | undefined> = {}, ip = freshIp()) {
  signOut();
  request.ip = ip;
  const fd = signupForm(overrides);
  await expectRedirect(registerAction(fd), "/confirme-seu-email");
  return { email: String(fd.get("email")).toLowerCase(), password: String(fd.get("password")) };
}

function loginForm(email: string, password: string) {
  return form({ email, password });
}

describe("cadastro com confirmação de e-mail (sem revelar e-mails cadastrados)", () => {
  it("novo e-mail e e-mail já usado recebem a mesma resposta; só o dono do e-mail sabe a diferença", async () => {
    const fresh = await safeSignup();
    expect(request.cookies.has(SESSION_COOKIE)).toBe(false);
    const [created] = await db.select().from(users).where(eq(users.email, fresh.email));
    expect(created).toMatchObject({ verificationRequired: true, emailVerifiedAt: null });
    expect((await inbox(fresh.email))[0]).toMatchObject({ kind: "verificacao", subject: "Confirme seu e-mail no PROJECT 2027" });

    // Mesmo e-mail de novo: mesma tela, nenhuma conta nova, aviso ao dono do e-mail.
    await safeSignup({ email: fresh.email, password: "outra-senha-123" });
    expect(request.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(await db.select().from(users).where(eq(users.email, fresh.email))).toHaveLength(1);
    expect((await inbox(fresh.email))[0]).toMatchObject({ kind: "conta_existente" });
  });

  it("não entra antes de confirmar; o link (uso único) confirma e já entra no app", async () => {
    const acc = await safeSignup();
    signOut();
    request.ip = freshIp();
    expect(await loginAction(loginForm(acc.email, acc.password))).toMatchObject({ ok: false, error: expect.stringMatching(/Confirme seu e-mail/) });

    const token = tokenFrom((await inbox(acc.email))[0]!.text, "/verificar-email");
    expect(await peekEmailToken(token, "verificar")).toMatchObject({ email: acc.email });
    // Abrir a página (ou um verificador de links abrir) não consome o link: só o botão confirma.
    expect(await peekEmailToken(token, "verificar")).not.toBeNull();
    signOut();
    await expectRedirect(confirmEmailAction(form({ token })), "/onboarding");
    expect(request.cookies.has(SESSION_COOKIE)).toBe(true);
    const [user] = await db.select().from(users).where(eq(users.email, acc.email));
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await confirmEmailAction(form({ token }))).toMatchObject({ ok: false });

    signOut();
    await expectRedirect(loginAction(loginForm(acc.email, acc.password)), "/hoje");
  });

  it("reenviar o link na tela de espera funciona e não revela nada", async () => {
    const acc = await safeSignup();
    const before = (await inbox(acc.email)).length;
    expect(await resendPendingVerification()).toMatchObject({ ok: true, message: expect.stringMatching(/Se houver um cadastro/) });
    expect((await inbox(acc.email)).length).toBe(before + 1);
  });

  it("no máximo 3 e-mails por hora para o mesmo endereço", async () => {
    const acc = await safeSignup();
    await resendPendingVerification();
    await resendPendingVerification();
    await resendPendingVerification();
    expect((await inbox(acc.email)).length).toBe(3);
  });

  it("menor de idade: o responsável recebe o pedido e pode autorizar", async () => {
    const guardian = uniqueEmail("responsavel");
    const teen = await safeSignup({ birthDate: birthDateForAge(15), guardianConsent: "on", guardianEmail: guardian });
    const [mail] = await inbox(guardian);
    expect(mail).toMatchObject({ kind: "responsavel" });
    const token = tokenFrom(mail!.text, "/responsavel");
    expect(await guardianDecisionAction(form({ token, decision: "autorizo" }))).toMatchObject({ ok: true, data: { decision: "autorizado" } });
    const [user] = await db.select().from(users).where(eq(users.email, teen.email));
    expect(user?.guardianConfirmedAt).toBeInstanceOf(Date);
  });

  it("menor de idade: sem e-mail do responsável não cria; se o responsável recusar, a conta é excluída", async () => {
    signOut();
    request.ip = freshIp();
    expect(await registerAction(signupForm({ birthDate: birthDateForAge(14), guardianConsent: "on" }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/e-mail do seu pai, mãe ou responsável/),
    });
    const guardian = uniqueEmail("responsavel");
    const teen = await safeSignup({ birthDate: birthDateForAge(14), guardianConsent: "on", guardianEmail: guardian });
    const token = tokenFrom((await inbox(guardian))[0]!.text, "/responsavel");
    expect(await guardianDecisionAction(form({ token, decision: "nao_autorizo" }))).toMatchObject({ ok: true, data: { decision: "recusado" } });
    expect(await db.select().from(users).where(eq(users.email, teen.email))).toHaveLength(0);
  });

  it("cadastros não confirmados em 7 dias são apagados; os confirmados ficam", async () => {
    const stale = await safeSignup();
    const kept = await safeSignup();
    const old = new Date(Date.now() - 8 * 86_400_000);
    await db.update(users).set({ createdAt: old }).where(eq(users.email, stale.email));
    await db.update(users).set({ createdAt: old, emailVerifiedAt: new Date() }).where(eq(users.email, kept.email));
    await dailyCleanup();
    expect(await db.select().from(users).where(eq(users.email, stale.email))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.email, kept.email))).toHaveLength(1);
  });
});

describe("recuperação de senha", () => {
  async function verifiedAccount() {
    const acc = await safeSignup();
    const token = tokenFrom((await inbox(acc.email))[0]!.text, "/verificar-email");
    signOut();
    await expectRedirect(confirmEmailAction(form({ token })), "/onboarding");
    return acc;
  }

  it("resposta igual exista ou não a conta; o link troca a senha, desconecta tudo e avisa por e-mail", async () => {
    const acc = await verifiedAccount();
    const otherDevice = request.cookies.get(SESSION_COOKIE);
    signOut();
    request.ip = freshIp();
    const ghost = uniqueEmail("ninguem");
    const a = await requestResetAction(form({ email: acc.email }));
    const b = await requestResetAction(form({ email: ghost }));
    expect(a).toEqual(b);
    expect(await inbox(ghost)).toHaveLength(0);
    const resetMail = (await inbox(acc.email)).find((m) => m.kind === "nova_senha");
    const token = tokenFrom(resetMail!.text, "/redefinir-senha");

    expect(await resetPasswordAction(form({ token, password: "nova-senha-2027", confirm: "outra" }))).toMatchObject({ ok: false });
    await expectRedirect(resetPasswordAction(form({ token, password: "nova-senha-2027", confirm: "nova-senha-2027" })), "/onboarding");
    const [user] = await db.select().from(users).where(eq(users.email, acc.email));
    const live = await db.select().from(sessions).where(eq(sessions.userId, user!.id));
    expect(live).toHaveLength(1); // só a sessão nova; a do "outro aparelho" acabou
    expect(request.cookies.get(SESSION_COOKIE)).not.toBe(otherDevice);
    expect((await inbox(acc.email))[0]).toMatchObject({ kind: "senha_alterada" });
    // Link de uso único; senha antiga não vale mais.
    expect(await resetPasswordAction(form({ token, password: "outra-senha-99", confirm: "outra-senha-99" }))).toMatchObject({ ok: false });
    signOut();
    request.ip = freshIp();
    expect(await loginAction(loginForm(acc.email, acc.password))).toMatchObject({ ok: false });
    await expectRedirect(loginAction(loginForm(acc.email, "nova-senha-2027")), "/hoje");
  });

  it("link vencido não vale", async () => {
    const acc = await verifiedAccount();
    request.ip = freshIp();
    await requestResetAction(form({ email: acc.email }));
    const token = tokenFrom((await inbox(acc.email)).find((m) => m.kind === "nova_senha")!.text, "/redefinir-senha");
    await db.update(emailTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(emailTokens.purpose, "senha"));
    expect(await resetPasswordAction(form({ token, password: "nova-senha-2027", confirm: "nova-senha-2027" }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/expirou ou já foi usado/),
    });
  });

  it("conta antiga (sem exigência de confirmação) segue entrando e pode pedir o link de confirmação", async () => {
    signOut();
    request.ip = freshIp();
    const email = uniqueEmail("antiga");
    await db.insert(users).values({ name: "Conta Antiga", email, passwordHash: await hashPassword("senha-antiga-1") });
    await expectRedirect(loginAction(loginForm(email, "senha-antiga-1")), "/hoje");
    expect(await resendVerificationEmail()).toMatchObject({ ok: true });
    expect((await inbox(email))[0]).toMatchObject({ kind: "verificacao" });
  });
});

describe("login com Google", () => {
  function idToken(claims: Record<string, unknown>) {
    const payload = {
      iss: "https://accounts.google.com",
      aud: ENV.GOOGLE_CLIENT_ID,
      exp: Math.floor(Date.now() / 1000) + 600,
      email_verified: true,
      ...claims,
    };
    return `e30.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.sig`;
  }
  function stubGoogle(claims: Record<string, unknown>) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).startsWith("https://oauth2.googleapis.com/token")) throw new Error(`rede bloqueada: ${url}`);
        const body = new URLSearchParams(String(init?.body));
        expect(body.get("code_verifier")).toBe("VERIFICADOR");
        expect(body.get("redirect_uri")).toBe("http://localhost:3000/api/auth/google/callback");
        return new Response(JSON.stringify({ id_token: idToken(claims) }), { status: 200 });
      }),
    );
  }
  function callback(state = "ESTADO", cookieState = "ESTADO") {
    return googleCallback(
      new NextRequest(`http://localhost:3000/api/auth/google/callback?code=codigo&state=${state}`, {
        headers: { cookie: `p27_google_login=${cookieState}.VERIFICADOR.%2Fnutricao` },
      }),
    );
  }

  it("estado diferente do cookie é recusado", async () => {
    signOut();
    stubGoogle({ sub: "g-x", email: uniqueEmail("g") });
    const res = await callback("ESTADO", "OUTRO");
    expect(res.headers.get("location")).toContain("/entrar?google=erro");
  });

  it("primeiro acesso: completa o cadastro (idade e aceites) e entra; depois, entra direto", async () => {
    signOut();
    request.ip = freshIp();
    const email = uniqueEmail("google");
    stubGoogle({ sub: "g-novo-1", email, name: "Gabi Google" });
    const res = await callback();
    expect(res.headers.get("location")).toContain("/cadastro/google");
    const sealed = res.cookies.get(GOOGLE_SIGNUP_COOKIE)?.value;
    expect(sealed).toBeTruthy();
    request.cookies.set(GOOGLE_SIGNUP_COOKIE, sealed!);
    await expectRedirect(
      completeGoogleSignup(form({ birthDate: birthDateForAge(25), acceptTerms: "on", healthConsent: "on", timezone: "America/Sao_Paulo" })),
      "/hoje?bemvindo=1",
    );
    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(user).toMatchObject({ passwordSet: false });
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, user!.id))).toHaveLength(1);
    // Conta sem senha própria não entra por senha.
    signOut();
    expect(await loginAction(loginForm(email, "qualquer-senha-1"))).toMatchObject({ ok: false });

    signOut();
    const again = await callback();
    expect(again.headers.get("location")).toContain("/nutricao"); // o cadastro curto já deixou a conta pronta: segue para a tela pedida
    expect(request.cookies.has(SESSION_COOKIE)).toBe(true);
    const live = await db.select().from(sessions).where(and(eq(sessions.userId, user!.id), eq(sessions.method, "google")));
    expect(live.length).toBeGreaterThanOrEqual(2);

    // Excluir conta do Google sem senha: confirma pelo e-mail digitado.
    expect(await deleteAccount(form({ confirmation: "EXCLUIR", email: "errado@example.com" }))).toMatchObject({ ok: false });
    await expectRedirect(deleteAccount(form({ confirmation: "EXCLUIR", email })), "/entrar?conta=excluida");
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
  });

  it("e-mail já cadastrado: o Google confirma o dono e vincula à conta existente", async () => {
    const acc = await safeSignup();
    signOut();
    stubGoogle({ sub: "g-existente-1", email: acc.email });
    const res = await callback();
    expect(res.headers.get("location")).toContain("/onboarding");
    const [user] = await db.select().from(users).where(eq(users.email, acc.email));
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, user!.id))).toHaveLength(1);
  });
});

describe("sessões e caixa de saída de testes", () => {
  it("sair de todos os aparelhos encerra todas as sessões da conta", async () => {
    const acc = await safeSignup();
    const token = tokenFrom((await inbox(acc.email))[0]!.text, "/verificar-email");
    signOut();
    await expectRedirect(confirmEmailAction(form({ token })), "/onboarding");
    request.ip = freshIp();
    signOut();
    await expectRedirect(loginAction(loginForm(acc.email, acc.password)), "/hoje");
    const [user] = await db.select().from(users).where(eq(users.email, acc.email));
    expect((await db.select().from(sessions).where(eq(sessions.userId, user!.id))).length).toBe(2);
    await expectRedirect(logoutEverywhere(), "/entrar");
    expect(await db.select().from(sessions).where(eq(sessions.userId, user!.id))).toHaveLength(0);
  });

  it("a caixa de saída só abre com o segredo e só para endereços de teste", async () => {
    const acc = await safeSignup();
    const url = (to: string) => `http://localhost:3000/api/test/outbox?to=${encodeURIComponent(to)}`;
    expect((await outboxRoute(new NextRequest(url(acc.email)))).status).toBe(401);
    expect((await outboxRoute(new NextRequest(url(acc.email), { headers: { authorization: "Bearer errado" } }))).status).toBe(401);
    const auth = { authorization: `Bearer ${ENV.E2E_OUTBOX_SECRET}` };
    expect((await outboxRoute(new NextRequest(url("alguem@gmail.com"), { headers: auth }))).status).toBe(400);
    const ok = await outboxRoute(new NextRequest(url(acc.email), { headers: auth }));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { emails: Array<{ kind: string; text: string }> };
    expect(body.emails[0]).toMatchObject({ kind: "verificacao" });
    delete process.env.E2E_OUTBOX_SECRET;
    expect((await outboxRoute(new NextRequest(url(acc.email), { headers: auth }))).status).toBe(404);
    process.env.E2E_OUTBOX_SECRET = ENV.E2E_OUTBOX_SECRET;
  });
});
