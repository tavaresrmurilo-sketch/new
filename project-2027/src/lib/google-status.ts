import "server-only";
import { count, desc, eq, isNotNull, max, sql } from "drizzle-orm";
import { googleLoginRedirectUri } from "@/lib/auth/google-login";
import { db } from "@/lib/db";
import { events, googleAccounts, oauthAccounts } from "@/lib/db/schema";
import { googleConfig } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { checkCalendarAccess, googleRedirectUri } from "@/lib/google";

const TOKEN_URL = "https://oauth2.googleapis.com/token";

export type GoogleCredentialsCheck =
  | { result: "aceitos" }
  | { result: "cliente_ou_segredo_incorreto" }
  | { result: "nao_configurado" }
  | { result: "indisponivel"; status: number | null };

/**
 * Confere o cliente e o segredo sem login: troca um código propositalmente inválido no endpoint de
 * token. Com cliente e segredo certos, o Google responde "invalid_grant" (o código é que está
 * errado); com o segredo errado, responde "invalid_client". Nada é criado no Google.
 */
export async function checkGoogleCredentials(): Promise<GoogleCredentialsCheck> {
  const cfg = googleConfig();
  const redirectUri = googleRedirectUri();
  if (!cfg || !redirectUri) return { result: "nao_configurado" };
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: "diagnostico-p27-codigo-invalido",
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (body.error === "invalid_grant") return { result: "aceitos" };
    if (body.error === "invalid_client" || body.error === "unauthorized_client") return { result: "cliente_ou_segredo_incorreto" };
    return { result: "indisponivel", status: res.status };
  } catch {
    return { result: "indisponivel", status: null };
  }
}

/** Uso do login com Google e da Agenda, só em números (sem e-mails nem nomes). */
export async function googleUsage() {
  const [logins] = await db
    .select({ n: count(), lastLoginAt: max(oauthAccounts.lastLoginAt), lastLinkedAt: max(oauthAccounts.createdAt) })
    .from(oauthAccounts)
    .where(eq(oauthAccounts.provider, "google"));
  const [agenda] = await db.select({ n: count(), lastConnectedAt: max(googleAccounts.connectedAt) }).from(googleAccounts);
  const errors = await db
    .select({ message: googleAccounts.lastError, n: count() })
    .from(googleAccounts)
    .where(isNotNull(googleAccounts.lastError))
    .groupBy(googleAccounts.lastError)
    .orderBy(desc(count()));
  const [synced] = await db
    .select({ n: count(), lastUpdatedAt: max(events.updatedAt) })
    .from(events)
    .where(isNotNull(events.googleEventId));
  const [showing] = await db.select({ n: sql<number>`count(*) filter (where ${googleAccounts.showEvents})::int` }).from(googleAccounts);
  return {
    login: { linkedAccounts: logins?.n ?? 0, lastLoginAt: logins?.lastLoginAt ?? null, lastLinkedAt: logins?.lastLinkedAt ?? null },
    agenda: {
      connected: agenda?.n ?? 0,
      showingGoogleEvents: showing?.n ?? 0,
      lastConnectedAt: agenda?.lastConnectedAt ?? null,
      errors: errors.map((e) => ({ message: e.message, n: e.n })),
      syncedEvents: synced?.n ?? 0,
      lastSyncedEventUpdate: synced?.lastUpdatedAt ?? null,
    },
  };
}

/** Configuração pública (endereços de retorno) e estado das peças, sem o cliente nem o segredo. */
export async function googleSetup() {
  const cfg = googleConfig();
  return {
    configured: Boolean(cfg),
    clientIdFormatOk: cfg ? /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(cfg.clientId) : false,
    redirectUris: { login: googleLoginRedirectUri(), agenda: googleRedirectUri() },
    agendaFlagEnabled: await isEnabled("google_agenda"),
  };
}

/**
 * Verifica as conexões mais recentes com o Google Agenda (no máximo 3), só pelo resultado: o
 * acesso renovou? a agenda respondeu? Não devolve nem lê eventos, e-mails ou nomes.
 */
export async function verifyCalendarConnections(limit = 3) {
  const rows = await db.select({ userId: googleAccounts.userId }).from(googleAccounts).orderBy(desc(googleAccounts.connectedAt)).limit(limit);
  const results = [];
  for (const row of rows) results.push(await checkCalendarAccess(row.userId));
  return { checked: rows.length, results };
}
