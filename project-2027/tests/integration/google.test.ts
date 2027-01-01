import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createEvent, updateEvent } from "@/app/(app)/agenda/actions";
import { GET as loginCallback } from "@/app/api/auth/google/callback/route";
import { GET as calendarCallback } from "@/app/api/google/callback/route";
import { GET as diagnosticsRoute } from "@/app/api/test/google/route";
import { servicesStatus } from "@/lib/admin/system";
import { db } from "@/lib/db";
import { events, googleAccounts } from "@/lib/db/schema";
import { buildGoogleAuthUrl } from "@/lib/google";
import { CALENDAR_SCOPE, OWN_CALENDAR_SCOPE } from "@/lib/google-errors";
import { actAs, createUser, form, signOut, today, type TestUser } from "./helpers";

/**
 * Google (login e Agenda) com as APIs do Google simuladas: permissão da agenda desmarcada no
 * consentimento, API desativada no projeto, cliente/segredo errados, evento apagado no Google e o
 * diagnóstico protegido usado nos testes do app publicado.
 */

const ENV = {
  GOOGLE_CLIENT_ID: "123456789-abcdef.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "segredo-de-teste-google",
  APP_URL: "http://localhost:3000",
  E2E_OUTBOX_SECRET: "segredo-da-caixa-de-saida-0123456789",
};
const previous: Record<string, string | undefined> = {};

type Call = { url: string; method: string; body: string };
let calls: Call[] = [];
let respond: (url: string, call: Call) => Response | Promise<Response>;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let person: TestUser;

beforeAll(async () => {
  for (const k of Object.keys(ENV)) previous[k] = process.env[k];
  Object.assign(process.env, ENV);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      const call = { url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : String(init?.body ?? "") };
      calls.push(call);
      return respond(url, call);
    }),
  );
  person = await createUser();
});
afterAll(() => {
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.unstubAllGlobals();
});
beforeEach(() => {
  calls = [];
  respond = (url) => json(404, { error: `sem resposta simulada para ${url}` });
});

const idToken = (email: string) => `e30.${Buffer.from(JSON.stringify({ email })).toString("base64url")}.sig`;

function connect(code = "codigo-agenda") {
  return calendarCallback(
    new NextRequest(`http://localhost:3000/api/google/callback?code=${code}&state=ESTADO`, {
      headers: { cookie: `p27_google_state=ESTADO.${person.id}` },
    }),
  );
}

function tokenResponse(scope: string) {
  return json(200, { access_token: "token-de-acesso", expires_in: 3600, refresh_token: "token-de-renovacao", id_token: idToken("agenda@example.com"), scope });
}

function eventForm(extra: Record<string, string> = {}) {
  return form({ title: "Consulta", category: "saude", date: today(), startTime: "10:00", endTime: "11:00", recurrence: "none", syncGoogle: "on", ...extra });
}

describe("conectar o Google Agenda", () => {
  it("pede só o necessário: quem é a pessoa e os eventos das agendas dela", () => {
    const asked = () => new URL(buildGoogleAuthUrl("ESTADO")!).searchParams.get("scope");
    expect(asked()).toBe(`openid email ${OWN_CALENDAR_SCOPE}`);
    vi.stubEnv("GOOGLE_CALENDAR_SCOPE", "todas");
    expect(asked()).toBe(`openid email ${CALENDAR_SCOPE}`);
    vi.stubEnv("GOOGLE_CALENDAR_SCOPE", "");
  });

  it("permissão da agenda desmarcada na tela do Google: nada é conectado e a tela explica", async () => {
    actAs(person);
    respond = (url) => (url.startsWith("https://oauth2.googleapis.com/token") ? tokenResponse("openid https://www.googleapis.com/auth/userinfo.email") : json(404, {}));
    const res = await connect();
    expect(res.headers.get("location")).toContain("/ajustes?google=sem_agenda#integracoes");
    expect(await db.select().from(googleAccounts).where(eq(googleAccounts.userId, person.id))).toHaveLength(0);
  });

  it("cliente ou segredo errados no servidor: mensagem de configuração", async () => {
    actAs(person);
    respond = () => json(401, { error: "invalid_client", error_description: "Unauthorized" });
    const res = await connect();
    expect(res.headers.get("location")).toContain("/ajustes?google=configuracao#integracoes");
  });

  it("com a permissão da agenda: conecta e guarda os tokens cifrados", async () => {
    actAs(person);
    respond = (url, call) => {
      expect(url).toBe("https://oauth2.googleapis.com/token");
      const body = new URLSearchParams(call.body);
      expect(body.get("redirect_uri")).toBe("http://localhost:3000/api/google/callback");
      expect(body.get("grant_type")).toBe("authorization_code");
      return tokenResponse(`openid https://www.googleapis.com/auth/userinfo.email ${OWN_CALENDAR_SCOPE}`);
    };
    const res = await connect();
    expect(res.headers.get("location")).toContain("/ajustes?google=conectado#integracoes");
    const [row] = await db.select().from(googleAccounts).where(eq(googleAccounts.userId, person.id));
    expect(row).toMatchObject({ email: "agenda@example.com", lastError: null });
    expect(row!.refreshTokenEnc).not.toContain("token-de-renovacao");
  });
});

describe("enviar compromissos ao Google Agenda", () => {
  it("API desativada no projeto: o compromisso fica salvo, a tela avisa e Ajustes mostra o motivo; depois, sincroniza", async () => {
    actAs(person);
    respond = () =>
      json(403, {
        error: {
          code: 403,
          message: "Google Calendar API has not been used in project 123 before or it is disabled.",
          errors: [{ reason: "accessNotConfigured", domain: "usageLimits" }],
          status: "PERMISSION_DENIED",
        },
      });
    const first = await createEvent(eventForm({ title: "Consulta sem API" }));
    expect(first).toMatchObject({ ok: true, message: expect.stringMatching(/^Compromisso criado\. Não foi enviado ao Google Agenda: .*API do Google Agenda não está ativa/) });
    const saved = (await db.select().from(events).where(eq(events.userId, person.id))).find((e) => e.title === "Consulta sem API");
    expect(saved!.googleEventId).toBeNull();
    const [account] = await db.select().from(googleAccounts).where(eq(googleAccounts.userId, person.id));
    expect(account!.lastError).toMatch(/API do Google Agenda não está ativa/);

    // API ativada: a próxima edição envia, guarda o id do Google e limpa o aviso.
    respond = (url, call) => {
      expect(url).toBe("https://www.googleapis.com/calendar/v3/calendars/primary/events");
      expect(call.method).toBe("POST");
      const body = JSON.parse(call.body) as { summary: string; start: { dateTime: string; timeZone: string }; extendedProperties: { private: Record<string, string> } };
      expect(body.summary).toBe("Consulta sem API");
      expect(body.start).toEqual({ dateTime: `${today()}T10:00:00`, timeZone: "America/Sao_Paulo" });
      expect(body.extendedProperties.private).toMatchObject({ p27: "1", p27EventId: saved!.id });
      return json(200, { id: "evento-google-1" });
    };
    expect(await updateEvent(eventForm({ id: saved!.id, title: "Consulta sem API" }))).toEqual({ ok: true, message: "Compromisso atualizado." });
    const [synced] = await db.select().from(events).where(eq(events.id, saved!.id));
    expect(synced!.googleEventId).toBe("evento-google-1");
    const [clean] = await db.select().from(googleAccounts).where(eq(googleAccounts.userId, person.id));
    expect(clean!.lastError).toBeNull();
  });

  it("evento apagado direto no Google: ao editar no app, é criado de novo", async () => {
    actAs(person);
    const [ev] = await db.select().from(events).where(eq(events.googleEventId, "evento-google-1"));
    respond = (url, call) => {
      if (call.method === "PUT") return json(410, { error: { code: 410, message: "Resource has been deleted", status: "GONE" } });
      return json(200, { id: "evento-google-2" });
    };
    expect(await updateEvent(eventForm({ id: ev!.id, title: "Consulta sem API" }))).toMatchObject({ ok: true, message: "Compromisso atualizado." });
    expect(calls.map((c) => c.method)).toEqual(["PUT", "POST"]);
    const [after] = await db.select().from(events).where(eq(events.id, ev!.id));
    expect(after!.googleEventId).toBe("evento-google-2");
  });

  it("permissão da agenda retirada depois: aviso claro para conectar de novo", async () => {
    actAs(person);
    respond = () => json(403, { error: { code: 403, message: "Request had insufficient authentication scopes.", status: "PERMISSION_DENIED", details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } });
    const res = await createEvent(eventForm({ title: "Sem escopo" }));
    expect(res).toMatchObject({ ok: true, message: expect.stringMatching(/Conectar de novo/) });
  });
});

describe("login com Google: configuração errada no servidor", () => {
  it("segredo recusado pelo Google: a tela de entrada explica (em vez de um erro genérico)", async () => {
    signOut();
    respond = () => json(401, { error: "invalid_client", error_description: "Unauthorized" });
    const res = await loginCallback(
      new NextRequest("http://localhost:3000/api/auth/google/callback?code=codigo&state=ESTADO", { headers: { cookie: "p27_google_login=ESTADO.VERIFICADOR.%2Fhoje" } }),
    );
    expect(res.headers.get("location")).toContain("/entrar?google=configuracao");
  });
});

describe("diagnóstico do Google (testes do app publicado)", () => {
  it("só com o segredo; confere cliente e segredo sem login e mostra o uso em números, sem dados pessoais", async () => {
    const url = "http://localhost:3000/api/test/google";
    expect((await diagnosticsRoute(new NextRequest(url))).status).toBe(401);

    respond = (u, call) => {
      expect(u).toBe("https://oauth2.googleapis.com/token");
      expect(new URLSearchParams(call.body).get("code")).toBe("diagnostico-p27-codigo-invalido");
      return json(400, { error: "invalid_grant", error_description: "Malformed auth code." });
    };
    const ok = await diagnosticsRoute(new NextRequest(url, { headers: { authorization: `Bearer ${ENV.E2E_OUTBOX_SECRET}` } }));
    const body = (await ok.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      configured: true,
      clientIdFormatOk: true,
      redirectUris: { login: "http://localhost:3000/api/auth/google/callback", agenda: "http://localhost:3000/api/google/callback" },
      agendaFlagEnabled: true,
      credentials: { result: "aceitos" },
      agenda: { connected: expect.any(Number), syncedEvents: expect.any(Number) },
    });
    expect((body.agenda as { connected: number }).connected).toBeGreaterThanOrEqual(1);
    const raw = JSON.stringify(body);
    for (const secret of [ENV.GOOGLE_CLIENT_ID, ENV.GOOGLE_CLIENT_SECRET, "agenda@example.com", person.email]) expect(raw).not.toContain(secret);

    respond = () => json(401, { error: "invalid_client", error_description: "Unauthorized" });
    const bad = (await (await diagnosticsRoute(new NextRequest(url, { headers: { authorization: `Bearer ${ENV.E2E_OUTBOX_SECRET}` } }))).json()) as { credentials: { result: string } };
    expect(bad.credentials.result).toBe("cliente_ou_segredo_incorreto");
  });

  it("?verificar=agenda: renova o acesso e consulta a agenda só pelo tipo da resposta (sem ler eventos)", async () => {
    const url = "http://localhost:3000/api/test/google?verificar=agenda";
    const auth = { authorization: `Bearer ${ENV.E2E_OUTBOX_SECRET}` };
    respond = (u, call) => {
      if (u === "https://oauth2.googleapis.com/token") {
        const body = new URLSearchParams(call.body);
        if (body.get("grant_type") === "refresh_token") return json(200, { access_token: "acesso-renovado", expires_in: 3600 });
        return json(400, { error: "invalid_grant" });
      }
      const parsed = new URL(u);
      expect(parsed.pathname).toBe("/calendar/v3/calendars/primary/events");
      expect(parsed.searchParams.get("fields")).toBe("kind");
      expect(parsed.searchParams.get("maxResults")).toBe("1");
      return json(200, { kind: "calendar#events" });
    };
    const ok = (await (await diagnosticsRoute(new NextRequest(url, { headers: auth }))).json()) as { verification: { checked: number; results: unknown[] } };
    expect(ok.verification.checked).toBeGreaterThanOrEqual(1);
    expect(ok.verification.results[0]).toEqual({ refresh: "ok", read: "ok" });

    // API desativada no projeto: a verificação aponta e Ajustes passa a mostrar o motivo.
    respond = (u) =>
      u === "https://oauth2.googleapis.com/token"
        ? json(200, { access_token: "acesso-renovado", expires_in: 3600 })
        : json(403, { error: { code: 403, errors: [{ reason: "accessNotConfigured" }], status: "PERMISSION_DENIED" } });
    const off = (await (await diagnosticsRoute(new NextRequest(url, { headers: auth }))).json()) as { verification: { results: { read: string }[] } };
    expect(off.verification.results[0]!.read).toBe("api_desativada");
    const [row] = await db.select().from(googleAccounts).where(eq(googleAccounts.userId, person.id));
    expect(row!.lastError).toMatch(/API do Google Agenda não está ativa/);

    // Acesso revogado (ou vencido no modo de teste do Google): renovação recusada.
    respond = () => json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
    const revoked = (await (await diagnosticsRoute(new NextRequest(url, { headers: auth }))).json()) as { verification: { results: unknown[] } };
    expect(revoked.verification.results[0]).toEqual({ refresh: "invalid_grant", read: "nao_testado" });
    await db.update(googleAccounts).set({ lastError: null }).where(eq(googleAccounts.userId, person.id));
  });

  it("o painel administrativo resume o uso do Google e avisa quando há conexão com erro", async () => {
    await db.update(googleAccounts).set({ lastError: "Falta a permissão para gerenciar eventos da agenda." }).where(eq(googleAccounts.userId, person.id));
    const line = (await servicesStatus()).find((s) => s.key === "google");
    expect(line).toMatchObject({ state: "aviso", detail: expect.stringMatching(/com a Agenda conectada \(\d+ com erro: Falta a permissão/) });
    await db.update(googleAccounts).set({ lastError: null }).where(eq(googleAccounts.userId, person.id));
  });
});
