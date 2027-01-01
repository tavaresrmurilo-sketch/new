import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import { passkeyLoginAction, passkeyLoginOptionsAction, passkeyRegisterAction, passkeyRegisterOptionsAction, verifyServerTokenAction } from "@/app/admin/mfa-actions";
import { GET as loginStart } from "@/app/api/auth/google/route";
import { GET as loginCallback } from "@/app/api/auth/google/callback/route";
import { GET as calendarCallback } from "@/app/api/google/callback/route";
import { GET as calendarStart } from "@/app/api/google/connect/route";
import { adminSecurity } from "@/lib/admin/mfa";
import { hashToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { requestAppUrl } from "@/lib/env";
import { actAs, createUser, expectRedirect, form, newSession, type TestUser } from "./helpers";
import { request } from "./request";
import { SoftAuthenticator } from "./soft-authenticator";

/**
 * Depois de uma troca de domínio, o endereço antigo continua funcionando por inteiro, no mesmo banco: entrar com
 * o Google, conectar a agenda e confirmar a identidade no painel valem em cada endereço. Ver
 * docs/dominio-e-continuidade.md. Enquanto houver um endereço só, nada disso muda.
 */
const NEW = "https://novo.example.com";
const OLD = "https://antigo.example.com";
const hosts = { novo: "novo.example.com", antigo: "antigo.example.com", alheio: "site-de-outra-pessoa.example.net" };
const redirectOf = (location: string | null) => new URL(location!).searchParams.get("redirect_uri");

let owner: TestUser;

beforeAll(async () => {
  owner = await createUser();
  await db.update(t.users).set({ role: "admin" }).where(eq(t.users.id, owner.id));
});
beforeEach(() => {
  vi.stubEnv("APP_URL", NEW);
  vi.stubEnv("APP_URL_ANTERIOR", OLD);
  vi.stubEnv("GOOGLE_CLIENT_ID", "123-teste.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "segredo-de-teste");
  vi.stubEnv("ADMIN_SETUP_TOKEN", "token-do-servidor-para-testes-0123456789");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  request.headers.delete("host");
  await db.delete(t.adminAuditLog).where(eq(t.adminAuditLog.adminId, owner.id));
  await db.delete(t.users).where(eq(t.users.id, owner.id));
});

describe("o endereço do pedido só escolhe entre os configurados", () => {
  it("o antigo responde por si; qualquer outro vale como o oficial", () => {
    expect(requestAppUrl(hosts.antigo)).toBe(OLD);
    expect(requestAppUrl("ANTIGO.example.com")).toBe(OLD);
    for (const host of [hosts.novo, hosts.alheio, "antigo.example.com.invasor.net", "antigo.example.com:8443", "", null, undefined]) expect(requestAppUrl(host)).toBe(NEW);
  });

  it("sem endereço anterior, ou com um inválido, tudo continua no oficial", () => {
    for (const value of ["", "isto não é um endereço", NEW, `${NEW}/`]) {
      vi.stubEnv("APP_URL_ANTERIOR", value);
      expect(requestAppUrl(hosts.antigo)).toBe(NEW);
    }
  });
});

describe("Google em cada endereço", () => {
  const start = (host: string) => loginStart(new NextRequest(`https://${host}/api/auth/google`, { headers: { host } }));

  it("o login volta para o endereço em que a pessoa estava", async () => {
    expect(redirectOf((await start(hosts.novo)).headers.get("location"))).toBe(`${NEW}/api/auth/google/callback`);
    expect(redirectOf((await start(hosts.antigo)).headers.get("location"))).toBe(`${OLD}/api/auth/google/callback`);
    expect(redirectOf((await start(hosts.alheio)).headers.get("location"))).toBe(`${NEW}/api/auth/google/callback`);
  });

  it("a agenda também, e a troca do código usa o mesmo endereço da ida", async () => {
    await newSession(owner);
    const sent: Array<string | null> = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(new URLSearchParams(init.body as URLSearchParams).get("redirect_uri"));
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    });
    for (const [host, base] of [
      [hosts.antigo, OLD],
      [hosts.novo, NEW],
    ] as const) {
      const go = await calendarStart(new Request(`https://${host}/api/google/connect`, { headers: { host } }));
      expect(redirectOf(go.headers.get("location"))).toBe(`${base}/api/google/callback`);
      await calendarCallback(new NextRequest(`https://${host}/api/google/callback?code=c&state=E`, { headers: { host, cookie: `p27_google_state=E.${owner.id}` } }));
      await loginCallback(new NextRequest(`https://${host}/api/auth/google/callback?code=c&state=E`, { headers: { host, cookie: "p27_google_login=E.VERIFICADOR.%2Fhoje" } }));
    }
    expect(sent).toEqual([`${OLD}/api/google/callback`, `${OLD}/api/auth/google/callback`, `${NEW}/api/google/callback`, `${NEW}/api/auth/google/callback`]);
    vi.unstubAllGlobals();
  });
});

describe("Face ID do painel em cada endereço", () => {
  const at = (host: string) => request.headers.set("host", host);
  const passkeys = async () => (await adminSecurity(owner.id, (await db.select({ id: t.sessions.id }).from(t.sessions).where(eq(t.sessions.tokenHash, hashToken(owner.token))))[0]!.id)).passkeys;
  const registerOptions = async () => ((await passkeyRegisterOptionsAction()) as unknown as { data: { options: PublicKeyCredentialCreationOptionsJSON } }).data.options;
  const loginOptions = async () => ((await passkeyLoginOptionsAction()) as unknown as { data: { options: PublicKeyCredentialRequestOptionsJSON } }).data.options;
  const before = new SoftAuthenticator(OLD, { synced: true });
  const after = new SoftAuthenticator(NEW, { synced: true });

  it("o aparelho cadastrado no endereço antigo continua valendo nele, e o novo endereço pede um cadastro próprio", async () => {
    await newSession(owner);
    at(hosts.antigo);
    await expectRedirect(verifyServerTokenAction(form({ token: "token-do-servidor-para-testes-0123456789" })), "/admin");
    const old = await registerOptions();
    expect(old.rp.id).toBe(hosts.antigo);
    expect(await passkeyRegisterAction(before.create(old), "iPhone no endereço antigo")).toMatchObject({ ok: true });
    expect(await passkeys()).toBe(1);

    at(hosts.novo);
    expect(await passkeys()).toBe(0);
    const fresh = await registerOptions();
    expect(fresh.rp.id).toBe(hosts.novo);
    expect(fresh.excludeCredentials).toEqual([]);
    expect(await passkeyRegisterAction(after.create(fresh), "iPhone no endereço novo")).toMatchObject({ ok: true });
  });

  it("cada endereço só aceita a sua passkey", async () => {
    for (const [host, device] of [
      [hosts.antigo, before],
      [hosts.novo, after],
    ] as const) {
      await newSession(owner);
      at(host);
      const options = await loginOptions();
      expect(options.rpId).toBe(host);
      expect(options.allowCredentials).toHaveLength(1);
      expect(await passkeyLoginAction(device.get(options))).toMatchObject({ ok: true });
    }
    // Passkey do endereço antigo apresentada no novo: recusada.
    await newSession(owner);
    at(hosts.novo);
    const options = await loginOptions();
    expect(await passkeyLoginAction(before.get({ ...options, rpId: hosts.antigo }))).toMatchObject({ ok: false });
    actAs(owner);
  });
});
