import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loginAction } from "@/app/(auth)/actions";
import { checkDatabaseCopyAction, checkKeyCopyAction, createKeyCopyAction, databaseCopyArrivedAction } from "@/app/admin/copias-actions";
import { POST as downloadCopy } from "@/app/api/admin/copia-do-banco/route";
import { GET as exportData } from "@/app/api/export/route";
import { copiesStatus } from "@/lib/admin/backups";
import { checkIncidents } from "@/lib/admin/incidents";
import { NOT_COPIED, openDatabaseCopy, readCopyHeader, tableColumns } from "@/lib/backup/db-file";
import { keyFilePage, parseKeyFile, sealKeys } from "@/lib/backup/keys-file";
import { currentKeyId, dataKeyProblem, sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { actAs, createUser, expectRedirect, form, makeAdmin, signOut, today, type TestUser } from "./helpers";
import { settled } from "./request";

/**
 * Perda total: com os dois arquivos guardados fora do servidor (chaves e banco), refazer o app em
 * outro PostgreSQL e provar que nada mudou.
 */
const TOKEN = "token-do-servidor-para-testes-0123456789";
const PASS = "KJ7PQ-9XWMT-4RHVN-C2FGD-8SBYL";
const RESTORED = "project2027_restaurado_test";
const source = new URL(process.env.DATABASE_URL!);
const restoredUrl = Object.assign(new URL(source), { pathname: `/${RESTORED}` }).toString();
const dir = mkdtempSync(path.join(tmpdir(), "p27-copias-"));
const savedEnv = { ...process.env };
// A situação de quem já ligou a criptografia: é nela que a conferência das chaves também libera os textos.
const ENV: Record<string, string> = { ADMIN_SETUP_TOKEN: TOKEN, VAPID_PRIVATE_KEY: "chave-privada-de-teste", DATA_ENCRYPTION: "ativa" };
/** E-mail em modo de teste (example.com nunca é enviado de verdade). */
const EMAIL: Record<string, string> = {
  EMAIL_PROVIDER: "brevo",
  BREVO_API_KEY: "xkeysib-chave-ficticia-de-teste",
  EMAIL_FROM: "NEXVITA <nao-responda@example.com>",
  E2E_OUTBOX_SECRET: "segredo-ficticio-da-caixa-de-testes",
};
const restoreEnv = (names: string[]) => {
  for (const k of names) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
};

let admin: TestUser;
let ana: TestUser;

const call = (headers: Record<string, string> = { origin: "http://localhost", host: "localhost" }) => downloadCopy(new Request("http://localhost/api/admin/copia-do-banco", { method: "POST", headers }));
const restore = (file: string, env: Record<string, string> = {}) =>
  execFileSync("npx", ["tsx", "scripts/restaurar-banco.ts", file], { env: { ...process.env, DATABASE_URL: restoredUrl, DATABASE_URL_UNPOOLED: "", ...env }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function restoreError(file: string, env: Record<string, string> = {}): string {
  try {
    restore(file, env);
  } catch (error) {
    return String((error as { stderr?: string }).stderr);
  }
  throw new Error("Deveria ter recusado a restauração.");
}

async function recreate(name: string) {
  const root = new Client({ connectionString: Object.assign(new URL(source), { pathname: "/postgres" }).toString() });
  await root.connect();
  await root.query(`drop database if exists "${name}" with (force)`);
  await root.query(`create database "${name}"`);
  await root.end();
}

async function withClient<T>(url: string, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Todas as linhas de todas as tabelas, como texto. */
const fullDump = (url: string) =>
  withClient(url, async (client) => {
    await client.query("set timezone = 'UTC'");
    const out: Record<string, string[]> = {};
    for (const table of Object.keys(await tableColumns(client))) out[table] = (await client.query<{ r: string }>(`select to_jsonb(x)::text as r from "${table}" x`)).rows.map((r) => r.r).sort();
    return out;
  });

/** Tudo o que a pessoa vê na exportação, sem o que não faz parte da cópia (sessões abertas e uso). */
async function exportOf(user: TestUser): Promise<Record<string, unknown>> {
  actAs(user);
  const data = (await (await exportData()).json()) as Record<string, unknown> & { devices: { signedIn?: unknown } };
  delete data.exportedAt;
  delete data.usage;
  delete data.devices.signedIn;
  return JSON.parse(JSON.stringify(data, (_k, v: unknown) => (Array.isArray(v) ? [...v].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)) : v))) as Record<string, unknown>;
}

beforeAll(async () => {
  Object.assign(process.env, ENV);
  admin = await createUser();
  ana = await createUser({ onboarding: { allergies: ["amendoim"], limitations: "Joelho direito" } });
  const seal = sealFor(ana.id);
  await db.insert(t.journalEntries).values({ userId: ana.id, date: today(), title: seal("Título com 'aspas' e \\ barras"), content: seal("Linha 1\nLinha 2\t😣 ação"), tags: seal(["a,b", 'c"d']) });
  await db.insert(t.personalRecords).values({ userId: ana.id, name: "Supino", value: 42.1, date: today(), notes: "Nota" });
  await makeAdmin(admin);
});

afterAll(async () => {
  restoreEnv([...Object.keys(ENV), "DATABASE_URL"]);
  await db.update(t.users).set({ role: "user" }).where(eq(t.users.id, admin.id));
  rmSync(dir, { recursive: true, force: true });
});

const pendingReminder = async () => {
  await checkIncidents();
  return (await db.select().from(t.incidents).where(and(eq(t.incidents.kind, "copias"), isNull(t.incidents.resolvedAt))))[0]?.detail ?? null;
};

describe("quem pode baixar a cópia do banco", () => {
  it("só administrador, verificado há poucos minutos e a partir do próprio site", async () => {
    signOut();
    expect((await call()).status).toBe(401);
    actAs(ana);
    expect((await call()).status).toBe(404);
    actAs(admin);
    expect((await call({})).status).toBe(403);
    expect((await call({ origin: "https://outro.example", host: "localhost" })).status).toBe(403);
    expect((await call({ origin: "null", host: "localhost" })).status).toBe(403);
    await db.update(t.sessions).set({ mfaVerifiedAt: new Date(Date.now() - 11 * 60_000) }).where(eq(t.sessions.userId, admin.id));
    expect((await call()).status).toBe(403);
    await db.update(t.sessions).set({ mfaVerifiedAt: null }).where(eq(t.sessions.userId, admin.id));
    expect((await call()).status).toBe(403);
    await db.update(t.sessions).set({ mfaVerifiedAt: new Date() }).where(eq(t.sessions.userId, admin.id));
    expect(await db.select().from(t.adminAuditLog).where(and(eq(t.adminAuditLog.adminId, admin.id), eq(t.adminAuditLog.action, "criou_copia_do_banco")))).toHaveLength(0);
  });
});

describe("cópia cifrada das chaves pelo painel", () => {
  beforeAll(() => void Object.assign(process.env, EMAIL));
  afterAll(() => restoreEnv(Object.keys(EMAIL)));

  let html = "";
  const asFile = (content: BlobPart) => new File([content], "chaves.html", { type: "text/html" });
  const check = (content: BlobPart, passphrase = PASS) => {
    const fd = form({ passphrase });
    fd.append("file", asFile(content));
    return checkKeyCopyAction(fd);
  };
  const events = (...actions: string[]) => db.select().from(t.adminAuditLog).where(and(eq(t.adminAuditLog.adminId, admin.id), inArray(t.adminAuditLog.action, actions))).orderBy(t.adminAuditLog.id);

  it("exige verificação recente, senha forte repetida e o token do servidor", async () => {
    const calls = [() => createKeyCopyAction(form({ passphrase: PASS, token: TOKEN })), () => check("<html></html>"), () => databaseCopyArrivedAction("0".repeat(64)), () => checkDatabaseCopyAction("0".repeat(64))];
    const verifiedAt = (mfaVerifiedAt: Date | null) => db.update(t.sessions).set({ mfaVerifiedAt }).where(eq(t.sessions.userId, admin.id));
    actAs(ana);
    for (const call of calls) await expect(call()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    actAs(admin);
    // Sessão sem verificação: vai para a tela de verificação.
    await verifiedAt(null);
    for (const call of calls) await expect(call()).rejects.toMatchObject({ digest: expect.stringContaining("/admin/verificar") });
    // Verificada há mais de 10 minutos: nada é feito, e a tela pede a confirmação ali mesmo.
    await verifiedAt(new Date(Date.now() - 11 * 60_000));
    for (const call of calls.slice(0, 2)) expect(await call()).toMatchObject({ ok: false, reason: "identidade" });
    expect(await events("recusou_copia_das_chaves", "recusou_conferencia_das_chaves", "recusou_conferencia_do_banco", "criou_copia_das_chaves")).toEqual([]);
    await db.update(t.sessions).set({ mfaVerifiedAt: new Date() }).where(eq(t.sessions.userId, admin.id));
    expect(await createKeyCopyAction(form({ passphrase: "curta", token: TOKEN }))).toMatchObject({ ok: false, error: expect.stringMatching(/16 caracteres/) });
    expect(await createKeyCopyAction(form({ passphrase: TOKEN, token: TOKEN }))).toMatchObject({ ok: false, error: expect.stringMatching(/colou o token do servidor no campo da senha/) });
    // Com o token errado, a resposta não diz se a senha digitada era o token (isso ajudaria a adivinhá-lo).
    const wrong = await createKeyCopyAction(form({ passphrase: PASS, token: "errado" }));
    expect(wrong).toMatchObject({ ok: false, error: expect.stringMatching(/^Token do servidor incorreto\./) });
    expect(await createKeyCopyAction(form({ passphrase: TOKEN, token: "errado" }))).toEqual(wrong);
    expect((await events("recusou_copia_das_chaves")).map((e) => e.details.motivo)).toEqual(["token", "token"]);
    expect((await copiesStatus()).keysCreateRefused).toMatchObject({ reason: "token" });
  });

  it("entrega só o arquivo cifrado, registra na auditoria e avisa por e-mail", async () => {
    actAs(admin);
    expect((await copiesStatus()).keys).toBe("nenhuma");
    expect(await pendingReminder()).toMatch(/Falta uma cópia conferida das chaves do servidor\. Ainda não há cópia do banco/);
    const result = await createKeyCopyAction(form({ passphrase: PASS, token: TOKEN }));
    // Com a hora no nome, duas cópias do mesmo dia não se confundem.
    expect(result).toMatchObject({ ok: true, data: { fileName: expect.stringMatching(/^nexvita-chaves-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.html$/) } });
    html = (result as { data: { html: string } }).data.html;
    for (const secret of [process.env.APP_SECRET!, process.env.DATA_ENCRYPTION_KEY!, "chave-privada-de-teste", TOKEN, PASS]) expect(html).not.toContain(secret);
    const [audit] = await db.select().from(t.adminAuditLog).where(eq(t.adminAuditLog.action, "criou_copia_das_chaves")).orderBy(desc(t.adminAuditLog.id)).limit(1);
    expect(audit!.details).toMatchObject({ chaves: ["DATA_ENCRYPTION_KEY", "APP_SECRET", "VAPID_PRIVATE_KEY"], criadaEm: parseKeyFile(html)!.criadoEm });
    for (const secret of [process.env.APP_SECRET!, process.env.DATA_ENCRYPTION_KEY!, PASS]) expect(JSON.stringify(audit)).not.toContain(secret);
    await settled();
    const [mail] = await db.select().from(t.emailLog).where(and(eq(t.emailLog.kind, "seguranca"), eq(t.emailLog.testTo, admin.email))).orderBy(desc(t.emailLog.id)).limit(1);
    expect(mail?.testBody).toMatch(/criou uma cópia cifrada das chaves do servidor/);
    // Criar o arquivo encerra o aviso da tentativa anterior, mas ainda falta conferir.
    expect(await copiesStatus()).toMatchObject({ keys: "nao_conferida", keysCreatedCurrent: true, keysCreateRefused: null });
  });

  it("cada conferência recusada fica registrada com o motivo, e a tela consegue mostrar", async () => {
    actAs(admin);
    const reason = async () => (await copiesStatus()).keysCheckRefused?.reason;
    expect(await reason()).toBeUndefined();
    expect(await check(html, `${PASS}x`)).toMatchObject({ ok: false, error: expect.stringMatching(/^A senha não abriu o arquivo criado em \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}\. Cada arquivo tem a própria senha/) });
    expect(await reason()).toBe("senha");
    expect(await check(html, TOKEN)).toMatchObject({ ok: false, error: expect.stringMatching(/^Você colou o token do servidor/) });
    expect(await reason()).toBe("token_como_senha");
    expect(await check("<html>outra coisa</html>")).toMatchObject({ ok: false, error: expect.stringMatching(/não é uma cópia/) });
    expect(await check("x".repeat(300_000))).toMatchObject({ ok: false, error: expect.stringMatching(/não é uma cópia/) });
    expect(await reason()).toBe("arquivo");
    const database = Buffer.from(await (await call()).arrayBuffer());
    expect(await check(new Uint8Array(database))).toMatchObject({ ok: false, error: expect.stringMatching(/^Este é o arquivo do banco/) });
    expect(await reason()).toBe("arquivo_trocado");
    // Arquivo de outro painel (a prévia, por exemplo), com a senha errada e com a certa.
    const other = keyFilePage(await sealKeys({ APP_SECRET: "segredo-de-outro-lugar" }, PASS, new Date("2026-01-02T03:04:05Z"), 100_000));
    expect(await check(other, `${PASS}x`)).toMatchObject({ ok: false, error: expect.stringMatching(/não foi criado neste painel: pode ser um arquivo da prévia/) });
    expect(await check(other)).toMatchObject({ ok: true, data: { complete: false, madeHere: false } });
    expect(await reason()).toBe("chaves_diferentes");
    const logged = await events("recusou_conferencia_das_chaves");
    expect(logged.map((e) => e.details.motivo)).toEqual(["senha", "token_como_senha", "arquivo", "arquivo", "arquivo_trocado", "senha", "chaves_diferentes"]);
    for (const typed of [PASS, TOKEN]) expect(JSON.stringify(logged)).not.toContain(typed);
    // Nenhuma recusa libera a proteção dos textos nem conta como conferência.
    expect(await copiesStatus()).toMatchObject({ keys: "nao_conferida", dataKeyVerified: false });
    expect(dataKeyProblem(await db.select().from(t.dataKeys))).toMatch(/ainda não tem cópia conferida/);
    await db.delete(t.adminAuditLog).where(and(eq(t.adminAuditLog.adminId, admin.id), eq(t.adminAuditLog.action, "criou_copia_do_banco")));
  });

  it("conferir a cópia não mostra valores e libera a proteção dos textos", async () => {
    actAs(admin);
    await db.delete(t.dataKeys);
    expect(dataKeyProblem(await db.select().from(t.dataKeys))).toMatch(/ainda não tem cópia conferida/);
    const ok = await check(html);
    expect(ok).toMatchObject({ ok: true, data: { complete: true, items: [{ name: "DATA_ENCRYPTION_KEY", state: "igual" }, { name: "APP_SECRET", state: "igual" }, { name: "VAPID_PRIVATE_KEY", state: "igual" }] } });
    expect(JSON.stringify(ok)).not.toContain(process.env.APP_SECRET!);
    expect(dataKeyProblem(await db.select().from(t.dataKeys))).toBeNull();
    expect(await copiesStatus()).toMatchObject({ keys: "conferida", dataKeyVerified: true, keysCheckRefused: null });
  });

  it("chave trocada depois: a cópia antiga deixa de valer e o painel avisa", async () => {
    actAs(admin);
    process.env.VAPID_PRIVATE_KEY = "outra-chave-privada";
    expect((await copiesStatus()).keys).toBe("desatualizada");
    expect(await check(html)).toMatchObject({ ok: true, data: { complete: false, items: expect.arrayContaining([{ name: "VAPID_PRIVATE_KEY", state: "diferente" }]) } });
    expect((await copiesStatus()).keys).toBe("desatualizada");
    process.env.VAPID_PRIVATE_KEY = "chave-privada-de-teste";
    expect((await copiesStatus()).keys).toBe("conferida");
  });

  it("troca de chave: a nova entra como adicional, ganha cópia conferida e só então vira a principal", async () => {
    actAs(admin);
    const old = process.env.DATA_ENCRYPTION_KEY!;
    const next = randomBytes(32).toString("base64");
    const problem = async () => dataKeyProblem(await db.select().from(t.dataKeys));
    try {
      // Trocar direto, sem cópia da nova, é recusado na publicação.
      Object.assign(process.env, { DATA_ENCRYPTION_KEY: next, DATA_ENCRYPTION_KEYS_OLD: old });
      expect(await problem()).toMatch(/ainda não tem cópia conferida/);
      // Etapa 1 e 2: disponível como adicional, com cópia criada e conferida.
      Object.assign(process.env, { DATA_ENCRYPTION_KEY: old, DATA_ENCRYPTION_KEYS_OLD: next });
      expect(await problem()).toBeNull();
      const copy = await createKeyCopyAction(form({ passphrase: PASS, token: TOKEN }));
      expect(await check((copy as { data: { html: string } }).data.html)).toMatchObject({ ok: true, data: { complete: true } });
      // Etapa 3: as duas trocam de lugar e a publicação é aceita.
      Object.assign(process.env, { DATA_ENCRYPTION_KEY: next, DATA_ENCRYPTION_KEYS_OLD: old });
      expect(await problem()).toBeNull();
      expect((await copiesStatus()).dataKeyVerified).toBe(true);
      // Tirar a antiga cedo demais: ainda há dados que só ela abre.
      process.env.DATA_ENCRYPTION_KEYS_OLD = "";
      expect(await problem()).toMatch(/Falta no servidor a chave de dados/);
    } finally {
      process.env.DATA_ENCRYPTION_KEY = old;
      process.env.DATA_ENCRYPTION_KEYS_OLD = savedEnv.DATA_ENCRYPTION_KEYS_OLD ?? "";
      const kid = currentKeyId()!;
      await db.delete(t.dataKeys).where(ne(t.dataKeys.kid, kid));
    }
    expect(await check(html)).toMatchObject({ ok: true, data: { complete: true } });
  });

  it("reconhece os arquivos criados antes desta versão, cujo registro não guardava o horário", async () => {
    actAs(admin);
    await db.update(t.adminAuditLog).set({ details: sql`${t.adminAuditLog.details} - 'criadaEm'` }).where(eq(t.adminAuditLog.action, "criou_copia_das_chaves"));
    expect(await check(html)).toMatchObject({ ok: true, data: { complete: true, madeHere: true } });
    // E as recusas antigas, sem motivo guardado, eram sempre do token.
    await db.insert(t.adminAuditLog).values({ adminId: admin.id, adminEmail: admin.email, action: "recusou_copia_das_chaves", details: {}, createdAt: new Date(Date.now() + 1_000) });
    expect((await copiesStatus()).keysCreateRefused).toMatchObject({ reason: "token" });
    await db.delete(t.adminAuditLog).where(and(eq(t.adminAuditLog.adminId, admin.id), eq(t.adminAuditLog.action, "recusou_copia_das_chaves")));
  });

  it("o comando de terminal abre a mesma cópia", () => {
    const file = path.join(dir, "chaves.html");
    writeFileSync(file, html);
    const run = (senha: string) => execFileSync("npx", ["tsx", "scripts/abrir-chaves.ts", file], { env: { ...process.env, SENHA_DA_COPIA: senha }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    expect(run(PASS)).toContain(`DATA_ENCRYPTION_KEY=${process.env.DATA_ENCRYPTION_KEY}`);
    expect(() => run("senha errada mas comprida")).toThrow();
  });
});

describe("perda total e recuperação em outro banco", () => {
  let file = "";
  let bytes: Buffer;

  it("baixa uma cópia cifrada e coerente, sem dado pessoal legível", async () => {
    actAs(admin);
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="nexvita-banco-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}\.p27"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    bytes = Buffer.from(await res.arrayBuffer());
    file = path.join(dir, "banco.p27");
    writeFileSync(file, bytes);
    const text = bytes.toString("latin1");
    for (const personal of [ana.email, ana.id, admin.email, "Joelho", "Supino"]) expect(text).not.toContain(personal);
    // O cabeçalho aberto só tem nomes de tabelas e colunas.
    expect(Object.keys(readCopyHeader(bytes).header).sort()).toEqual(["app", "colunas", "criadoEm", "iv", "kid", "migracoes", "sal"]);
    expect(await copiesStatus()).toMatchObject({ database: "nao_conferida", databaseAgeDays: 0 });
  });

  it("leva todas as tabelas, menos as descartáveis declaradas", async () => {
    const all = Object.keys(await withClient(source.toString(), tableColumns));
    const copied = new Set(Object.keys(openDatabaseCopy(bytes).header.colunas));
    for (const table of all) expect(copied.has(table), table).toBe(!(table in NOT_COPIED));
    for (const table of Object.keys(NOT_COPIED)) expect(all, `${table} existe`).toContain(table);
    for (const table of ["users", "profiles", "journal_entries", "ai_messages", "guardian_links", "admin_passkeys", "mfa_factors", "mfa_recovery_codes", "admin_audit_log", "data_keys", "workout_sets"]) expect(copied, table).toContain(table);
  });

  it("o resumo do arquivo confirma que ele chegou inteiro", async () => {
    actAs(admin);
    const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
    // Chegar inteiro ao aparelho ainda não é conferir o arquivo guardado.
    expect(await databaseCopyArrivedAction(sha(bytes))).toMatchObject({ ok: true });
    expect(await databaseCopyArrivedAction(sha(bytes.subarray(0, -1)))).toMatchObject({ ok: false, error: expect.stringMatching(/não chegou inteiro/) });
    expect((await copiesStatus()).database).toBe("nao_conferida");
    expect(await checkDatabaseCopyAction(sha(bytes.subarray(0, -1)))).toMatchObject({ ok: false, error: expect.stringMatching(/não é igual a nenhuma cópia/) });
    expect(await checkDatabaseCopyAction("' or 1=1 --")).toMatchObject({ ok: false });
    expect(await copiesStatus()).toMatchObject({ database: "nao_conferida", databaseCheckRefused: { reason: "arquivo" } });
    expect(await checkDatabaseCopyAction(sha(bytes))).toMatchObject({ ok: true, data: { createdAt: expect.any(String), rows: openDatabaseCopy(bytes).summary.linhas } });
    expect(await copiesStatus()).toMatchObject({ database: "conferida", databaseCheckRefused: null });
    actAs(ana);
    await expect(checkDatabaseCopyAction(sha(bytes))).rejects.toThrow();
  });

  it("arquivo alterado, cortado ou com outra chave é recusado antes de tocar no banco", async () => {
    await recreate(RESTORED);
    const changed = Buffer.from(bytes);
    changed[changed.length - 200]! ^= 1;
    const write = (name: string, b: Buffer) => (writeFileSync(path.join(dir, name), b), path.join(dir, name));
    expect(restoreError(write("alterado.p27", changed))).toMatch(/alterada, incompleta ou de outra chave/);
    expect(restoreError(write("cortado.p27", bytes.subarray(0, bytes.length - 1000)))).toMatch(/alterada, incompleta ou de outra chave/);
    // Trocar a data no cabeçalho (não cifrado) também invalida.
    const header = Buffer.from(bytes);
    header.write("9", header.indexOf('"criadoEm":"') + 12);
    expect(restoreError(write("cabecalho.p27", header))).toMatch(/alterada, incompleta ou de outra chave/);
    expect(restoreError(file, { DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64") })).toMatch(/abre com a chave .{8}, que não está configurada/);
    expect(restoreError(write("outro.p27", Buffer.from("texto qualquer que não é uma cópia do banco")))).toMatch(/não é uma cópia do banco/);
    expect(Object.keys(await withClient(restoredUrl, tableColumns))).toEqual([]);
  });

  it("não toca em um banco que é de outro sistema", async () => {
    await withClient(restoredUrl, (c) => c.query("create table outra_coisa (id int primary key); insert into outra_coisa values (1)"));
    expect(restoreError(file)).toMatch(/já é usado por outro sistema.*nada foi alterado/);
    expect(await fullDump(restoredUrl)).toEqual({ outra_coisa: ['{"id": 1}'] });
    await recreate(RESTORED);
  });

  it("restaura em um banco novo com todas as linhas idênticas", async () => {
    const out = restore(file);
    expect(out).toMatch(/registros restaurados e conferidos, \d+ referências entre tabelas validadas/);
    const copied = openDatabaseCopy(bytes);
    const [before, after] = await Promise.all([fullDump(source.toString()), fullDump(restoredUrl)]);
    expect(Object.keys(after)).toEqual(Object.keys(before));
    for (const table of Object.keys(before)) {
      if (table in NOT_COPIED) expect(after[table], table).toEqual([]);
      // Registrada durante a geração, a própria auditoria da cópia (e as conferências) ficam de fora.
      else if (table === "admin_audit_log") expect(before[table], table).toEqual(expect.arrayContaining(after[table]!));
      else expect(after[table], table).toEqual(before[table]);
      if (!(table in NOT_COPIED)) expect(after[table], table).toHaveLength(copied.summary.tabelas[table]!.linhas);
    }
    // Referências, índices, gatilhos e contadores voltaram como eram.
    const shape = (url: string) =>
      withClient(url, async (c) => ({
        constraints: (await c.query("select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as d, convalidated from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2")).rows,
        indexes: (await c.query("select tablename, indexdef from pg_indexes where schemaname = 'public' order by 1, 2")).rows,
        triggers: (await c.query("select tgrelid::regclass::text as t, pg_get_triggerdef(oid) as d from pg_trigger where not tgisinternal order by 1, 2")).rows,
      }));
    expect(await shape(restoredUrl)).toEqual(await shape(source.toString()));
    await withClient(restoredUrl, async (c) => {
      const { rows } = await c.query("insert into admin_audit_log (admin_email, action) values ('teste@example.com', 'teste') returning id, (select max(id) from admin_audit_log) as maior");
      expect(Number(rows[0].id)).toBeGreaterThan(Number(rows[0].maior));
      await c.query("delete from admin_audit_log where action = 'teste'");
    });
  });

  it("com as duas cópias em dia, o lembrete do painel se fecha sozinho", async () => {
    expect(await pendingReminder()).toBeNull();
  });

  it("não restaura por cima de um banco com contas", async () => {
    const before = await fullDump(restoredUrl);
    expect(restoreError(file)).toMatch(/já tem contas.*nada foi alterado/);
    expect(await fullDump(restoredUrl)).toEqual(before);
  });

  it("o app volta a funcionar no banco restaurado: entrar com a mesma senha e ver tudo igual", async () => {
    const original = await exportOf(ana);
    const holder = globalThis as unknown as { __p27db: { $client: { end(): Promise<void> } } | undefined };
    const live = holder.__p27db;
    process.env.DATABASE_URL = restoredUrl;
    holder.__p27db = undefined;
    try {
      // A sessão antiga não existe lá: é preciso entrar de novo, com a mesma senha.
      actAs(ana);
      expect((await exportData()).status).toBe(401);
      signOut();
      await expectRedirect(loginAction(form({ email: ana.email, password: ana.password })), "/hoje");
      const { SESSION_COOKIE } = await import("@/lib/auth/session");
      const { request } = await import("./request");
      const restored = { ...ana, token: request.cookies.get(SESSION_COOKIE)! };
      expect(await exportOf(restored)).toEqual(original);
      expect(JSON.stringify(original)).toContain("Linha 1\\nLinha 2\\t😣 ação");
      // A chave de dados registrada na cópia continua valendo para a próxima publicação.
      expect((await db.select().from(t.dataKeys)).map((k) => k.kid)).toContain(currentKeyId());
      expect(dataKeyProblem(await db.select().from(t.dataKeys))).toBeNull();
      expect((await db.execute<{ n: number }>(sql`select count(*)::int as n from users`)).rows[0]!.n).toBeGreaterThan(1);
    } finally {
      await (holder.__p27db as typeof live)?.$client.end();
      holder.__p27db = live;
      process.env.DATABASE_URL = source.toString();
    }
  });
});
