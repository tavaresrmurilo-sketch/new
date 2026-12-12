import { count, eq, gte, like } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { loginAction, registerAction } from "@/app/(auth)/actions";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { authAttempts, users } from "@/lib/db/schema";
import { birthDateForAge, expectRedirect, formToken, freshIp, register, signOut, signupForm, uniqueEmail } from "./helpers";
import { request } from "./request";

async function attempt(overrides: Record<string, string | string[] | undefined>, ip = freshIp()) {
  signOut();
  request.ip = ip;
  return registerAction(signupForm(overrides));
}

async function userByEmail(email: string) {
  const [row] = await db.select().from(users).where(eq(users.email, email));
  return row;
}

afterEach(() => {
  process.env.SIGNUP_MODE = "aberto";
  process.env.SIGNUP_CODE = "";
  process.env.SIGNUP_HOURLY_LIMIT = "";
});

describe("cadastro aberto ao público", () => {
  it("qualquer pessoa cria a conta sem código de convite e já entra logada", async () => {
    const user = await register();
    const row = await userByEmail(user.email);
    expect(row?.termsAcceptedAt).toBeInstanceOf(Date);
    expect(row?.healthConsentAt).toBeInstanceOf(Date);
    expect(row?.guardianConsentAt).toBeNull();
    expect(row?.passwordHash).not.toContain("senha");
    expect(request.cookies.get(SESSION_COOKIE)).toBe(user.token);
  });

  it("menores de 13 anos não podem criar conta", async () => {
    const email = uniqueEmail("crianca");
    const result = await attempt({ email, birthDate: birthDateForAge(12) });
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/13 anos/) });
    expect(await userByEmail(email)).toBeUndefined();
  });

  it("de 13 a 17 anos, exige a ciência do responsável e registra o consentimento", async () => {
    const email = uniqueEmail("adolescente");
    const without = await attempt({ email, birthDate: birthDateForAge(15) });
    expect(without).toMatchObject({ ok: false, error: expect.stringMatching(/responsável/) });
    expect(await userByEmail(email)).toBeUndefined();

    const teen = await register({ email, birthDate: birthDateForAge(15), guardianConsent: "on" });
    expect((await userByEmail(teen.email))?.guardianConsentAt).toBeInstanceOf(Date);
  });

  it("exige aceitar os termos e o uso dos dados de saúde", async () => {
    expect(await attempt({ acceptTerms: undefined })).toMatchObject({ ok: false, error: expect.stringMatching(/Termos/) });
    expect(await attempt({ healthConsent: undefined })).toMatchObject({ ok: false, error: expect.stringMatching(/dados de saúde/) });
  });

  it("recusa senha fraca, e-mail temporário e e-mail já cadastrado", async () => {
    expect(await attempt({ password: "abcdefgh" })).toMatchObject({ ok: false, error: expect.stringMatching(/letras e números/) });
    const temp = uniqueEmail("temp").replace("@example.com", "@mailinator.com");
    expect(await attempt({ email: temp })).toMatchObject({ ok: false, error: expect.stringMatching(/temporários/) });
    const existing = await register();
    expect(await attempt({ email: existing.email.toUpperCase() })).toMatchObject({ ok: false, error: "Já existe uma conta com este e-mail." });
  });
});

describe("proteção contra cadastros abusivos", () => {
  it("campo-isca preenchido, envio instantâneo ou token adulterado são barrados sem criar conta", async () => {
    const generic = { ok: false, error: expect.stringMatching(/Não foi possível criar a conta/) };
    const e1 = uniqueEmail("robo");
    expect(await attempt({ email: e1, website: "https://spam.example" })).toMatchObject(generic);
    const e2 = uniqueEmail("robo");
    expect(await attempt({ email: e2, formToken: formToken(500) })).toMatchObject(generic);
    const e3 = uniqueEmail("robo");
    expect(await attempt({ email: e3, formToken: `${Date.now() - 10_000}.assinatura-falsa` })).toMatchObject(generic);
    expect(await attempt({ formToken: formToken(3 * 60 * 60 * 1000) })).toMatchObject({ ok: false, error: expect.stringMatching(/Recarregue/) });
    for (const e of [e1, e2, e3]) expect(await userByEmail(e)).toBeUndefined();
  });

  it("depois de 10 falhas na mesma hora, o IP fica bloqueado (mesmo com dados válidos)", async () => {
    const ip = freshIp();
    for (let i = 0; i < 10; i++) await attempt({ website: "isca" }, ip);
    const email = uniqueEmail("bloqueado");
    expect(await attempt({ email }, ip)).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas tentativas/) });
    expect(await userByEmail(email)).toBeUndefined();
    // Outra rede continua podendo se cadastrar.
    await register({}, freshIp());
  });

  it("no máximo 8 contas por dia a partir da mesma rede", async () => {
    const ip = freshIp();
    for (let i = 0; i < 8; i++) await register({}, ip);
    expect(await attempt({}, ip)).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas contas/) });
  });

  it("limite global de contas novas por hora (SIGNUP_HOURLY_LIMIT)", async () => {
    // Mesmo critério da regra: contas criadas na última hora.
    const [row] = await db.select({ total: count() }).from(users).where(gte(users.createdAt, new Date(Date.now() - 3_600_000)));
    process.env.SIGNUP_HOURLY_LIMIT = String(row!.total);
    expect(await attempt({})).toMatchObject({ ok: false, error: expect.stringMatching(/Muitos cadastros neste momento/) });
    process.env.SIGNUP_HOURLY_LIMIT = String(row!.total + 1);
    await register();
  });

  it("modo convite (código sem diferenciar maiúsculas) e modo fechado", async () => {
    process.env.SIGNUP_MODE = "convite";
    process.env.SIGNUP_CODE = "Saude-2027";
    expect(await attempt({})).toMatchObject({ ok: false, error: "Código de convite inválido." });
    expect(await attempt({ code: "errado" })).toMatchObject({ ok: false, error: "Código de convite inválido." });
    await register({ code: "saude-2027" });

    process.env.SIGNUP_MODE = "fechado";
    expect(await attempt({ code: "saude-2027" })).toMatchObject({ ok: false, error: expect.stringMatching(/fechados/) });
  });

  it("IP e e-mail nunca são gravados em texto: só um HMAC curto como chave dos limites", async () => {
    const ip = "198.51.100.77";
    const email = uniqueEmail("privacidade");
    await attempt({ email, website: "isca" }, ip);
    signOut();
    request.ip = ip;
    const login = new FormData();
    login.set("email", email);
    login.set("password", "senha-errada-1");
    await loginAction(login);
    const leaked = await db.select().from(authAttempts).where(like(authAttempts.key, `%${ip}%`));
    expect(leaked).toHaveLength(0);
    const leakedEmail = await db.select().from(authAttempts).where(like(authAttempts.key, `%${email}%`));
    expect(leakedEmail).toHaveLength(0);
  });
});

describe("login", () => {
  it("mensagem genérica para senha errada, bloqueio após 5 erros e entrada com a senha certa", async () => {
    const user = await register();
    signOut();
    request.ip = freshIp();
    const credentials = (password: string) => {
      const fd = new FormData();
      fd.set("email", user.email);
      fd.set("password", password);
      fd.set("next", "/nutricao");
      return fd;
    };
    expect(await loginAction(credentials("errada-123"))).toEqual({ ok: false, error: "E-mail ou senha incorretos." });
    const unknown = new FormData();
    unknown.set("email", uniqueEmail("ninguem"));
    unknown.set("password", "qualquer-123");
    expect(await loginAction(unknown)).toEqual({ ok: false, error: "E-mail ou senha incorretos." });

    await expectRedirect(loginAction(credentials(user.password)), "/nutricao");
    expect(request.cookies.get(SESSION_COOKIE)).toBeTruthy();

    signOut();
    for (let i = 0; i < 4; i++) await loginAction(credentials("errada-123"));
    expect(await loginAction(credentials(user.password))).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas tentativas/) });
  });

  it("redirecionamento só para caminhos internos (sem open redirect)", async () => {
    const user = await register();
    signOut();
    request.ip = freshIp();
    const fd = new FormData();
    fd.set("email", user.email);
    fd.set("password", user.password);
    fd.set("next", "//evil.example/roubo");
    await expectRedirect(loginAction(fd), "/hoje");
  });
});
