import { readFileSync } from "node:fs";
import { and, desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import { loginAction } from "@/app/(auth)/actions";
import { setUserRole, toggleFlag } from "@/app/admin/actions";
import {
  confirmMfaSetupAction,
  passkeyLoginAction,
  passkeyLoginOptionsAction,
  passkeyRegisterAction,
  passkeyRegisterOptionsAction,
  regenerateRecoveryCodesAction,
  renamePasskeyAction,
  revokePasskeyAction,
  verifyMfaAction,
  verifyServerTokenAction,
} from "@/app/admin/mfa-actions";
import { GET as exportData } from "@/app/api/export/route";
import { requireAdmin } from "@/lib/admin/auth";
import { adminSecurity, recoveryCodesLeft, startTotpSetup, TOTP_PENDING_MINUTES } from "@/lib/admin/mfa";
import { listPasskeys, MAX_PASSKEYS, purgePasskeys } from "@/lib/admin/passkeys";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { matchTotp, totpAt, totpStep } from "@/lib/auth/totp";
import { encrypt, hashToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { actAs, createUser, expectRedirect, form, type TestUser } from "./helpers";
import { request } from "./request";
import { anotherKey, SoftAuthenticator, type Tamper } from "./soft-authenticator";

const ORIGIN = "https://painel.example.com";
const TOKEN = "token-do-servidor-para-testes-0123456789";
const REFUSED = { ok: false } as const;

let owner: TestUser;
let other: TestUser;
let person: TestUser;
let iphone: SoftAuthenticator;
let codes: string[] = [];

async function expectNotFound(run: Promise<unknown>) {
  try {
    await run;
  } catch (error) {
    expect(String((error as { digest?: string }).digest ?? "")).toContain("404");
    return;
  }
  throw new Error("Esperava 404");
}

/** Outro login da mesma conta (como outro navegador): sessão nova, sem verificação. */
async function newSession(user: TestUser): Promise<void> {
  request.cookies.clear();
  request.ip = user.ip;
  await expectRedirect(loginAction(form({ email: user.email, password: user.password })), /\/(hoje|admin|onboarding)/);
  user.token = request.cookies.get(SESSION_COOKIE)!;
}

const sessionIdOf = async (user: TestUser) => (await db.select({ id: t.sessions.id }).from(t.sessions).where(eq(t.sessions.tokenHash, hashToken(user.token))))[0]!.id;
const security = async (user: TestUser) => adminSecurity(user.id, await sessionIdOf(user));
const age = async (user: TestUser, minutes: number) => db.update(t.sessions).set({ mfaVerifiedAt: new Date(Date.now() - minutes * 60_000) }).where(eq(t.sessions.id, await sessionIdOf(user)));

async function registerOptions(): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const r = await passkeyRegisterOptionsAction();
  if (!r.ok) throw new Error(r.error);
  return r.data!.options;
}
async function loginOptions(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const r = await passkeyLoginOptionsAction();
  if (!r.ok) throw new Error(r.error);
  return r.data!.options;
}
const register = async (device: SoftAuthenticator, label: string, tamper?: Tamper) => passkeyRegisterAction(device.create(await registerOptions(), tamper), label);
const events = async (user: TestUser) => db.select().from(t.adminAuditLog).where(eq(t.adminAuditLog.adminId, user.id)).orderBy(desc(t.adminAuditLog.id));
const clearLimits = (user: TestUser) => db.delete(t.authAttempts).where(sql`${t.authAttempts.key} like 'passkey%' or ${t.authAttempts.key} = ${`mfa:${user.id}`}`);

beforeAll(async () => {
  process.env.APP_URL = ORIGIN;
  process.env.ADMIN_SETUP_TOKEN = TOKEN;
  owner = await createUser();
  other = await createUser();
  person = await createUser();
  await db.update(t.users).set({ role: "admin" }).where(eq(t.users.id, owner.id));
  iphone = new SoftAuthenticator(ORIGIN, { synced: true, aaguid: "fbfc3007-154e-4ecc-8c0b-6e020557d7bd" });
});

afterAll(async () => {
  delete process.env.APP_URL;
  delete process.env.ADMIN_SETUP_TOKEN;
  for (const u of [owner, other, person]) {
    await db.delete(t.adminAuditLog).where(eq(t.adminAuditLog.adminId, u.id));
    await db.delete(t.users).where(eq(t.users.id, u.id));
  }
});

describe("primeira configuração", () => {
  it("só com o login (acesso ao e-mail) não dá para cadastrar aparelho, autenticador nem gerar códigos", async () => {
    await newSession(owner);
    await expectRedirect(requireAdmin(), "/admin/verificar");
    await expectRedirect(passkeyRegisterOptionsAction(), /^\/admin\/verificar/);
    await expectRedirect(passkeyRegisterAction({}, "invasor"), /^\/admin\/verificar/);
    await expectRedirect(confirmMfaSetupAction(form({ code: "123456" })), /^\/admin\/verificar/);
    await expectRedirect(regenerateRecoveryCodesAction(), /^\/admin\/verificar/);
    await expectRedirect(requireAdmin({ mfa: "verificada", recente: true, voltar: "/admin/seguranca/autenticador" }), /^\/admin\/verificar/);
    expect(await passkeyLoginOptionsAction()).toMatchObject(REFUSED);
    expect(await listPasskeys(owner.id)).toHaveLength(0);
    expect(await recoveryCodesLeft(owner.id)).toBe(0);
  });

  it("token do servidor: errado é recusado e registrado; certo libera só o cadastro da primeira forma", async () => {
    expect(await verifyServerTokenAction(form({ token: "chute-qualquer-com-24-letras" }))).toMatchObject({ ok: false, error: "Token incorreto." });
    expect((await events(owner))[0]).toMatchObject({ action: "falhou_verificacao", details: { metodo: "token_do_servidor" } });
    await expectRedirect(verifyServerTokenAction(form({ token: TOKEN, next: "https://site.invalid" })), "/admin");
    await expectRedirect(requireAdmin(), "/admin/seguranca");
    await expectRedirect(toggleFlag("assistente", true), "/admin/seguranca");
  });

  it("primeira passkey: abre o painel, entrega 10 códigos e guarda só a chave pública", async () => {
    const options = await registerOptions();
    expect(options.rp.id).toBe("painel.example.com");
    expect(options.authenticatorSelection?.userVerification).toBe("required");
    expect(options.pubKeyCredParams.map((p) => p.alg)).toEqual([-7, -257, -8]);
    // O identificador entregue ao aparelho não é o e-mail nem o nome da pessoa.
    expect(Buffer.from(options.user.id, "base64url").toString("hex")).toBe(owner.id.replaceAll("-", ""));
    const result = await passkeyRegisterAction(iphone.create(options), "  iPhone\u0000 da\n Ana  ");
    expect(result).toMatchObject({ ok: true });
    codes = (result as { data: { recoveryCodes: string[] } }).data.recoveryCodes;
    expect(new Set(codes).size).toBe(10);
    expect((await requireAdmin()).id).toBe(owner.id);
    const [row] = await db.select().from(t.adminPasskeys).where(eq(t.adminPasskeys.userId, owner.id));
    expect(row).toMatchObject({ label: "iPhone da Ana", synced: true, rpId: "painel.example.com", counter: 0 });
    // Nada de biometria nem chave privada: a chave pública COSE EC2 tem 77 bytes e as colunas são estas.
    expect(Buffer.from(row!.publicKey, "base64url")).toHaveLength(77);
    expect(Object.keys(row!).sort()).toEqual(["aaguid", "counter", "createdAt", "credentialId", "id", "label", "lastUsedAt", "publicKey", "revokedAt", "rpId", "synced", "transports", "userId"]);
    expect((await events(owner))[0]).toMatchObject({ action: "cadastrou_passkey", details: { aparelho: "iPhone da Ana", sincronizada: true } });
    // O desafio só fica como HMAC e some depois de usado.
    expect(await db.select().from(t.webauthnChallenges).where(eq(t.webauthnChallenges.userId, owner.id))).toHaveLength(0);
  });
});

describe("Verificar identidade", () => {
  it("aparelho novo (outra sessão): a passkey libera o painel e fica registrada", async () => {
    await newSession(owner);
    await expectRedirect(requireAdmin(), "/admin/verificar");
    const options = await loginOptions();
    expect(options.userVerification).toBe("required");
    expect(options.allowCredentials).toHaveLength(1);
    const [stored] = await db.select().from(t.webauthnChallenges).where(eq(t.webauthnChallenges.userId, owner.id));
    expect(JSON.stringify(stored)).not.toContain(options.challenge);
    expect(await passkeyLoginAction(iphone.get(options))).toMatchObject({ ok: true });
    expect((await requireAdmin()).id).toBe(owner.id);
    expect((await events(owner))[0]).toMatchObject({ action: "verificou_identidade", details: { metodo: "passkey", aparelho: "iPhone da Ana" } });
  });

  it("a mesma resposta não vale duas vezes, nem em pedidos simultâneos", async () => {
    await newSession(owner);
    const options = await loginOptions();
    const response = iphone.get(options);
    const both = await Promise.all([passkeyLoginAction(response), passkeyLoginAction(response)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    await newSession(owner);
    expect(await passkeyLoginAction(response)).toMatchObject({ ok: false, error: expect.stringMatching(/venceu ou já foi usado/) });
    expect((await security(owner)).verified).toBe(false);
  });

  it("desafio vencido, de outra sessão, substituído ou de outra finalidade é recusado", async () => {
    await newSession(owner);
    const expired = await loginOptions();
    await db.update(t.webauthnChallenges).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(t.webauthnChallenges.sessionId, await sessionIdOf(owner)));
    expect(await passkeyLoginAction(iphone.get(expired))).toMatchObject(REFUSED);

    const first = await loginOptions();
    await loginOptions();
    expect(await passkeyLoginAction(iphone.get(first))).toMatchObject(REFUSED);

    const fromHere = await loginOptions();
    await newSession(owner);
    expect(await passkeyLoginAction(iphone.get(fromHere))).toMatchObject(REFUSED);

    // Desafio de cadastro assinado como se fosse de verificação.
    await loginOptions();
    await expectRedirect(verifyMfaAction(form({ code: codes[0]! })), "/admin");
    const creation = await registerOptions();
    await age(owner, 60 * 24);
    const request2 = await loginOptions();
    expect(await passkeyLoginAction(iphone.get(request2, { challenge: creation.challenge }))).toMatchObject(REFUSED);
    expect((await security(owner)).verified).toBe(false);
    await clearLimits(owner);
  });

  const attacks: Array<[string, () => Tamper]> = [
    ["origem de outro site", () => ({ origin: "https://painel.example.com.invasor.net" })],
    ["origem sem HTTPS", () => ({ origin: "http://painel.example.com" })],
    ["RP ID de outro site", () => ({ rpId: "invasor.net" })],
    ["sem verificação da pessoa (Face ID, digital ou PIN)", () => ({ userVerified: false })],
    ["sem presença da pessoa", () => ({ userPresent: false })],
    ["assinatura de outra chave", () => ({ signWith: anotherKey() })],
    ["resposta de cadastro no lugar da verificação", () => ({ type: "webauthn.create" })],
    ["página embutida em outro site", () => ({ crossOrigin: true, origin: "https://invasor.net" })],
    ["identificador de outra conta", () => ({ userHandle: Buffer.from(randomId()).toString("base64url") })],
    ["desafio inventado", () => ({ challenge: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" })],
  ];
  const randomId = () => crypto.getRandomValues(new Uint8Array(16));
  it.each(attacks)("recusa: %s", async (_name, tamper) => {
    await newSession(owner);
    expect(await passkeyLoginAction(iphone.get(await loginOptions(), tamper()))).toMatchObject(REFUSED);
    expect((await security(owner)).verified).toBe(false);
    await expectRedirect(requireAdmin(), "/admin/verificar");
    expect((await events(owner))[0]).toMatchObject({ action: "falhou_verificacao", details: { metodo: "passkey" } });
  });

  it("respostas malformadas não quebram o servidor nem aparecem nos registros", async () => {
    await newSession(owner);
    for (const bad of [null, "x", {}, { id: "a" }, { ...iphone.get(await loginOptions()), id: "<script>" }, { id: "A".repeat(5000) }]) expect(await passkeyLoginAction(bad)).toMatchObject(REFUSED);
    expect(JSON.stringify(await events(owner))).not.toContain("script");
    await clearLimits(owner);
  });

  it("força bruta: 10 recusas bloqueiam a sessão, sem travar o dono em outro aparelho", async () => {
    await newSession(owner);
    const attacker = owner.token;
    for (let i = 0; i < 10; i++) expect(await passkeyLoginAction(iphone.get({ ...(await loginOptions()), challenge: "AAAA" }))).toMatchObject(REFUSED);
    expect(await passkeyLoginOptionsAction()).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas tentativas/) });
    const logged = (await events(owner)).length;
    expect(await passkeyLoginAction({})).toMatchObject({ ok: false, error: expect.stringMatching(/Muitas tentativas/) });
    expect((await events(owner)).length).toBe(logged);
    await newSession(owner);
    expect(owner.token).not.toBe(attacker);
    expect(await passkeyLoginAction(iphone.get(await loginOptions()))).toMatchObject({ ok: true });
  });
});

describe("vários aparelhos e revogação", () => {
  let laptop: SoftAuthenticator;

  it("mudar aparelhos exige verificação recente, mesmo com o painel aberto", async () => {
    await age(owner, 11);
    expect((await requireAdmin()).id).toBe(owner.id);
    await expectRedirect(passkeyRegisterOptionsAction(), "/admin/verificar?confirmar=1&next=%2Fadmin%2Fdispositivos");
    const [p] = await listPasskeys(owner.id);
    await expectRedirect(revokePasskeyAction(p!.id), /confirmar=1/);
    await expectRedirect(regenerateRecoveryCodesAction(), /confirmar=1/);
    expect(await passkeyLoginAction(iphone.get(await loginOptions()))).toMatchObject({ ok: true });
  });

  it("segundo aparelho: cadastra sem trocar os códigos; os dois funcionam", async () => {
    laptop = new SoftAuthenticator(ORIGIN, { aaguid: "08987058-cadc-4b81-b6e1-30de50dcbe96" });
    const options = await registerOptions();
    expect(options.excludeCredentials).toHaveLength(1);
    const before = await recoveryCodesLeft(owner.id);
    expect(await passkeyRegisterAction(laptop.create(options), "Notebook")).toMatchObject({ ok: true, data: { recoveryCodes: [] } });
    expect(await recoveryCodesLeft(owner.id)).toBe(before);
    for (const device of [iphone, laptop]) {
      await newSession(owner);
      expect(await passkeyLoginAction(device.get(await loginOptions()))).toMatchObject({ ok: true });
    }
  });

  it.each([
    ["Windows Hello com TPM (RS256)", "RS256"],
    ["chave de segurança (Ed25519)", "Ed25519"],
  ] as const)("aceita os outros tipos de chave: %s", async (name, key) => {
    const device = new SoftAuthenticator(ORIGIN, { key });
    expect(await register(device, name)).toMatchObject({ ok: true });
    expect(await passkeyLoginAction(device.get(await loginOptions()))).toMatchObject({ ok: true });
    expect(await passkeyLoginAction(device.get(await loginOptions(), { signWith: anotherKey() }))).toMatchObject(REFUSED);
    const [row] = (await listPasskeys(owner.id)).filter((p) => p.label === name);
    expect(await revokePasskeyAction(row!.id)).toMatchObject({ ok: true });
  });

  it("cadastro adulterado é recusado e não cria aparelho", async () => {
    const thief = new SoftAuthenticator("https://invasor.net");
    for (const tamper of [{}, { origin: ORIGIN, rpId: "invasor.net" }, { origin: ORIGIN, userVerified: false }, { origin: ORIGIN, type: "webauthn.get" }, { origin: ORIGIN, challenge: "AAAA" }]) {
      expect(await register(thief, "Invasor", tamper)).toMatchObject(REFUSED);
    }
    const options = await registerOptions();
    const good = new SoftAuthenticator(ORIGIN);
    const response = good.create(options);
    expect(await passkeyRegisterAction(response, "Tablet")).toMatchObject({ ok: true });
    // A mesma resposta de cadastro não vale de novo.
    expect(await passkeyRegisterAction(response, "Tablet 2")).toMatchObject(REFUSED);
    expect((await listPasskeys(owner.id)).filter((p) => !p.revokedAt)).toHaveLength(3);
    await clearLimits(owner);
  });

  it("aparelho clonado (contador que não avança) é recusado", async () => {
    await newSession(owner);
    expect(await passkeyLoginAction(laptop.get(await loginOptions(), { counter: 1 }))).toMatchObject({ ok: false, error: expect.stringMatching(/revogue este aparelho/) });
    expect((await events(owner))[0]).toMatchObject({ details: { motivo: "clonagem" } });
    expect(await passkeyLoginAction(laptop.get(await loginOptions(), { counter: 50 }))).toMatchObject({ ok: true });
  });

  it("revogar: o aparelho para na hora, as outras sessões se verificam de novo e os demais continuam", async () => {
    const elsewhere = owner.token;
    await newSession(owner);
    expect(await passkeyLoginAction(iphone.get(await loginOptions(), {}, iphone.credentials[0]))).toMatchObject({ ok: true });
    const target = (await listPasskeys(owner.id)).find((p) => p.label === "Notebook")!;
    expect(await revokePasskeyAction(target.id)).toMatchObject({ ok: true });
    expect((await requireAdmin()).id).toBe(owner.id);
    expect((await events(owner))[0]).toMatchObject({ action: "revogou_passkey", details: { aparelho: "Notebook" } });
    expect(await revokePasskeyAction(target.id)).toMatchObject(REFUSED);
    // A sessão que tinha sido liberada pelo notebook perdeu a liberação.
    const here = owner.token;
    owner.token = elsewhere;
    actAs(owner);
    await expectRedirect(requireAdmin(), "/admin/verificar");
    const options = await loginOptions();
    expect(options.allowCredentials?.map((c) => c.id)).not.toContain(laptop.credentials[0]!.id);
    expect(await passkeyLoginAction(laptop.get(options, { counter: 99 }))).toMatchObject({ ok: false, error: expect.stringMatching(/não está autorizado ou foi revogado/) });
    owner.token = here;
    actAs(owner);
  });

  it("renomear limpa o texto e não aceita id de fora; há limite de aparelhos", async () => {
    const [p] = (await listPasskeys(owner.id)).filter((x) => x.label === "Tablet");
    expect(await renamePasskeyAction(form({ id: p!.id, label: "Tablet <b>da sala</b> " + "x".repeat(80) }))).toMatchObject({ ok: true });
    expect((await listPasskeys(owner.id)).find((x) => x.id === p!.id)!.label).toHaveLength(40);
    expect(await renamePasskeyAction(form({ id: "não-é-uuid", label: "x" }))).toMatchObject(REFUSED);
    const missing = MAX_PASSKEYS - (await listPasskeys(owner.id)).filter((x) => !x.revokedAt).length;
    await db.insert(t.adminPasskeys).values(Array.from({ length: missing }, (_, i) => ({ userId: owner.id, credentialId: `lote-${owner.id}-${i}`, publicKey: "x", rpId: "painel.example.com", label: `Lote ${i}` })));
    expect(await passkeyRegisterOptionsAction()).toMatchObject({ ok: false, error: expect.stringMatching(/Revogue um antes/) });
    await db.delete(t.adminPasskeys).where(and(eq(t.adminPasskeys.userId, owner.id), sql`${t.adminPasskeys.credentialId} like 'lote-%'`));
  });
});

describe("isolamento entre contas", () => {
  it("nomear administrador: o acesso ao e-mail não basta; o código de ativação abre o cadastro uma vez", async () => {
    const promoted = await setUserRole(other.id, "admin");
    const activation = (promoted as { data: { activationCode: string } }).data.activationCode;
    expect(activation).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(await setUserRole(other.id, "admin")).toMatchObject(REFUSED);
    await newSession(other);
    await expectRedirect(passkeyRegisterOptionsAction(), /^\/admin\/verificar/);
    // O código de outra conta não serve, e o vencido também não.
    expect(await verifyMfaAction(form({ code: codes[1]! }))).toMatchObject(REFUSED);
    await db.update(t.mfaRecoveryCodes).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(t.mfaRecoveryCodes.userId, other.id));
    expect(await verifyMfaAction(form({ code: activation }))).toMatchObject(REFUSED);
    await db.update(t.mfaRecoveryCodes).set({ expiresAt: new Date(Date.now() + 86_400_000) }).where(eq(t.mfaRecoveryCodes.userId, other.id));
    await expectRedirect(verifyMfaAction(form({ code: activation })), "/admin");
    await expectRedirect(requireAdmin(), "/admin/seguranca");
    const galaxy = new SoftAuthenticator(ORIGIN, { synced: true, aaguid: "53414d53-554e-4700-0000-000000000000" });
    expect(await register(galaxy, "Galaxy")).toMatchObject({ ok: true });
    await newSession(other);
    expect(await verifyMfaAction(form({ code: activation }))).toMatchObject(REFUSED);

    // A passkey de uma conta não abre a sessão da outra, nem com o desafio certo.
    expect(await passkeyLoginAction(iphone.get(await loginOptions(), {}, iphone.credentials[0]))).toMatchObject(REFUSED);
    expect((await security(other)).verified).toBe(false);
    expect(await passkeyLoginAction(galaxy.get(await loginOptions()))).toMatchObject({ ok: true });

    // Um administrador não vê, renomeia nem revoga os aparelhos do outro.
    const target = (await listPasskeys(owner.id)).find((p) => !p.revokedAt)!;
    expect(await revokePasskeyAction(target.id)).toMatchObject(REFUSED);
    expect(await renamePasskeyAction(form({ id: target.id, label: "invadido" }))).toMatchObject(REFUSED);
    expect((await listPasskeys(owner.id)).find((p) => p.id === target.id)).toMatchObject({ label: target.label, revokedAt: null });
    expect((await listPasskeys(other.id)).map((p) => p.label)).toEqual(["Galaxy"]);

    // A credencial de uma conta não pode ser cadastrada na outra.
    const options = await registerOptions();
    const [mine] = await db.select().from(t.adminPasskeys).where(eq(t.adminPasskeys.id, target.id));
    const copy = new SoftAuthenticator(ORIGIN);
    const response = copy.create(options);
    await db.update(t.adminPasskeys).set({ credentialId: response.id }).where(eq(t.adminPasskeys.id, target.id));
    expect(await passkeyRegisterAction(response, "Cópia")).toMatchObject({ ok: false, error: "Este aparelho já está cadastrado." });
    await db.update(t.adminPasskeys).set({ credentialId: mine!.credentialId }).where(eq(t.adminPasskeys.id, target.id));
  });

  it("retirar o papel derruba passkeys, códigos e liberação; conta comum recebe 404 em tudo", async () => {
    const adminToken = owner.token;
    actAs(owner);
    expect(await setUserRole(other.id, "user")).toMatchObject({ ok: true });
    expect((await listPasskeys(other.id)).every((p) => p.revokedAt)).toBe(true);
    expect(await recoveryCodesLeft(other.id)).toBe(0);
    for (const u of [other, person]) {
      actAs(u);
      await expectNotFound(passkeyLoginOptionsAction());
      await expectNotFound(passkeyLoginAction({}));
      await expectNotFound(passkeyRegisterOptionsAction());
      await expectNotFound(passkeyRegisterAction({}, "x"));
      await expectNotFound(verifyServerTokenAction(form({ token: TOKEN })));
      await expectNotFound(revokePasskeyAction((await listPasskeys(owner.id))[0]!.id));
    }
    owner.token = adminToken;
    actAs(owner);
  });
});

describe("autenticador: invalidação e renovação da chave", () => {
  const oldKey = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  const migration = readFileSync("drizzle/0025_passkeys_admin.sql", "utf8").split("--> statement-breakpoint").map((x) => x.trim()).filter((x) => /^(--.*\n)*\s*(UPDATE|INSERT)/.test(x));

  it("a migração invalida a chave antiga (também para a versão anterior), preserva os códigos e registra", async () => {
    await newSession(owner);
    await db.insert(t.mfaFactors).values({ userId: owner.id, secretEnc: encrypt(oldKey), confirmedAt: new Date(), lastStep: 1 }).onConflictDoUpdate({ target: t.mfaFactors.userId, set: { secretEnc: encrypt(oldKey), confirmedAt: new Date(), lastStep: 1, revokedAt: null } });
    // Antes da migração, a chave anterior abre o painel.
    await expectRedirect(verifyMfaAction(form({ code: totpAt(oldKey, totpStep(Date.now())) })), "/admin");
    const before = await recoveryCodesLeft(owner.id);
    expect(migration).toHaveLength(4);
    await db.transaction(async (tx) => {
      for (const statement of migration) await tx.execute(sql.raw(statement));
    });
    const [factor] = await db.select().from(t.mfaFactors).where(eq(t.mfaFactors.userId, owner.id));
    expect(factor).toMatchObject({ revokedReason: "renovacao_obrigatoria" });
    expect(factor!.revokedAt).toBeInstanceOf(Date);
    // A versão anterior só olha o último intervalo usado: com ele no máximo, também recusa a chave.
    expect(matchTotp(oldKey, totpAt(oldKey, totpStep(Date.now())), Date.now(), factor!.lastStep)).toBeNull();
    expect(await recoveryCodesLeft(owner.id)).toBe(before);
    expect((await security(owner)).verified).toBe(false);
    expect((await events(owner))[0]).toMatchObject({ action: "invalidou_chave_do_autenticador" });
    expect(JSON.stringify(await events(owner))).not.toContain(oldKey);
  });

  it("a chave invalidada não abre mais o painel, nem com o código certo", async () => {
    const refused = await verifyMfaAction(form({ code: totpAt(oldKey, totpStep(Date.now())) }));
    expect(refused).toMatchObject({ ok: false, error: expect.stringMatching(/invalidada por segurança/) });
    await expectRedirect(requireAdmin(), "/admin/verificar");
    expect((await security(owner)).totp).toBe("invalidado");
  });

  it("renovar: a chave nova só vale depois de confirmada, vence em 10 minutos e a antiga não volta", async () => {
    expect(await passkeyLoginAction(iphone.get(await loginOptions(), {}, iphone.credentials[0]))).toMatchObject({ ok: true });
    const first = await startTotpSetup(owner.id);
    expect(await startTotpSetup(owner.id)).toBe(first);
    expect(first).not.toBe(oldKey);
    // Uma foto da tela não serve depois do prazo: a chave é trocada e a antiga não confirma mais.
    await db.update(t.mfaFactors).set({ pendingCreatedAt: new Date(Date.now() - (TOTP_PENDING_MINUTES + 1) * 60_000) }).where(eq(t.mfaFactors.userId, owner.id));
    expect(await confirmMfaSetupAction(form({ code: totpAt(first, totpStep(Date.now())) }))).toMatchObject({ ok: false, error: expect.stringMatching(/venceu/) });
    const secret = await startTotpSetup(owner.id);
    expect(secret).not.toBe(first);
    expect(await confirmMfaSetupAction(form({ code: totpAt(first, totpStep(Date.now())) }))).toMatchObject(REFUSED);
    expect((await security(owner)).totp).toBe("invalidado");
    // Com a passkey ativa, renovar não troca os códigos de recuperação.
    const before = await recoveryCodesLeft(owner.id);
    expect(await confirmMfaSetupAction(form({ code: totpAt(secret, totpStep(Date.now())) }))).toMatchObject({ ok: true, data: { recoveryCodes: [] } });
    expect(await recoveryCodesLeft(owner.id)).toBe(before);
    expect((await events(owner))[0]).toMatchObject({ action: "renovou_autenticador" });
    const [factor] = await db.select().from(t.mfaFactors).where(eq(t.mfaFactors.userId, owner.id));
    expect(factor).toMatchObject({ revokedAt: null, pendingSecretEnc: null });
    expect(factor!.secretEnc).not.toContain(secret);

    await newSession(owner);
    await clearLimits(owner);
    expect(await verifyMfaAction(form({ code: totpAt(oldKey, totpStep(Date.now())) }))).toMatchObject(REFUSED);
    await expectRedirect(verifyMfaAction(form({ code: totpAt(secret, totpStep(Date.now()) + 1) })), "/admin");
  });
});

describe("recuperação", () => {
  it("perdeu todos os aparelhos: o código de recuperação entra uma vez e obriga a cadastrar uma forma nova", async () => {
    await db.update(t.adminPasskeys).set({ revokedAt: new Date() }).where(eq(t.adminPasskeys.userId, owner.id));
    await db.update(t.mfaFactors).set({ revokedAt: new Date() }).where(eq(t.mfaFactors.userId, owner.id));
    await clearLimits(owner);
    await newSession(owner);
    await expectRedirect(verifyMfaAction(form({ code: codes[2]!.toLowerCase().replace("-", " ") })), "/admin");
    await expectRedirect(requireAdmin(), "/admin/seguranca");
    const replacement = new SoftAuthenticator(ORIGIN, { synced: true });
    const result = await register(replacement, "iPhone novo");
    const fresh = (result as { data: { recoveryCodes: string[] } }).data.recoveryCodes;
    expect(fresh).toHaveLength(10);
    expect((await requireAdmin()).id).toBe(owner.id);
    await newSession(owner);
    expect(await verifyMfaAction(form({ code: codes[2]! }))).toMatchObject(REFUSED);
    expect(await verifyMfaAction(form({ code: codes[3]! }))).toMatchObject(REFUSED);
    await expectRedirect(verifyMfaAction(form({ code: fresh[0]!, next: "/admin/dispositivos" })), "/admin/dispositivos");
    codes = fresh;
  });

  it("sem token configurado no servidor, esse caminho fica fechado", async () => {
    await newSession(owner);
    delete process.env.ADMIN_SETUP_TOKEN;
    expect(await verifyServerTokenAction(form({ token: TOKEN }))).toMatchObject({ ok: false, error: expect.stringMatching(/não está configurado/) });
    process.env.ADMIN_SETUP_TOKEN = TOKEN;
  });

  it("limpeza diária e exportação: sem desafios vencidos, sem chaves no arquivo da pessoa", async () => {
    await loginOptions();
    await db.update(t.webauthnChallenges).set({ expiresAt: new Date(Date.now() - 1000) });
    const [old] = await db.select().from(t.adminPasskeys).where(eq(t.adminPasskeys.label, "Notebook"));
    await db.update(t.adminPasskeys).set({ revokedAt: new Date(Date.now() - 400 * 86_400_000) }).where(eq(t.adminPasskeys.id, old!.id));
    await purgePasskeys();
    expect(await db.select().from(t.webauthnChallenges)).toHaveLength(0);
    expect(await db.select().from(t.adminPasskeys).where(eq(t.adminPasskeys.id, old!.id))).toHaveLength(0);
    const text = await (await exportData()).text();
    expect(JSON.parse(text).devices.passkeys).toContainEqual(expect.objectContaining({ label: "iPhone novo" }));
    expect(text).not.toMatch(/publicKey|credentialId|secretEnc|pendingSecret|codeHash|challengeHash/);
  });

  it("excluir a conta apaga passkeys e desafios", async () => {
    const temp = await createUser();
    await db.insert(t.adminPasskeys).values({ userId: temp.id, credentialId: `temp-${temp.id}`, publicKey: "x", rpId: "x", label: "x" });
    await db.delete(t.users).where(eq(t.users.id, temp.id));
    expect(await db.select().from(t.adminPasskeys).where(eq(t.adminPasskeys.userId, temp.id))).toHaveLength(0);
  });
});
