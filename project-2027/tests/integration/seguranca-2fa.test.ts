import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loginAction } from "@/app/(auth)/actions";
import { setUserPlan, toggleFlag } from "@/app/admin/actions";
import { confirmMfaSetupAction, regenerateRecoveryCodesAction, verifyMfaAction, verifyServerTokenAction } from "@/app/admin/mfa-actions";
import { GET as exportData } from "@/app/api/export/route";
import { requireAdmin } from "@/lib/admin/auth";
import { MFA_SESSION_HOURS, adminMfaGate, recoveryCodesLeft, startTotpSetup } from "@/lib/admin/mfa";
import { totpAt, totpStep } from "@/lib/auth/totp";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { hashToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { adminAuditLog, authAttempts, errorLog, mfaFactors, mfaRecoveryCodes, sessions, users } from "@/lib/db/schema";
import { logError } from "@/lib/errors";
import { actAs, createUser, expectRedirect, form, type TestUser } from "./helpers";
import { request } from "./request";

let admin: TestUser;
let person: TestUser;

/** notFound() do Next lança um erro com digest NEXT_HTTP_ERROR_FALLBACK;404. */
async function expectNotFound(run: Promise<unknown>) {
  try {
    await run;
  } catch (error) {
    expect(String((error as { digest?: string }).digest ?? "")).toContain("404");
    return;
  }
  throw new Error("Esperava 404");
}

/** Novo login (outra sessão, como outro aparelho) da conta. */
async function newSession(user: TestUser): Promise<void> {
  request.cookies.clear();
  request.ip = user.ip;
  await expectRedirect(loginAction(form({ email: user.email, password: user.password })), /\/(hoje|admin)/);
  user.token = request.cookies.get(SESSION_COOKIE)!;
}

const nextCode = (secret: string, ahead = 1) => totpAt(secret, totpStep(Date.now()) + ahead);

/**
 * Código novo do aplicativo, como se o próximo intervalo de 30 s tivesse chegado: o 2FA recusa
 * reusar um intervalo já aceito, então os testes seguintes "avançam o relógio" zerando o último uso.
 */
async function freshCode(secret: string): Promise<string> {
  await db.update(mfaFactors).set({ lastStep: null }).where(eq(mfaFactors.userId, admin.id));
  return totpAt(secret, totpStep(Date.now()));
}

const TOKEN = "token-do-servidor-para-testes-0123456789";

beforeAll(async () => {
  process.env.ADMIN_SETUP_TOKEN = TOKEN;
  admin = await createUser();
  person = await createUser();
  await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
});

// Os arquivos de teste dividem o banco: devolve o papel comum para não interferir na ativação do
// primeiro administrador testada em admin.test.ts.
afterAll(async () => {
  delete process.env.ADMIN_SETUP_TOKEN;
  await db.update(users).set({ role: "user" }).where(eq(users.id, admin.id));
});

describe("verificação em duas etapas dos administradores", () => {
  it("sem 2FA configurado, o painel não abre e o login não basta nem para configurar", async () => {
    actAs(admin);
    await expectRedirect(requireAdmin(), "/admin/verificar");
    await expectRedirect(toggleFlag("assistente", false), "/admin/verificar");
    await expectRedirect(setUserPlan(person.id, "premium"), "/admin/verificar");
    await expectRedirect(confirmMfaSetupAction(form({ code: "123456" })), /^\/admin\/verificar/);
    // Só a própria tela de verificação aceita a sessão ainda não verificada.
    expect((await requireAdmin({ mfa: "pendente" })).id).toBe(admin.id);
    // Com o token do servidor, a sessão pode cadastrar a primeira forma (e nada mais).
    await expectRedirect(verifyServerTokenAction(form({ token: TOKEN })), "/admin");
    await expectRedirect(requireAdmin(), "/admin/seguranca");
    await expectRedirect(setUserPlan(person.id, "premium"), "/admin/seguranca");
  });

  it("configuração: segredo cifrado no banco, código errado recusado, certo ativa e gera 10 códigos de recuperação", async () => {
    actAs(admin);
    const secret = await startTotpSetup(admin.id);
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    // Recarregar a tela não troca o QR code enquanto a configuração não termina (nem passa do prazo).
    expect(await startTotpSetup(admin.id)).toBe(secret);
    const [row] = await db.select().from(mfaFactors).where(eq(mfaFactors.userId, admin.id));
    expect(row!.pendingSecretEnc).not.toContain(secret);
    expect(row!.pendingSecretEnc!.startsWith("v1.")).toBe(true);

    expect(await confirmMfaSetupAction(form({ code: "000000" === totpAt(secret, totpStep(Date.now())) ? "111111" : "000000" }))).toMatchObject({ ok: false });
    const setup = await confirmMfaSetupAction(form({ code: totpAt(secret, totpStep(Date.now())) }));
    expect(setup.ok).toBe(true);
    const codes = (setup as { data?: { recoveryCodes: string[] } }).data!.recoveryCodes;
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    // Só o HMAC dos códigos fica no banco.
    const stored = await db.select().from(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, admin.id));
    expect(stored).toHaveLength(10);
    for (const r of stored) expect(codes.map((c) => c.replace("-", ""))).not.toContain(r.codeHash);
    // A sessão atual fica liberada e as ações voltam a funcionar.
    expect((await requireAdmin()).id).toBe(admin.id);
    expect(await toggleFlag("assistente", true)).toMatchObject({ ok: true });
    const [audit] = await db.select().from(adminAuditLog).where(and(eq(adminAuditLog.action, "ativou_2fa"), eq(adminAuditLog.adminId, admin.id)));
    expect(audit?.adminId).toBe(admin.id);
    (admin as TestUser & { codes?: string[]; secret?: string }).codes = codes;
    (admin as TestUser & { codes?: string[]; secret?: string }).secret = secret;
  });

  it("outro aparelho (nova sessão) precisa do código; o mesmo código não vale duas vezes", async () => {
    const { secret } = admin as TestUser & { secret: string };
    await newSession(admin);
    await expectRedirect(requireAdmin(), "/admin/verificar");
    const code = nextCode(secret);
    await expectRedirect(verifyMfaAction(form({ code, next: "/admin/usuarios" })), "/admin/usuarios");
    expect((await requireAdmin()).id).toBe(admin.id);
    // Reuso do mesmo código em outra sessão: recusado.
    await newSession(admin);
    expect(await verifyMfaAction(form({ code, next: "/admin" }))).toMatchObject({ ok: false, error: "Código incorreto ou já usado." });
    // Endereço externo em "next" nunca é seguido.
    const later = totpAt(secret, totpStep(Date.now()) + 1) === code ? null : nextCode(secret);
    if (later) await expectRedirect(verifyMfaAction(form({ code: later, next: "https://exemplo.invalid/roubo" })), "/admin");
  });

  it("código de recuperação vale uma única vez e fica registrado na auditoria", async () => {
    const { codes } = admin as TestUser & { codes: string[] };
    await newSession(admin);
    await expectRedirect(verifyMfaAction(form({ code: codes[0]!.toLowerCase(), next: "/admin" })), "/admin");
    expect(await recoveryCodesLeft(admin.id)).toBe(9);
    await newSession(admin);
    expect(await verifyMfaAction(form({ code: codes[0]!, next: "/admin" }))).toMatchObject({ ok: false });
    const [audit] = await db.select().from(adminAuditLog).where(and(eq(adminAuditLog.action, "usou_codigo_de_recuperacao_2fa"), eq(adminAuditLog.adminId, admin.id)));
    expect(audit?.adminId).toBe(admin.id);
  });

  it("força bruta: depois de 5 códigos errados, bloqueia por 15 minutos (até o código certo)", async () => {
    const { secret } = admin as TestUser & { secret: string };
    await newSession(admin);
    for (let i = 0; i < 5; i++) expect(await verifyMfaAction(form({ code: "12345" + String(i), next: "/admin" }))).toMatchObject({ ok: false });
    expect(await verifyMfaAction(form({ code: await freshCode(secret), next: "/admin" }))).toMatchObject({ ok: false, error: expect.stringMatching(/Muitos códigos errados/) });
    // Libera o bloqueio para os próximos testes (como se os 15 minutos tivessem passado).
    await db.delete(authAttempts).where(eq(authAttempts.key, `mfa:${admin.id}`));
  });

  it("a liberação vence depois de 12 horas", async () => {
    const { secret } = admin as TestUser & { secret: string };
    await newSession(admin);
    await expectRedirect(verifyMfaAction(form({ code: await freshCode(secret), next: "/admin" })), "/admin");
    const [current] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.tokenHash, hashToken(admin.token)));
    expect(await adminMfaGate(admin.id, current!.id)).toBe("ok");
    const later = new Date(Date.now() + (MFA_SESSION_HOURS + 1) * 3_600_000);
    expect(await adminMfaGate(admin.id, current!.id, later)).toBe("verificar");
  });

  it("novos códigos de recuperação invalidam os antigos; trocar de aparelho exige um código atual", async () => {
    const { secret, codes } = admin as TestUser & { secret: string; codes: string[] };
    await newSession(admin);
    await expectRedirect(verifyMfaAction(form({ code: await freshCode(secret), next: "/admin" })), "/admin");
    const regen = await regenerateRecoveryCodesAction();
    const fresh = (regen as { data?: { recoveryCodes: string[] } }).data!.recoveryCodes;
    expect(fresh).toHaveLength(10);
    await newSession(admin);
    expect(await verifyMfaAction(form({ code: codes[1]!, next: "/admin" }))).toMatchObject({ ok: false });
    await expectRedirect(verifyMfaAction(form({ code: fresh[0]!, next: "/admin" })), "/admin");
    // Trocar de aparelho: a chave nova substitui a antiga só quando é confirmada.
    const renewed = await startTotpSetup(admin.id);
    expect(renewed).not.toBe(secret);
    expect(await confirmMfaSetupAction(form({ code: "000000" === totpAt(renewed, totpStep(Date.now())) ? "111111" : "000000" }))).toMatchObject({ ok: false });
    expect((await requireAdmin()).security.totp).toBe("ativo");
    expect(await confirmMfaSetupAction(form({ code: totpAt(renewed, totpStep(Date.now())) }))).toMatchObject({ ok: true });
    await newSession(admin);
    expect(await verifyMfaAction(form({ code: await freshCode(secret) }))).toMatchObject({ ok: false });
    await expectRedirect(verifyMfaAction(form({ code: await freshCode(renewed) })), "/admin");
  });

  it("conta comum não usa as ações do 2FA (404) e o segredo não aparece na exportação", async () => {
    actAs(person);
    await expectNotFound(verifyMfaAction(form({ code: "123456" })));
    await expectNotFound(confirmMfaSetupAction(form({ code: "123456" })));
    await expectNotFound(regenerateRecoveryCodesAction());
    actAs(admin);
    await startTotpSetup(admin.id);
    const res = await exportData();
    const text = await res.text();
    expect(text).not.toMatch(/secret_?enc|secretEnc|code_?hash|codeHash|mfa/i);
  });

  it("excluir a conta apaga o 2FA junto", async () => {
    const other = await createUser();
    await db.update(users).set({ role: "admin" }).where(eq(users.id, other.id));
    await startTotpSetup(other.id);
    await db.delete(users).where(eq(users.id, other.id));
    expect(await db.select().from(mfaFactors).where(eq(mfaFactors.userId, other.id))).toHaveLength(0);
  });
});

describe("dados pessoais fora dos registros de erro", () => {
  it("erros do banco ficam sem os valores da consulta, e-mails e tokens", async () => {
    const fake = Object.assign(new Error('Failed query: insert into "users" ("email", "name") values ($1, $2)\nparams: maria.silva@example.com,Maria Silva,diabetes tipo 1'), {
      cause: { message: 'duplicate key value violates unique constraint "users_email_unique"', code: "23505" },
    });
    await logError("teste:seguranca", fake, "/instrutor/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789?x=1");
    const [row] = await db.select().from(errorLog).where(eq(errorLog.source, "teste:seguranca"));
    expect(row!.message).toContain("Failed query");
    expect(row!.message).toContain("23505");
    expect(row!.message).not.toMatch(/maria|Silva|diabetes/i);
    expect(row!.path).toBe("/instrutor/[token]");
  });
});
