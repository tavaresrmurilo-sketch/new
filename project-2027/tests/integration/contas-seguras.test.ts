import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { completeSignupAction, requestCodeAction, verifyCodeAction } from "@/app/(auth)/acesso-actions";
import { confirmEmailAction, loginAction, requestResetAction, resetPasswordAction } from "@/app/(auth)/actions";
import { logoutAction } from "@/app/(auth)/logout-action";
import { changePassword, deleteAccount, revokeOtherSessions, revokeSession, sendConfirmationCode, unlinkGoogleLogin } from "@/app/(app)/ajustes/actions";
import * as adminActions from "@/app/admin/actions";
import * as copiasActions from "@/app/admin/copias-actions";
import * as mfaActions from "@/app/admin/mfa-actions";
import { GET as googleCallback } from "@/app/api/auth/google/callback/route";
import { GET as googleStart } from "@/app/api/auth/google/route";
import { GET as exportData } from "@/app/api/export/route";
import { checkAdmin } from "@/lib/admin/auth";
import { emailKey } from "@/lib/auth/login-code";
import { getSession, SESSION_COOKIE } from "@/lib/auth/session";
import { createStarterProfile } from "@/lib/auth/signup";
import { newTotpSecret, totpAt, totpStep } from "@/lib/auth/totp";
import { encrypt } from "@/lib/crypto";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { authAttempts, emailLog, journalEntries, loginCodes, mfaFactors, oauthAccounts, pushSubscriptions, sessions, users } from "@/lib/db/schema";
import { saveSubscription } from "@/lib/push";
import { dailyCleanup } from "@/lib/reminders-runner";
import {
  actAs,
  birthDateForAge,
  expectRedirect,
  form,
  formToken,
  freshIp,
  lastCode,
  makeAdmin,
  newSession,
  oldPendingSignup,
  redirectTarget,
  shortSignupForm,
  signOut,
  signupByCode,
  today,
  uniqueEmail,
  type TestUser,
} from "./helpers";
import { request, settled } from "./request";

/**
 * Contas, sessões e painel sob ataque. Cada teste repete um ataque que já funcionou contra uma versão
 * anterior do app e exige que ele fracasse, sem atrapalhar a dona da conta. E-mails vão para a caixa
 * de saída de testes; nada sai para a rede.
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
const admins: string[] = [];

beforeAll(() => {
  for (const [k, v] of Object.entries(ENV)) {
    previous[k] = process.env[k];
    process.env[k] = v;
  }
});
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    throw new Error(`rede bloqueada nos testes: ${url}`);
  }));
});
afterAll(async () => {
  await settled();
  // Os arquivos de teste dividem o banco: ninguém criado aqui continua administrador.
  if (admins.length) await db.update(users).set({ role: "user" }).where(inArray(users.id, admins));
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.unstubAllGlobals();
});

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms);
const userRow = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0];
const sessionsOf = (id: string) => db.select().from(sessions).where(eq(sessions.userId, id));

async function inbox(to: string) {
  await settled();
  const rows = await db.select().from(emailLog).where(eq(emailLog.testTo, to.toLowerCase())).orderBy(desc(emailLog.id));
  return rows.map((r) => ({ kind: r.kind, ...(JSON.parse(r.testBody ?? "{}") as { subject: string; text: string }) }));
}
async function linkToken(to: string, path: string): Promise<string> {
  for (const mail of await inbox(to)) {
    const match = new RegExp(`${path}\\?token=([\\w-]+)`).exec(mail.text);
    if (match) return match[1]!;
  }
  throw new Error(`nenhum link ${path} para ${to}`);
}

/** Outro navegador, em outra rede. */
function elsewhere() {
  signOut();
  request.ip = freshIp();
}
async function enterWithCode(email: string): Promise<string | null> {
  elsewhere();
  await db.update(loginCodes).set({ createdAt: ago(60_000) }).where(eq(loginCodes.emailHash, emailKey(email)));
  expect(await requestCodeAction(form({ email, formToken: formToken(), website: "" }))).toMatchObject({ ok: true });
  try {
    throw new Error(JSON.stringify(await verifyCodeAction(form({ email, code: await lastCode(email) }))));
  } catch (error) {
    const target = redirectTarget(error);
    if (target === null) throw error;
    return target;
  }
}
async function passwordOpens(email: string, password: string): Promise<boolean> {
  elsewhere();
  try {
    const result = await loginAction(form({ email, password }));
    expect(result).toMatchObject({ ok: false });
    return false;
  } catch (error) {
    if (redirectTarget(error) === null) throw error;
    return true;
  }
}

function stubGoogle(sub: string, email: string) {
  const claims = { iss: "https://accounts.google.com", aud: ENV.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 600, email_verified: true, sub, email };
  const idToken = `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.assinatura`;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 })));
}
async function googleReturn(): Promise<string> {
  const res = await googleCallback(new NextRequest("http://localhost:3000/api/auth/google/callback?code=c&state=E", { headers: { cookie: "p27_google_login=E.V.%2Fhoje" } }));
  return new URL(res.headers.get("location")!).pathname + new URL(res.headers.get("location")!).search;
}

/** Conta com senha, já em uso (com perfil e um registro no diário), logada em um aparelho. */
async function accountInUse(values: Partial<typeof users.$inferInsert> = {}): Promise<TestUser> {
  const acc = await oldPendingSignup({ emailVerifiedAt: new Date(), verificationRequired: false, ...values });
  await createStarterProfile(acc.id, { birthDate: birthDateForAge(30), body: { weightKg: null, heightCm: null } });
  await db.insert(journalEntries).values({ userId: acc.id, date: today(), content: sealFor(acc.id)("Só meu") });
  const user: TestUser = { ...acc, token: "", ip: freshIp() };
  await newSession(user);
  return user;
}
async function newAdmin(): Promise<TestUser> {
  const user = await accountInUse();
  await makeAdmin(user);
  admins.push(user.id);
  return user;
}
const openedAt = (user: TestUser, at: Date) => db.update(sessions).set({ createdAt: at }).where(eq(sessions.userId, user.id));
const device = (n: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "p256dh-de-teste", auth: "auth-de-teste" } });
const devicesOf = async (id: string) => (await db.select({ endpoint: pushSubscriptions.endpoint }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, id))).map((d) => d.endpoint.split("/").pop()).sort();

describe("provar o e-mail não dá a ninguém o acesso preparado por outra pessoa", () => {
  const ATTACKER = "senha-forte-2027";
  /** Cadastro feito por outra pessoa com o e-mail da vítima, que nunca foi usado. */
  const leftBehind = () => oldPendingSignup({ email: uniqueEmail("vitima"), birthDate: birthDateForAge(15), guardianEmail: uniqueEmail("falso-responsavel"), guardianConsentAt: new Date(), guardianConfirmedAt: new Date() });

  it("pelo código: o cadastro alheio some, e a dona do e-mail faz o próprio, sem senha nem responsável de outra pessoa", async () => {
    const left = await leftBehind();
    expect(await enterWithCode(left.email)).toBe("/cadastro/concluir");
    expect(await userRow(left.id)).toBeUndefined();
    await expectRedirect(completeSignupAction(shortSignupForm()), "/hoje?bemvindo=1");
    const [mine] = await db.select().from(users).where(eq(users.email, left.email));
    expect(mine).toMatchObject({ passwordSet: false, guardianEmail: null, guardianConfirmedAt: null });
    expect(await passwordOpens(left.email, ATTACKER)).toBe(false);
  });

  it("pelo link de confirmação aberto em outro navegador", async () => {
    const left = await leftBehind();
    const token = await linkToken(left.email, "/verificar-email");
    elsewhere();
    await expectRedirect(confirmEmailAction(form({ token })), "/cadastro/concluir");
    expect(await userRow(left.id)).toBeUndefined();
    expect(await passwordOpens(left.email, ATTACKER)).toBe(false);
  });

  it("pelo Google", async () => {
    const left = await leftBehind();
    elsewhere();
    stubGoogle("g-da-vitima", left.email);
    expect(await googleReturn()).toBe("/cadastro/google");
    expect(await userRow(left.id)).toBeUndefined();
  });

  it("pela recuperação de senha", async () => {
    const left = await leftBehind();
    elsewhere();
    await requestResetAction(form({ email: left.email }));
    const token = await linkToken(left.email, "/redefinir-senha");
    await expectRedirect(resetPasswordAction(form({ token, password: "minha-senha-2027", confirm: "minha-senha-2027" })), "/cadastro/concluir");
    expect(await userRow(left.id)).toBeUndefined();
    expect(await passwordOpens(left.email, "minha-senha-2027")).toBe(false);
  });

  it("conta em uso com o e-mail nunca confirmado: os dados e o responsável ficam; senha, aparelhos e Google antigos deixam de abrir", async () => {
    const guardian = uniqueEmail("responsavel");
    const user = await accountInUse({ emailVerifiedAt: null, guardianEmail: guardian, guardianConfirmedAt: new Date() });
    await db.insert(oauthAccounts).values({ userId: user.id, provider: "google", subject: `g-de-outro-${user.id}`, email: "outra.pessoa@example.com" });
    const [old] = await sessionsOf(user.id);
    await saveSubscription({ userId: user.id, sessionId: old!.id }, device(`velho-${user.id}`), null);

    expect(await enterWithCode(user.email)).toBe("/hoje?acesso=renovado");
    expect(await userRow(user.id)).toMatchObject({ passwordSet: false, guardianEmail: guardian, guardianConfirmedAt: expect.any(Date), emailVerifiedAt: expect.any(Date) });
    expect(await db.select().from(journalEntries).where(eq(journalEntries.userId, user.id))).toHaveLength(1);
    const live = await sessionsOf(user.id);
    expect(live).toHaveLength(1);
    expect(live[0]!.id).not.toBe(old!.id);
    expect(await devicesOf(user.id)).toEqual([]);
    expect(await db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, user.id))).toHaveLength(0);
    expect(await passwordOpens(user.email, user.password)).toBe(false);
    // Da próxima vez, o e-mail já está confirmado: nada é desligado.
    expect(await enterWithCode(user.email)).toBe("/hoje");
    expect(await sessionsOf(user.id)).toHaveLength(2);
  });

  it("conta suspensa: nem o código nem o Google devolvem o acesso, e nada é apagado", async () => {
    // Um cadastro nunca usado sumiria com a prova do e-mail; suspenso, ele fica (senão a suspensão acabaria).
    const left = await leftBehind();
    const inUse = await accountInUse({ emailVerifiedAt: null });
    await db.update(users).set({ suspendedAt: new Date() }).where(inArray(users.id, [left.id, inUse.id]));
    for (const account of [left, inUse]) {
      const before = await userRow(account.id);
      elsewhere();
      stubGoogle(`g-suspensa-${account.id}`, account.email);
      expect(await googleReturn()).toBe("/entrar?google=suspensa");
      expect(request.cookies.has(SESSION_COOKIE)).toBe(false);
      elsewhere();
      expect(await requestCodeAction(form({ email: account.email, formToken: formToken(), website: "" }))).toMatchObject({ ok: true });
      expect(await verifyCodeAction(form({ email: account.email, code: await lastCode(account.email) }))).toMatchObject({ ok: false, error: expect.stringMatching(/suspensa/) });
      expect(await userRow(account.id)).toEqual(before);
      expect(await db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, account.id))).toHaveLength(0);
    }
  });

  it("depois do Google, o endereço de retorno não leva a outro site", async () => {
    const user = await accountInUse();
    for (const [next, expected] of [["/\t/externo.example", "/hoje"], ["/.//externo.example", "/hoje"], ["//externo.example", "/hoje"], ["https://externo.example/", "/hoje"], ["/agenda?d=2026-12-22", "/agenda?d=2026-12-22"]] as const) {
      elsewhere();
      const start = await googleStart(new NextRequest(`http://localhost:3000/api/auth/google?next=${encodeURIComponent(next)}`));
      expect(new URL(start.headers.get("location")!).origin).toBe("https://accounts.google.com");
      const cookie = start.cookies.get("p27_google_login")!.value;
      stubGoogle(`g-retorno-${user.id}`, user.email);
      const back = await googleCallback(new NextRequest(`http://localhost:3000/api/auth/google/callback?code=c&state=${cookie.split(".")[0]}`, { headers: { cookie: `p27_google_login=${cookie}` } }));
      expect(back.headers.get("location"), next).toBe(`http://localhost:3000${expected}`);
    }
  });

  it("conta em uso: o link de confirmação só vale no navegador em que a pessoa está na conta, e aí nada muda", async () => {
    const user = await accountInUse({ emailVerifiedAt: null });
    const token = await linkToken(user.email, "/verificar-email");
    elsewhere();
    expect(await confirmEmailAction(form({ token }))).toMatchObject({ ok: false, error: expect.stringMatching(/Entre na sua conta neste navegador/) });
    expect((await userRow(user.id))!.emailVerifiedAt).toBeNull();
    actAs(user);
    await expectRedirect(confirmEmailAction(form({ token })), "/hoje?email=confirmado");
    expect(request.cookies.get(SESSION_COOKIE)).toBe(user.token);
    expect(await userRow(user.id)).toMatchObject({ passwordSet: true, emailVerifiedAt: expect.any(Date) });
    expect(await passwordOpens(user.email, user.password)).toBe(true);
  });
});

describe("pedidos simultâneos não passam dos limites", () => {
  /** Muitos pedidos ao mesmo tempo, cada um de uma rede. */
  const burst = <T>(n: number, run: (i: number) => Promise<T>) =>
    Promise.all(
      Array.from({ length: n }, (_, i) => {
        request.ip = freshIp();
        return run(i);
      }),
    );

  it("60 senhas ao mesmo tempo: só 5 são conferidas, e nem a certa passa depois", async () => {
    const user = await accountInUse();
    elsewhere();
    const results = await burst(60, (i) => loginAction(form({ email: user.email, password: `chute-${i}-x9` })));
    expect(results.filter((r) => !r.ok && /incorretos/.test(r.error))).toHaveLength(5);
    expect(results.filter((r) => !r.ok && /Muitas tentativas/.test(r.error))).toHaveLength(55);
    expect(await passwordOpens(user.email, user.password)).toBe(false);
  });

  it("30 códigos pedidos ao mesmo tempo: um e-mail; 20 pedidos de nova senha: três", async () => {
    const email = uniqueEmail("alvo");
    elsewhere();
    const asked = await burst(30, () => requestCodeAction(form({ email, formToken: formToken(), website: "" })));
    expect(asked.filter((r) => r.ok)).toHaveLength(1);
    expect(await inbox(email)).toHaveLength(1);

    const user = await accountInUse();
    elsewhere();
    await burst(20, () => requestResetAction(form({ email: user.email })));
    expect(await inbox(user.email)).toHaveLength(3);
  });

  it("40 códigos do autenticador ao mesmo tempo: só 5 são conferidos", async () => {
    const admin = await newAdmin();
    await newSession(admin);
    const results = await burst(40, (i) => mfaActions.verifyMfaAction(form({ code: String(100_000 + i) })));
    expect(results.filter((r) => !r.ok && !/Muitos códigos errados/.test(r.error))).toHaveLength(5);
  });

  it("trocar de endereço dentro da mesma rede IPv6 não zera o limite", async () => {
    elsewhere();
    const network = freshIp().replace("::1", "");
    const results = [];
    for (let i = 0; i < 27; i++) {
      request.ip = `${network}:${i.toString(16)}:a:b:c`;
      results.push(await loginAction(form({ email: uniqueEmail("rede"), password: "qualquer-1" })));
    }
    expect(results.filter((r) => !r.ok && /incorretos/.test(r.error))).toHaveLength(25);
    expect(results.at(-1)).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas tentativas/) });
  });

  it("a cópia dos dados tem limite por hora", async () => {
    const user = await accountInUse();
    actAs(user);
    const status = (await Promise.all(Array.from({ length: 12 }, () => exportData()))).map((r) => r.status);
    expect(status.filter((s) => s === 200)).toHaveLength(10);
    expect(status.filter((s) => s === 429)).toHaveLength(2);
  });
});

describe("um aparelho aberto ou um cookie copiado não bastam para tomar a conta", () => {
  it("conta sem senha com login antigo: criar senha e excluir a conta pedem o código enviado ao e-mail", async () => {
    const user = await signupByCode();
    await openedAt(user, ago(20 * DAY));
    actAs(user);
    const create = (code = "") => changePassword(form({ next: "nova-senha-2027", confirm: "nova-senha-2027", identityCode: code }));
    expect(await create()).toMatchObject({ ok: false, error: expect.stringMatching(/Enviar código/) });
    expect(await deleteAccount(form({ confirmation: "EXCLUIR", email: user.email }))).toMatchObject({ ok: false, error: expect.stringMatching(/Enviar código/) });

    // Um código para entrar na conta não confirma a mudança (nem o contrário).
    await db.update(loginCodes).set({ createdAt: ago(60_000) }).where(eq(loginCodes.emailHash, emailKey(user.email)));
    await requestCodeAction(form({ email: user.email, formToken: formToken(), website: "" }));
    expect(await create(await lastCode(user.email))).toMatchObject({ ok: false });
    expect(await sendConfirmationCode()).toMatchObject({ ok: true });
    const code = await lastCode(user.email);
    expect((await inbox(user.email))[0]!.subject).toBe(`${code} é o código para confirmar a mudança na sua conta`);
    expect(await verifyCodeAction(form({ email: user.email, code }))).toMatchObject({ ok: false });
    expect((await userRow(user.id))!.passwordSet).toBe(false);

    // Erro de digitação na senha nova não gasta o código.
    expect(await changePassword(form({ next: "nova-senha-2027", confirm: "outra", identityCode: code }))).toMatchObject({ ok: false });
    expect(await create(code)).toMatchObject({ ok: true });
    expect((await userRow(user.id))!.passwordSet).toBe(true);
    expect((await inbox(user.email))[0]).toMatchObject({ kind: "senha_alterada" });
  });

  it("quem acabou de entrar não precisa de código", async () => {
    const user = await signupByCode();
    actAs(user);
    expect(await changePassword(form({ next: "nova-senha-2027", confirm: "nova-senha-2027" }))).toMatchObject({ ok: true });
    const other = await signupByCode();
    actAs(other);
    expect(await deleteAccount(form({ confirmation: "EXCLUIR", email: user.email }))).toMatchObject({ ok: false, error: expect.stringMatching(/e-mail da conta/) });
    await expectRedirect(deleteAccount(form({ confirmation: "EXCLUIR", email: other.email })), "/entrar?conta=excluida");
    expect(await userRow(other.id)).toBeUndefined();
  });

  it("sem envio de e-mails, a conta sem senha confirma entrando de novo", async () => {
    const user = await signupByCode();
    await openedAt(user, ago(DAY));
    actAs(user);
    delete process.env.EMAIL_PROVIDER;
    delete process.env.BREVO_API_KEY;
    try {
      expect(await sendConfirmationCode()).toMatchObject({ ok: false });
      expect(await changePassword(form({ next: "nova-senha-2027", confirm: "nova-senha-2027" }))).toMatchObject({ ok: false, error: expect.stringMatching(/saia, entre de novo/) });
    } finally {
      Object.assign(process.env, ENV);
    }
  });

  it("conta com senha: trocar a senha e excluir a conta dividem o mesmo limite de erros", async () => {
    const user = await accountInUse();
    actAs(user);
    const change = (current: string) => changePassword(form({ current, next: "nova-senha-2027", confirm: "nova-senha-2027" }));
    for (let i = 0; i < 3; i++) expect(await change(`errada-${i}`)).toMatchObject({ ok: false, error: "Senha atual incorreta." });
    for (let i = 0; i < 2; i++) expect(await deleteAccount(form({ confirmation: "EXCLUIR", password: `errada-${i}` }))).toMatchObject({ ok: false, error: "Senha atual incorreta." });
    expect(await change(user.password)).toMatchObject({ ok: false, error: expect.stringMatching(/Aguarde 15 minutos/) });
    await expect(deleteAccount(form({ confirmation: "EXCLUIR", password: user.password }))).resolves.toMatchObject({ ok: false });
  });

  it("Google de outro e-mail: só logo depois de entrar, com aviso; a nova senha desvincula", async () => {
    const user = await accountInUse();
    const foreign = { sub: `g-estranho-${user.id}`, email: "outra.pessoa@example.com" };
    const linkedTo = () => db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, user.id));
    await openedAt(user, ago(3_600_000));
    actAs(user);
    stubGoogle(foreign.sub, foreign.email);
    expect(await googleReturn()).toBe("/ajustes?google_login=confirmar");
    expect(await linkedTo()).toHaveLength(0);
    // O Google do próprio e-mail da conta pode ser vinculado a qualquer momento.
    stubGoogle(`g-meu-${user.id}`, user.email);
    expect(await googleReturn()).toMatch(/^\/ajustes\?google_login=vinculado/);

    await newSession(user);
    stubGoogle(foreign.sub, foreign.email);
    expect(await googleReturn()).toMatch(/^\/ajustes\?google_login=vinculado/);
    expect(await linkedTo()).toHaveLength(2);
    expect((await inbox(user.email))[0]).toMatchObject({ kind: "seguranca", subject: "Uma conta Google foi vinculada à sua conta", text: expect.stringMatching(/ou•••@example\.com/) });

    elsewhere();
    await requestResetAction(form({ email: user.email }));
    const token = await linkToken(user.email, "/redefinir-senha");
    await expectRedirect(resetPasswordAction(form({ token, password: "nova-senha-2027", confirm: "nova-senha-2027" })), "/hoje?senha=alterada");
    expect((await linkedTo()).map((g) => g.email)).toEqual([user.email]);
    elsewhere();
    stubGoogle(foreign.sub, foreign.email);
    expect(await googleReturn()).toBe("/cadastro/google");
    expect(request.cookies.has(SESSION_COOKIE)).toBe(false);
  });

  it("desvincular o Google sem ter senha: o código por e-mail continua abrindo a conta", async () => {
    const user = await signupByCode();
    await db.insert(oauthAccounts).values({ userId: user.id, provider: "google", subject: `g-unico-${user.id}`, email: user.email });
    actAs(user);
    expect(await unlinkGoogleLogin()).toMatchObject({ ok: true, message: expect.stringMatching(/código enviado/) });
    expect(await enterWithCode(user.email)).toBe("/hoje");
  });
});

describe("sessões", () => {
  it("acabam depois de 30 dias sem uso e, mesmo em uso, depois de 180 dias", async () => {
    const user = await accountInUse();
    actAs(user);
    await openedAt(user, ago(179 * DAY));
    expect(await getSession()).not.toBeNull();
    await openedAt(user, ago(181 * DAY));
    expect(await getSession()).toBeNull();
    await db.update(sessions).set({ createdAt: ago(DAY), expiresAt: ago(1000) }).where(eq(sessions.userId, user.id));
    expect(await getSession()).toBeNull();

    // A limpeza diária apaga as duas e deixa a que vale.
    await newSession(user);
    const [, second] = await db.insert(sessions).values([
      { userId: user.id, tokenHash: `antiga-${user.id}`, expiresAt: new Date(Date.now() + DAY), createdAt: ago(200 * DAY) },
      { userId: user.id, tokenHash: `vale-${user.id}`, expiresAt: new Date(Date.now() + DAY) },
    ]).returning({ id: sessions.id });
    await dailyCleanup();
    const left = await sessionsOf(user.id);
    expect(left).toHaveLength(2);
    expect(left.map((s) => s.id)).toContain(second!.id);
  });

  it("sair desliga as notificações deste aparelho; entrar de novo no mesmo navegador não deixa sessão esquecida", async () => {
    const user = await accountInUse();
    actAs(user);
    const here = (await getSession())!.sessionId;
    await saveSubscription({ userId: user.id, sessionId: here }, device(`celular-${user.id}`), null);
    // Entrar de novo sem ter saído: uma sessão só, e o aparelho continua recebendo os avisos.
    await expectRedirect(loginAction(form({ email: user.email, password: user.password })), "/hoje");
    const [only, ...rest] = await sessionsOf(user.id);
    expect(rest).toEqual([]);
    expect(only!.id).not.toBe(here);
    expect(await devicesOf(user.id)).toEqual([`celular-${user.id}`]);
    await expectRedirect(logoutAction(), "/entrar");
    expect(await sessionsOf(user.id)).toHaveLength(0);
    expect(await devicesOf(user.id)).toEqual([]);
  });

  it("entrar com outra conta no mesmo navegador encerra a anterior e as notificações dela", async () => {
    const [ana, bia] = [await accountInUse(), await accountInUse()];
    actAs(ana);
    await saveSubscription({ userId: ana.id, sessionId: (await getSession())!.sessionId }, device(`ana-${ana.id}`), null);
    await expectRedirect(loginAction(form({ email: bia.email, password: bia.password })), "/hoje");
    expect(await sessionsOf(ana.id)).toHaveLength(0);
    expect(await devicesOf(ana.id)).toEqual([]);
  });

  it("desconectar um aparelho, os outros, trocar a senha e suspender: sessão e notificações acabam juntas", async () => {
    const user = await accountInUse();
    const ids: Record<string, string> = {};
    for (const name of ["a", "b", "c"]) {
      await newSession(user);
      ids[name] = (await getSession())!.sessionId;
      await saveSubscription({ userId: user.id, sessionId: ids[name]! }, device(`${name}-${user.id}`), null);
    }
    await newSession(user);
    const here = (await getSession())!.sessionId;
    await saveSubscription({ userId: user.id, sessionId: here }, device(`daqui-${user.id}`), null);
    const names = async () => (await devicesOf(user.id)).map((n) => n!.replace(`-${user.id}`, ""));

    await revokeSession(ids.a!);
    expect(await names()).toEqual(["b", "c", "daqui"]);
    await revokeOtherSessions();
    expect(await names()).toEqual(["daqui"]);
    expect((await sessionsOf(user.id)).map((s) => s.id)).toEqual([here]);

    const admin = await newAdmin();
    actAs(admin);
    expect(await adminActions.setUserSuspended(user.id, true)).toMatchObject({ ok: true });
    expect(await sessionsOf(user.id)).toHaveLength(0);
    expect(await devicesOf(user.id)).toEqual([]);
    // Suspensa: nem a recuperação de senha devolve o acesso.
    elsewhere();
    await requestResetAction(form({ email: user.email }));
    const token = await linkToken(user.email, "/redefinir-senha");
    expect(await resetPasswordAction(form({ token, password: "nova-senha-2027", confirm: "nova-senha-2027" }))).toMatchObject({ ok: false, error: expect.stringMatching(/suspensa/) });
    expect(await sessionsOf(user.id)).toHaveLength(0);
  });
});

describe("painel administrativo", () => {
  it("cookie copiado antes da verificação não ganha o acesso ao painel quando a pessoa se verifica", async () => {
    const admin = await accountInUse();
    admins.push(admin.id);
    const secret = newTotpSecret();
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    await db.insert(mfaFactors).values({ userId: admin.id, secretEnc: encrypt(secret), confirmedAt: new Date() });
    const copied = admin.token;
    actAs(admin);
    await expectRedirect(mfaActions.verifyMfaAction(form({ code: totpAt(secret, totpStep(Date.now())) })), "/admin");
    expect(await checkAdmin()).toMatchObject({ ok: true });
    elsewhere();
    request.cookies.set(SESSION_COOKIE, copied);
    expect(await checkAdmin()).toEqual({ ok: false, reason: "sem_sessao" });
    expect(await getSession()).toBeNull();
  });

  it("mudar papéis, excluir contas e liberar a IA pedem uma verificação de poucos minutos", async () => {
    const admin = await newAdmin();
    const person = await accountInUse();
    await db.update(sessions).set({ mfaVerifiedAt: ago(3 * 3_600_000) }).where(eq(sessions.userId, admin.id));
    actAs(admin);
    await expectRedirect(adminActions.setUserRole(person.id, "admin"), `/admin/verificar?confirmar=1&next=${encodeURIComponent(`/admin/usuarios/${person.id}`)}`);
    await expectRedirect(adminActions.deleteUserAccount(form({ id: person.id, confirm: person.email })), /^\/admin\/verificar\?confirmar=1/);
    await expectRedirect(adminActions.enableExternalAi(form({})), /^\/admin\/verificar\?confirmar=1/);
    expect(await userRow(person.id)).toMatchObject({ role: "user" });
    // O dia a dia do painel continua com a verificação de até 12 horas.
    expect(await adminActions.setUserPlan(person.id, "premium")).toMatchObject({ ok: true });
  });

  it("um administrador só exclui a própria conta com a senha e a verificação recente", async () => {
    const admin = await newAdmin();
    await db.update(sessions).set({ mfaVerifiedAt: ago(3 * 3_600_000) }).where(eq(sessions.userId, admin.id));
    actAs(admin);
    expect(await deleteAccount(form({ confirmation: "EXCLUIR", password: admin.password }))).toMatchObject({ ok: false, error: expect.stringMatching(/administra o app/) });
    expect(await userRow(admin.id)).toBeDefined();
  });

  it("mudanças no acesso ao painel avisam todos os administradores por e-mail; o resto, não", async () => {
    const [admin, colleague] = [await newAdmin(), await newAdmin()];
    const person = await accountInUse();
    actAs(admin);
    await adminActions.setUserPlan(person.id, "premium");
    expect((await inbox(colleague.email)).filter((m) => m.kind === "seguranca")).toHaveLength(0);
    expect(await adminActions.setUserRole(person.id, "admin")).toMatchObject({ ok: true });
    admins.push(person.id);
    for (const to of [admin.email, colleague.email, person.email]) {
      expect((await inbox(to))[0]).toMatchObject({ kind: "seguranca", subject: "Nova conta administradora", text: expect.stringMatching(/tornou outra conta administradora/) });
    }
    // O aviso não diz qual conta foi nem traz o código de ativação.
    expect((await inbox(colleague.email))[0]!.text).not.toContain(person.email);
  });

  describe("todas as ações do painel", () => {
    // claimFirstAdmin é a exceção: só vale sem nenhum administrador e com o token do servidor (admin.test.ts).
    const actions = Object.entries({ ...adminActions, ...copiasActions, ...mfaActions }).filter(([name]) => name !== "claimFirstAdmin") as Array<[string, (...args: unknown[]) => Promise<unknown>]>;
    /** Usadas pela própria tela de verificação, antes de a sessão estar verificada. */
    const VERIFYING = ["verifyMfaAction", "confirmWithCodeAction", "verifyServerTokenAction", "passkeyLoginOptionsAction", "passkeyLoginAction"];
    let person: TestUser;
    /** Os mesmos argumentos servem para as ações que recebem um formulário e para as que recebem o id. */
    const outcome = async (run: (...args: unknown[]) => Promise<unknown>) => {
      const hybrid = Object.assign(form({ id: person.id, confirm: person.email, email: person.email }), { toString: () => person.id });
      try {
        return { returned: await run(hybrid, true, true) };
      } catch (error) {
        return { digest: String((error as { digest?: string }).digest ?? error) };
      }
    };
    beforeAll(async () => {
      person = await accountInUse();
    });

    it("são muitas (a lista vem dos próprios arquivos)", () => expect(actions.length).toBeGreaterThan(30));

    it.each(actions)("%s: conta comum recebe 404, sem login vai para a entrada, sem verificação não passa", async (name, run) => {
      actAs(person);
      expect(await outcome(run), "conta comum").toEqual({ digest: expect.stringContaining("404") });
      elsewhere();
      expect(await outcome(run), "sem login").toEqual({ digest: expect.stringContaining("/entrar") });
      if (VERIFYING.includes(name)) return;
      const admin = await unverifiedAdmin();
      actAs(admin);
      expect(await outcome(run), "sem verificação").toEqual({ digest: expect.stringContaining("/admin/verificar") });
    });

    let cached: TestUser | null = null;
    async function unverifiedAdmin(): Promise<TestUser> {
      if (!cached) {
        cached = await newAdmin();
        await newSession(cached);
      }
      return cached;
    }

    it("e nada mudou na conta de quem foi alvo", async () => {
      expect(await userRow(person.id)).toMatchObject({ role: "user", suspendedAt: null });
      expect(await sessionsOf(person.id)).not.toHaveLength(0);
    });
  });
});

describe("a recuperação de senha não revela quem tem conta", () => {
  it("responde antes de o e-mail começar a sair: nem o texto nem o tempo dizem se a conta existe", async () => {
    // Domínio que não é de teste: passa pelo mesmo caminho da produção, com a Brevo simulada e lenta.
    const email = `pessoa.${Date.now().toString(36)}@provedor-real.com.br`;
    await oldPendingSignup({ emailVerifiedAt: new Date() }).then((acc) => db.update(users).set({ email }).where(eq(users.id, acc.id)));
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      await gate;
      sent.push(String((JSON.parse(String(init.body)) as { to: Array<{ email: string }> }).to[0]!.email));
      return new Response(JSON.stringify({ messageId: "<x@relay>" }), { status: 201 });
    }));
    elsewhere();
    // Com o provedor parado, a resposta chega do mesmo jeito.
    const exists = await requestResetAction(form({ email }));
    const missing = await requestResetAction(form({ email: `ninguem.${Date.now().toString(36)}@provedor-real.com.br` }));
    expect(exists).toEqual(missing);
    expect(sent).toEqual([]);
    open();
    await settled();
    expect(sent).toEqual([email]);
    await db.delete(users).where(eq(users.email, email));
    await db.delete(emailLog).where(and(eq(emailLog.kind, "nova_senha"), sql`${emailLog.testTo} is null`));
  });
});

it("nenhuma chave de limite guarda e-mail ou endereço de rede em claro", async () => {
  const keys = (await db.selectDistinct({ key: authAttempts.key }).from(authAttempts)).map((r) => r.key).join("\n");
  expect(keys).not.toMatch(/@|fd00|provedor-real/);
});
