import { and, desc, eq, gt, isNull, max } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requestCodeAction } from "@/app/(auth)/acesso-actions";
import { loginAction, requestResetAction } from "@/app/(auth)/actions";
import { sendAdminTestEmail, testEmailConnection } from "@/app/admin/actions";
import { GET as cronReminders } from "@/app/api/cron/reminders/route";
import { GET as diagnosticsRoute } from "@/app/api/test/email/route";
import { checkIncidents } from "@/lib/admin/incidents";
import { requestPasswordReset, sendVerification } from "@/lib/auth/account-email";
import { peekEmailToken } from "@/lib/auth/email-tokens";
import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { emailLog, emailTokens, incidents, users } from "@/lib/db/schema";
import { DELIVERY_LOOKUPS_PER_RUN, syncEmailDeliveries } from "@/lib/email/provider-status";
import { newcomerDailyLimit, RETRY_DELAY_MS, sendEmail } from "@/lib/email/send";
import { actAs, createUser, form, formToken, freshIp, signOut, type TestUser, makeAdmin } from "./helpers";
import { request, settled } from "./request";

/**
 * Envio real pela Brevo com a API simulada: o que o app manda, o que guarda e como reage a cada
 * resposta (sucesso com id, IP bloqueado, instabilidade, rede). Endereços fora dos domínios de
 * teste, para passar pelo caminho de produção.
 */

const ENV = {
  CRON_SECRET: "segredo-do-agendador-de-teste-0123456789",
  BREVO_API_KEY: "xkeysib-chave-falsa-de-teste",
  // Nome com as letras trocadas e aspas coladas, como cadastrado na Vercel.
  EMAIL_FORM: '"PROJECT 2027 <remetente@meuapp.com.br>"',
  APP_URL: "https://app.test",
  E2E_OUTBOX_SECRET: "segredo-da-caixa-de-saida-0123456789",
};
const CLEARED = ["EMAIL_PROVIDER", "EMAIL_FROM", "RESEND_API_KEY"];
const previous: Record<string, string | undefined> = {};

type Call = { url: string; method: string; headers: Record<string, string>; body: Record<string, unknown> | null };
let calls: Call[] = [];
let respond: (url: string, call: Call) => Response | Promise<Response>;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const accepted = (n = 1) => json(201, { messageId: `<20261217.${n}@smtp-relay.mailin.fr>` });

let seq = 0;
/** Endereço "real" (não é domínio de teste): o e-mail passa pela API da Brevo. */
function realEmail(prefix = "pessoa"): string {
  seq += 1;
  return `${prefix}.${Date.now().toString(36)}.${seq}@provedor-real.com.br`;
}

/** Registros de envio criados por este arquivo (apagados no fim: o banco é compartilhado). */
let firstLogId = 0;

beforeAll(async () => {
  const [row] = await db.select({ id: max(emailLog.id) }).from(emailLog);
  firstLogId = row?.id ?? 0;
  for (const k of [...Object.keys(ENV), ...CLEARED]) previous[k] = process.env[k];
  for (const k of CLEARED) delete process.env[k];
  Object.assign(process.env, ENV);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      const headers = Object.fromEntries(new Headers(init?.headers).entries());
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      const call = { url, method: init?.method ?? "GET", headers, body };
      calls.push(call);
      return respond(url, call);
    }),
  );
});
afterAll(async () => {
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.unstubAllGlobals();
  await db.delete(emailLog).where(gt(emailLog.id, firstLogId));
  await db.delete(incidents).where(eq(incidents.kind, "email"));
});
beforeEach(() => {
  calls = [];
  respond = () => accepted();
});

const sends = () => calls.filter((c) => c.url === "https://api.brevo.com/v3/smtp/email");

async function lastLog() {
  const [row] = await db.select().from(emailLog).orderBy(desc(emailLog.id)).limit(1);
  return row!;
}

/** Conta com e-mail real já existente (sem passar pelo cadastro). */
async function realUser(options: { verified?: boolean } = {}) {
  const email = realEmail("conta");
  const [user] = await db
    .insert(users)
    .values({ name: "Pessoa Real", email, passwordHash: await hashPassword("senha-forte-2027"), verificationRequired: true, emailVerifiedAt: options.verified ? new Date() : null, isTest: false })
    .returning({ id: users.id, email: users.email, name: users.name });
  return { ...user!, password: "senha-forte-2027" };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function linkToken(call: Call, path: string): string {
  const text = String(call.body?.htmlContent ?? "");
  const match = new RegExp(`${path}\\?token=([A-Za-z0-9_-]+)`).exec(text);
  if (!match) throw new Error(`link ${path} não encontrado`);
  return match[1]!;
}

describe("envio pela API da Brevo", () => {
  it("manda remetente (de EMAIL_FORM, sem aspas), destinatário, HTML, etiqueta e chave de idempotência; guarda o id devolvido", async () => {
    const to = realEmail();
    const result = await sendEmail({ kind: "verificacao", to: to.toUpperCase(), subject: "Assunto", html: "<p>Oi</p>", text: "Oi" });
    expect(result).toEqual({ ok: true, messageId: "<20261217.1@smtp-relay.mailin.fr>" });
    expect(sends()).toHaveLength(1);
    const [call] = sends();
    expect(call!.method).toBe("POST");
    expect(call!.headers["api-key"]).toBe(ENV.BREVO_API_KEY);
    // A Brevo usa um único tipo de corpo por envio: só o HTML vai (o texto puro é para os outros provedores).
    expect(call!.body).toEqual({
      sender: { name: "PROJECT 2027", email: "remetente@meuapp.com.br" },
      to: [{ email: to }],
      subject: "Assunto",
      htmlContent: "<p>Oi</p>",
      tags: ["verificacao"],
      headers: { idempotencyKey: expect.stringMatching(UUID) },
    });
    const log = await lastLog();
    expect(log).toMatchObject({ kind: "verificacao", provider: "brevo", status: "enviado", attempts: 1, providerMessageId: "<20261217.1@smtp-relay.mailin.fr>", error: null });
    // O registro nunca guarda o endereço em claro (só um HMAC).
    expect(JSON.stringify(log)).not.toContain(to);
  });

  it("IP não autorizado: não repete, registra o motivo sem o endereço e devolve o código", async () => {
    respond = () =>
      json(401, {
        code: "unauthorized",
        message: "We have detected you are using an unrecognised IP address 54.94.1.2. If you performed this action make sure to add the new IP address in this link: https://app.brevo.com/security/authorised_ips",
      });
    const to = realEmail();
    expect(await sendEmail({ kind: "nova_senha", to, subject: "S", html: "<p>x</p>", text: "x" })).toEqual({ ok: false, reason: "provider_error", code: "ip_bloqueado" });
    expect(sends()).toHaveLength(1);
    const log = await lastLog();
    expect(log).toMatchObject({ status: "erro", errorCode: "ip_bloqueado", attempts: 1 });
    expect(log.error).toMatch(/^ip_bloqueado \(HTTP 401\): unauthorized: We have detected/);
    expect(log.error).not.toContain(to);
  });

  it("instabilidade passageira (5xx): uma nova tentativa, e o e-mail sai", async () => {
    let n = 0;
    respond = () => (++n === 1 ? json(502, { message: "Bad gateway" }) : accepted(2));
    const started = Date.now();
    expect(await sendEmail({ kind: "senha_alterada", to: realEmail(), subject: "S", html: "<p>x</p>", text: "x" })).toMatchObject({ ok: true });
    expect(sends()).toHaveLength(2);
    // A mesma chave nas duas tentativas: a Brevo nunca entrega o e-mail em dobro.
    const keys = sends().map((c) => (c.body?.headers as { idempotencyKey: string }).idempotencyKey);
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).toBe(keys[0]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(RETRY_DELAY_MS.padrao - 50);
    expect(await lastLog()).toMatchObject({ status: "enviado", attempts: 2, providerMessageId: "<20261217.2@smtp-relay.mailin.fr>" });
  });

  it("falha de rede nas duas tentativas fica registrada; tempo esgotado é repetido com a mesma chave", async () => {
    respond = () => {
      throw new TypeError("fetch failed");
    };
    expect(await sendEmail({ kind: "verificacao", to: realEmail(), subject: "S", html: "<p>x</p>", text: "x" })).toMatchObject({ ok: false, code: "rede" });
    expect(sends()).toHaveLength(2);
    expect(await lastLog()).toMatchObject({ status: "erro", errorCode: "rede", attempts: 2 });

    calls = [];
    respond = () => {
      const error = new Error("The operation was aborted due to timeout");
      error.name = "TimeoutError";
      throw error;
    };
    expect(await sendEmail({ kind: "verificacao", to: realEmail(), subject: "S", html: "<p>x</p>", text: "x" })).toMatchObject({ ok: false, code: "tempo_esgotado" });
    expect(sends()).toHaveLength(2);
    expect(await lastLog()).toMatchObject({ status: "erro", errorCode: "tempo_esgotado", attempts: 2 });
  });

  it("a primeira tentativa chegou e só a resposta se perdeu: a Brevo recusa a repetida (duplicate_parameter) e conta como enviado", async () => {
    let n = 0;
    respond = () => {
      if (++n === 1) {
        const error = new Error("The operation was aborted due to timeout");
        error.name = "TimeoutError";
        throw error;
      }
      return json(400, { code: "duplicate_parameter", message: "Duplicate idempotency key" });
    };
    expect(await sendEmail({ kind: "verificacao", to: realEmail(), subject: "S", html: "<p>x</p>", text: "x" })).toEqual({ ok: true, messageId: null });
    expect(sends()).toHaveLength(2);
    expect(await lastLog()).toMatchObject({ status: "enviado", attempts: 2, providerMessageId: null });
  });
});

describe("links de uso único quando o envio falha", () => {
  it("nova senha: se o e-mail novo não sai, o link anterior continua valendo; quando sai, só o mais novo vale", async () => {
    const user = await realUser({ verified: true });
    expect(await requestPasswordReset(user.email)).toMatchObject({ ok: true });
    const first = linkToken(sends()[0]!, "/redefinir-senha");
    expect(sends()[0]!.body?.htmlContent).toContain(`href="https://app.test/redefinir-senha?token=${first}"`);

    // Provedor fora do ar: o link recém-criado é descartado e o anterior segue válido.
    calls = [];
    respond = () => json(503, { message: "Service unavailable" });
    expect(await requestPasswordReset(user.email)).toMatchObject({ ok: false, code: "indisponivel" });
    expect(await peekEmailToken(first, "senha")).toMatchObject({ userId: user.id });
    const open = await db.select().from(emailTokens).where(and(eq(emailTokens.userId, user.id), eq(emailTokens.purpose, "senha"), isNull(emailTokens.usedAt)));
    expect(open).toHaveLength(1);

    // Volta a funcionar: o novo link vale e o anterior deixa de valer.
    calls = [];
    respond = () => accepted(3);
    expect(await requestPasswordReset(user.email)).toMatchObject({ ok: true });
    const second = linkToken(sends()[0]!, "/redefinir-senha");
    expect(await peekEmailToken(second, "senha")).toMatchObject({ userId: user.id });
    expect(await peekEmailToken(first, "senha")).toBeNull();
  });

  it("confirmação de e-mail: links anteriores seguem válidos até vencer (todos confirmam o mesmo endereço)", async () => {
    const user = await realUser();
    await sendVerification(user);
    await sendVerification(user);
    const [a, b] = sends().map((c) => linkToken(c, "/verificar-email"));
    expect(a).not.toBe(b);
    expect(await peekEmailToken(a, "verificar")).not.toBeNull();
    expect(await peekEmailToken(b, "verificar")).not.toBeNull();
  });
});

describe("telas quando o envio falha", () => {
  it("código de acesso: se o e-mail não sai, a tela avisa e dá para pedir outro na mesma hora", async () => {
    signOut();
    request.ip = freshIp();
    const ask = (email: string) => requestCodeAction(form({ email, formToken: formToken(), website: "" }));
    const email = realEmail("codigo");
    respond = () => json(500, { message: "Internal error" });
    expect(await ask(email)).toMatchObject({ ok: false, error: expect.stringMatching(/Não foi possível enviar o código agora/) });
    calls = [];
    respond = () => accepted(4);
    expect(await ask(email)).toMatchObject({ ok: true });
    expect(sends()).toHaveLength(1);
    expect(sends()[0]!.body?.subject).toMatch(/^\d{6} é o seu código do PROJECT 2027$/);
  });

  it("a parte do dia para endereços novos acaba sem travar quem já tem conta; a resposta não diz quem tem", async () => {
    const user = await realUser({ verified: true });
    const ask = (email: string) => {
      signOut();
      request.ip = freshIp();
      return requestCodeAction(form({ email, formToken: formToken(), website: "" }));
    };
    const fill = (n: number, kind: "codigo" | "codigo_novo") => db.insert(emailLog).values(Array.from({ length: n }, () => ({ kind, toHash: "x", provider: "brevo", status: "enviado" })));
    await db.delete(emailLog).where(gt(emailLog.id, firstLogId));
    expect(newcomerDailyLimit()).toBe(150);

    await fill(149, "codigo_novo");
    // O último e-mail da parte dos endereços novos ainda sai.
    expect(await ask(realEmail("novo"))).toMatchObject({ ok: true, data: { masked: expect.any(String) } });
    expect(await lastLog()).toMatchObject({ kind: "codigo_novo", status: "enviado" });

    calls = [];
    const unknown = realEmail("novo");
    const refused = await ask(unknown);
    await settled();
    expect(sends()).toEqual([]);
    expect(await lastLog()).toMatchObject({ kind: "codigo_novo", status: "limite" });
    const known = await ask(user.email);
    await settled();
    expect(sends()).toHaveLength(1);
    expect(await lastLog()).toMatchObject({ kind: "codigo", status: "enviado" });
    // Mesma resposta para os dois, fora o próprio e-mail.
    const shape = (r: typeof known, email: string) => JSON.stringify(r).replaceAll(email, "E").replace(/"masked":"[^"]+"/, '"masked":"M"');
    expect(shape(refused, unknown)).toBe(shape(known, user.email));
    expect(known).toMatchObject({ ok: true, data: { onlyAccounts: true } });

    // Os envios barrados não gastam o total do dia; com o total no fim, a resposta volta a ser uma só para todos.
    await fill(98, "codigo");
    expect(await ask(user.email.replace("@", "+outro@"))).toMatchObject({ ok: true, data: { onlyAccounts: true } });
    await settled();
    await fill(1, "codigo");
    const message = { ok: false, error: expect.stringMatching(/atingiu o limite de hoje/) };
    expect(await ask(realEmail("novo"))).toMatchObject(message);
    expect(await ask((await realUser()).email)).toMatchObject(message);
    await db.delete(emailLog).where(gt(emailLog.id, firstLogId));
  });

  it("login de conta não confirmada: diz a verdade sobre o envio do novo link", async () => {
    const user = await realUser();
    signOut();
    request.ip = freshIp();
    respond = () => json(401, { code: "unauthorized", message: "Key not found" });
    expect(await loginAction(form({ email: user.email, password: user.password }))).toMatchObject({ ok: false, error: expect.stringMatching(/Não conseguimos enviar o e-mail agora/) });
    respond = () => accepted(5);
    expect(await loginAction(form({ email: user.email, password: user.password }))).toMatchObject({ ok: false, error: expect.stringMatching(/enviamos um novo link/) });
  });

  it("nova senha: resposta igual com ou sem falha do provedor (não revela se a conta existe)", async () => {
    const user = await realUser({ verified: true });
    respond = () => json(500, {});
    request.ip = freshIp();
    const failed = await requestResetAction(form({ email: user.email }));
    await settled();
    expect(await lastLog()).toMatchObject({ kind: "nova_senha", status: "erro" });
    respond = () => accepted(6);
    const sent = await requestResetAction(form({ email: user.email }));
    await settled();
    expect(await lastLog()).toMatchObject({ kind: "nova_senha", status: "enviado" });
    const missing = await requestResetAction(form({ email: realEmail("ninguem") }));
    expect(failed).toEqual(sent);
    expect(missing).toEqual(sent);
  });
});

describe("entrega consultada na Brevo e diagnóstico", () => {
  it("atualiza entregue, não entregue (com motivo sem endereço) e mantém pendente quem ainda não tem evento", async () => {
    const old = new Date(Date.now() - 5 * 60_000);
    const ids = await db
      .insert(emailLog)
      .values([
        { kind: "verificacao", toHash: "h1", provider: "brevo", status: "enviado", providerMessageId: "<ok@relay>", createdAt: old },
        { kind: "nova_senha", toHash: "h2", provider: "brevo", status: "enviado", providerMessageId: "<bounce@relay>", createdAt: old },
        { kind: "responsavel", toHash: "h3", provider: "brevo", status: "enviado", providerMessageId: "<pendente@relay>", createdAt: old },
      ])
      .returning({ id: emailLog.id, messageId: emailLog.providerMessageId });
    respond = (url) => {
      const id = new URL(url).searchParams.get("messageId");
      if (id === "<ok@relay>") return json(200, { events: [{ event: "delivered" }, { event: "requests" }] });
      if (id === "<bounce@relay>") return json(200, { events: [{ event: "hardBounces", reason: "550 5.1.1 <x@destino.com.br>: user unknown" }, { event: "requests" }] });
      return json(200, { events: [{ event: "requests" }] });
    };
    const result = await syncEmailDeliveries();
    expect(result!.checked).toBeGreaterThanOrEqual(3);
    const rows = await db.select().from(emailLog).where(eq(emailLog.toHash, "h1"));
    expect(rows[0]).toMatchObject({ delivery: "entregue", deliveryDetail: null });
    const [bounced] = await db.select().from(emailLog).where(eq(emailLog.id, ids[1]!.id));
    expect(bounced).toMatchObject({ delivery: "falhou", deliveryDetail: "550 5.1.1 <[e-mail]>: user unknown" });
    const [pending] = await db.select().from(emailLog).where(eq(emailLog.id, ids[2]!.id));
    expect(pending!.delivery).toBeNull();
    expect(pending!.deliveryCheckedAt).toBeInstanceOf(Date);
    expect(calls.every((c) => c.url.startsWith("https://api.brevo.com/v3/smtp/statistics/events?") && c.headers["api-key"] === ENV.BREVO_API_KEY)).toBe(true);

    // Logo em seguida não consulta de novo os pendentes (espera 10 minutos).
    calls = [];
    await syncEmailDeliveries();
    expect(calls.filter((c) => c.url.includes("pendente"))).toHaveLength(0);
  });

  it("respeita o limite da Brevo (5 consultas por minuto): no máximo 4 por rodada", async () => {
    const old = new Date(Date.now() - 6 * 60_000);
    await db.insert(emailLog).values(Array.from({ length: 6 }, (_, i) => ({ kind: "verificacao", toHash: `h-lote-${i}`, provider: "brevo", status: "enviado", providerMessageId: `<lote-${i}@relay>`, createdAt: old })));
    respond = () => json(200, { events: [{ event: "delivered" }] });
    calls = [];
    const result = await syncEmailDeliveries();
    expect(result!.checked).toBe(DELIVERY_LOOKUPS_PER_RUN);
    expect(calls).toHaveLength(DELIVERY_LOOKUPS_PER_RUN);
    // A próxima rodada continua de onde parou.
    calls = [];
    await syncEmailDeliveries();
    expect(calls.length).toBeGreaterThanOrEqual(2);
  });

  it("o agendador de 15 em 15 minutos também consulta a entrega", async () => {
    const [row] = await db
      .insert(emailLog)
      .values({ kind: "verificacao", toHash: "h-cron", provider: "brevo", status: "enviado", providerMessageId: "<cron@relay>", createdAt: new Date(Date.now() - 5 * 60_000) })
      .returning({ id: emailLog.id });
    respond = (url) => (url.includes("statistics/events") ? json(200, { events: [{ event: "delivered" }] }) : json(404, {}));
    const res = await cronReminders(new Request("http://localhost/api/cron/reminders", { headers: { authorization: `Bearer ${ENV.CRON_SECRET}` } }));
    const body = (await res.json()) as { emails?: { checked: number } | null };
    expect(body.emails?.checked).toBeGreaterThanOrEqual(1);
    const [after] = await db.select().from(emailLog).where(eq(emailLog.id, row!.id));
    expect(after!.delivery).toBe("entregue");
  });

  it("e-mails não entregues (devolvidos) contam para o incidente de e-mail", async () => {
    // Só os registros deste teste: os anteriores deste arquivo saem da conta.
    await db.delete(emailLog).where(gt(emailLog.id, firstLogId));
    await db.delete(incidents).where(eq(incidents.kind, "email"));
    await db.insert(emailLog).values(Array.from({ length: 5 }, (_, i) => ({ kind: "verificacao", toHash: `h-dev-${i}`, provider: "brevo", status: "enviado", delivery: "falhou" })));
    await checkIncidents();
    const [open] = await db.select().from(incidents).where(and(eq(incidents.kind, "email"), isNull(incidents.resolvedAt)));
    expect(open).toMatchObject({ title: "E-mails falhando", detail: expect.stringMatching(/^5 e-mails com erro, barrados pelo limite do dia ou não entregues/) });
    await db.delete(emailLog).where(gt(emailLog.id, firstLogId));
    await checkIncidents();
    expect(await db.select().from(incidents).where(and(eq(incidents.kind, "email"), isNull(incidents.resolvedAt)))).toEqual([]);
  });

  it("rota de diagnóstico: só com o segredo; confere chave, IP e remetente sem devolver segredos", async () => {
    const url = "http://localhost/api/test/email";
    expect((await diagnosticsRoute(new NextRequest(url))).status).toBe(401);

    respond = (u) => {
      if (u.endsWith("/v3/account")) return json(200, { email: "dona@conta.com", plan: [{ type: "free", credits: 297 }], relay: { enabled: true, data: { userName: "login-smtp" } } });
      if (u.endsWith("/v3/senders")) return json(200, { senders: [{ email: "REMETENTE@meuapp.com.br", active: true }] });
      return json(404, {});
    };
    const ok = await diagnosticsRoute(new NextRequest(url, { headers: { authorization: `Bearer ${ENV.E2E_OUTBOX_SECRET}` } }));
    const body = (await ok.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      configured: true,
      provider: "brevo",
      fromVariable: "EMAIL_FORM",
      keyKind: "api",
      connection: { ok: true, plan: "free", credits: 297, relayEnabled: true },
      sender: { found: true, active: true },
      problems: [],
    });
    const raw = JSON.stringify(body);
    for (const secret of [ENV.BREVO_API_KEY, "remetente@meuapp.com.br", "dona@conta.com", "login-smtp"]) expect(raw.toLowerCase()).not.toContain(secret.toLowerCase());

    respond = () => json(401, { code: "unauthorized", message: "We have detected you are using an unrecognised IP address 1.2.3.4." });
    const blocked = (await (await diagnosticsRoute(new NextRequest(url, { headers: { authorization: `Bearer ${ENV.E2E_OUTBOX_SECRET}` } }))).json()) as { connection: { ok: boolean; code: string }; problems: string[] };
    expect(blocked.connection).toMatchObject({ ok: false, code: "ip_bloqueado" });
    expect(blocked.problems.join(" ")).toMatch(/IPs autorizados/);
  });
});

describe("painel administrativo: testes de e-mail", () => {
  let admin: TestUser;
  beforeAll(async () => {
    // Conta criada sem provedor configurado (entra direto, sem confirmar o e-mail).
    delete process.env.BREVO_API_KEY;
    try {
      admin = await createUser();
    } finally {
      process.env.BREVO_API_KEY = ENV.BREVO_API_KEY;
    }
    await makeAdmin(admin);
  });
  afterAll(async () => {
    await db.update(users).set({ role: "user" }).where(eq(users.id, admin.id));
  });

  it("testar conexão mostra o resultado e o motivo da falha", async () => {
    actAs(admin);
    respond = (u) => (u.endsWith("/v3/account") ? json(200, { plan: [{ type: "free", credits: 300 }], relay: { enabled: true } }) : json(200, { senders: [{ email: "remetente@meuapp.com.br", active: true }] }));
    expect(await testEmailConnection()).toMatchObject({ ok: true, message: expect.stringMatching(/chave aceita, IP do servidor liberado e remetente validado\. Plano free, 300 créditos/) });
    respond = (u) => (u.endsWith("/v3/account") ? json(200, { plan: [{ type: "free" }] }) : json(200, { senders: [{ email: "remetente@meuapp.com.br", active: false }] }));
    expect(await testEmailConnection()).toMatchObject({ ok: false, error: expect.stringMatching(/ainda não foi validado/) });
  });

  it("e-mail de teste vai para o próprio administrador", async () => {
    actAs(admin);
    expect(await sendAdminTestEmail()).toMatchObject({ ok: true });
    // Conta de teste (example.com): fica na caixa de saída de testes, sem chamar a Brevo.
    const [row] = await db.select().from(emailLog).where(eq(emailLog.testTo, admin.email)).orderBy(desc(emailLog.id)).limit(1);
    expect(row).toMatchObject({ kind: "teste" });
    expect(JSON.parse(row!.testBody!)).toMatchObject({ subject: "Teste de envio do PROJECT 2027" });
  });
});
