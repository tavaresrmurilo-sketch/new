import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { APP_NAME } from "@/lib/brand";
import { decrypt, encrypt } from "@/lib/crypto";
import { addDays, minutesToTime, timeToMinutes, zonedNow, zonedToUtc } from "@/lib/dates";
import { db } from "@/lib/db";
import { googleAccounts, type CalendarEvent } from "@/lib/db/schema";
import { appUrl, googleConfig } from "@/lib/env";
import { CALENDAR_SCOPE, classifyCalendarError, missingCalendarScope, OWN_CALENDAR_SCOPE, tokenErrorMessage, type CalendarFailure } from "@/lib/google-errors";
import { toRRule } from "@/lib/recurrence";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Integração opcional com o Google Agenda (OAuth 2.0, escopo calendar.events.owned: só as agendas da própria pessoa).
 * Os tokens ficam cifrados no banco (AES-256-GCM com APP_SECRET).
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";
const scopes = () => ["openid", "email", process.env.GOOGLE_CALENDAR_SCOPE === "todas" ? CALENDAR_SCOPE : OWN_CALENDAR_SCOPE];

/** Volta para o mesmo endereço em que a pessoa estava (`base`): é lá que estão a sessão e o cookie que confere a resposta. */
export function googleRedirectUri(base = appUrl()): string | null {
  return base ? `${base}/api/google/callback` : null;
}

export function googleAvailable(): boolean {
  return Boolean(googleConfig() && googleRedirectUri());
}

export function buildGoogleAuthUrl(state: string, base?: string): string | null {
  const cfg = googleConfig();
  const redirectUri = googleRedirectUri(base);
  if (!cfg || !redirectUri) return null;
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes().join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  /** Escopos realmente concedidos (o consentimento do Google permite desmarcar a agenda). */
  scope?: string;
  error?: string;
};

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json()) as TokenResponse & { error_description?: string };
  if (!res.ok) throw new Error(json.error ?? `google_token_${res.status}`);
  return json;
}

function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string };
    return payload.email ?? null;
  } catch {
    return null;
  }
}

export async function connectGoogleAccount(userId: string, code: string, base?: string): Promise<void> {
  const cfg = googleConfig();
  const redirectUri = googleRedirectUri(base);
  if (!cfg || !redirectUri) throw new Error("google_not_configured");
  const token = await tokenRequest({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  if (missingCalendarScope(token.scope)) throw new Error("google_scope_missing");
  if (!token.refresh_token) throw new Error("google_no_refresh_token");
  const email = emailFromIdToken(token.id_token);
  const before = await getGoogleAccount(userId);
  const values = {
    email,
    refreshTokenEnc: encrypt(token.refresh_token),
    accessTokenEnc: encrypt(token.access_token),
    accessTokenExpiresAt: new Date(Date.now() + (token.expires_in - 60) * 1000),
    connectedAt: new Date(),
    lastError: null,
    // Outra conta Google é outra agenda: a autorização para a IA usar os eventos precisa ser dada de novo.
    ...(before && before.email !== email ? { aiAllowedAt: null, aiAllowedProvider: null } : {}),
  };
  await db
    .insert(googleAccounts)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: googleAccounts.userId, set: values });
}

export async function getGoogleAccount(userId: string) {
  const [row] = await db.select().from(googleAccounts).where(eq(googleAccounts.userId, userId)).limit(1);
  return row ?? null;
}

async function accessToken(userId: string): Promise<string | null> {
  const cfg = googleConfig();
  const account = await getGoogleAccount(userId);
  if (!cfg || !account) return null;
  if (account.accessTokenEnc && account.accessTokenExpiresAt && account.accessTokenExpiresAt.getTime() > Date.now()) {
    try {
      return decrypt(account.accessTokenEnc);
    } catch {
      // cai para a renovação
    }
  }
  try {
    const token = await tokenRequest({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: decrypt(account.refreshTokenEnc),
      grant_type: "refresh_token",
    });
    await db
      .update(googleAccounts)
      .set({
        accessTokenEnc: encrypt(token.access_token),
        accessTokenExpiresAt: new Date(Date.now() + (token.expires_in - 60) * 1000),
        lastError: null,
      })
      .where(eq(googleAccounts.userId, userId));
    return token.access_token;
  } catch (error) {
    const reason = safeErrorMessage(error);
    console.error("[google] falha ao renovar o acesso", reason);
    await db.update(googleAccounts).set({ lastError: tokenErrorMessage(reason) }).where(eq(googleAccounts.userId, userId));
    return null;
  }
}

/** Guarda o motivo da última falha com o Google (aparece em Ajustes) ou limpa depois de um sucesso. */
async function recordCalendarResult(userId: string, failure: CalendarFailure | null): Promise<void> {
  if (failure) {
    console.error("[google] falha na API do Google Agenda", failure.code);
    await db.update(googleAccounts).set({ lastError: failure.message }).where(eq(googleAccounts.userId, userId));
    return;
  }
  await db
    .update(googleAccounts)
    .set({ lastError: null })
    .where(and(eq(googleAccounts.userId, userId), isNotNull(googleAccounts.lastError)));
}

async function failureFrom(res: Response): Promise<CalendarFailure> {
  const body = await res.json().catch(() => null);
  return classifyCalendarError(res.status, body);
}

export type CalendarAccessCheck = { refresh: "ok" | string; read: "ok" | string };

/**
 * Verificação da conexão sem ler nem criar eventos: renova o acesso com o token de renovação
 * guardado e consulta a agenda pedindo só o tipo da resposta (fields=kind). Confirma o token, a
 * API do Google Agenda ativa no projeto e a permissão da agenda. Atualiza o aviso em Ajustes.
 */
export async function checkCalendarAccess(userId: string): Promise<CalendarAccessCheck> {
  const cfg = googleConfig();
  const account = await getGoogleAccount(userId);
  if (!cfg || !account) return { refresh: "nao_conectado", read: "nao_conectado" };
  let token: string;
  try {
    const renewed = await tokenRequest({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: decrypt(account.refreshTokenEnc),
      grant_type: "refresh_token",
    });
    token = renewed.access_token;
    await db
      .update(googleAccounts)
      .set({ accessTokenEnc: encrypt(renewed.access_token), accessTokenExpiresAt: new Date(Date.now() + (renewed.expires_in - 60) * 1000) })
      .where(eq(googleAccounts.userId, userId));
  } catch (error) {
    const reason = safeErrorMessage(error);
    await db.update(googleAccounts).set({ lastError: tokenErrorMessage(reason) }).where(eq(googleAccounts.userId, userId));
    return { refresh: reason, read: "nao_testado" };
  }
  try {
    const params = new URLSearchParams({ maxResults: "1", timeMin: new Date().toISOString(), fields: "kind" });
    const res = await fetch(`${API}/calendars/${encodeURIComponent(account.calendarId)}/events?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) {
      const failed = await failureFrom(res);
      await recordCalendarResult(userId, failed);
      return { refresh: "ok", read: failed.code };
    }
    await recordCalendarResult(userId, null);
    return { refresh: "ok", read: "ok" };
  } catch {
    return { refresh: "ok", read: "rede" };
  }
}

export async function disconnectGoogle(userId: string): Promise<void> {
  const account = await getGoogleAccount(userId);
  if (account) {
    try {
      await fetch(`${REVOKE_URL}?token=${encodeURIComponent(decrypt(account.refreshTokenEnc))}`, {
        method: "POST",
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // mesmo sem revogar remotamente, os tokens são apagados daqui
    }
  }
  await db.delete(googleAccounts).where(eq(googleAccounts.userId, userId));
}

export type GoogleAgendaEvent = {
  id: string;
  title: string;
  date: string;
  start: string | null;
  end: string | null;
  allDay: boolean;
  location: string | null;
  htmlLink: string | null;
};

type GoogleApiEvent = {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
};

/** Eventos do Google Agenda no período (somente leitura no app). Falhas não quebram a tela. */
export async function listGoogleEvents(userId: string, start: string, end: string, tz: string): Promise<GoogleAgendaEvent[]> {
  const account = await getGoogleAccount(userId);
  if (!account || !account.showEvents) return [];
  const token = await accessToken(userId);
  if (!token) return [];
  const params = new URLSearchParams({
    timeMin: zonedToUtc(start, "00:00", tz).toISOString(),
    timeMax: zonedToUtc(addDays(end, 1), "00:00", tz).toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
    // Só o que o app mostra: convidados, descrição e anexos nem chegam a sair do Google.
    fields: "items(id,status,summary,location,htmlLink,start,end,extendedProperties/private)",
  });
  try {
    const res = await fetch(`${API}/calendars/${encodeURIComponent(account.calendarId)}/events?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok) {
      const failed = await failureFrom(res);
      if (!failed.transient) await recordCalendarResult(userId, failed);
      return [];
    }
    if (account.lastError) await recordCalendarResult(userId, null);
    const json = (await res.json()) as { items?: GoogleApiEvent[] };
    const out: GoogleAgendaEvent[] = [];
    for (const item of json.items ?? []) {
      if (item.status === "cancelled") continue;
      if (item.extendedProperties?.private?.p27 === "1") continue; // criado pelo próprio app
      if (item.start?.date) {
        // Evento de dia inteiro: end.date é exclusivo.
        const last = item.end?.date ? addDays(item.end.date, -1) : item.start.date;
        for (let d = item.start.date; d <= last; d = addDays(d, 1)) {
          if (d < start || d > end) continue;
          out.push({ id: `${item.id}:${d}`, title: item.summary ?? "(sem título)", date: d, start: null, end: null, allDay: true, location: item.location ?? null, htmlLink: item.htmlLink ?? null });
        }
      } else if (item.start?.dateTime) {
        const s = zonedNow(tz, new Date(item.start.dateTime));
        const e = item.end?.dateTime ? zonedNow(tz, new Date(item.end.dateTime)) : null;
        out.push({
          id: item.id,
          title: item.summary ?? "(sem título)",
          date: s.date,
          start: s.time,
          end: e && e.date === s.date ? e.time : null,
          allDay: false,
          location: item.location ?? null,
          htmlLink: item.htmlLink ?? null,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

function googleBody(event: CalendarEvent, tz: string) {
  const base = {
    summary: event.title,
    description: [event.notes, `Criado pelo ${APP_NAME}`].filter(Boolean).join("\n\n"),
    location: event.location ?? undefined,
    recurrence: toRRule(event),
    reminders:
      event.reminderMinutes !== null && event.reminderMinutes !== undefined
        ? { useDefault: false, overrides: event.reminderMinutes < 0 ? [] : [{ method: "popup", minutes: event.reminderMinutes }] }
        : { useDefault: true },
    extendedProperties: { private: { p27: "1", p27EventId: event.id } },
  };
  if (event.allDay || !event.startTime) {
    return { ...base, start: { date: event.date }, end: { date: addDays(event.date, 1) } };
  }
  const endTime = event.endTime ?? minutesToTime(timeToMinutes(event.startTime) + 60);
  return {
    ...base,
    start: { dateTime: `${event.date}T${event.startTime}:00`, timeZone: tz },
    end: { dateTime: `${event.date}T${endTime}:00`, timeZone: tz },
  };
}

export type PushResult = { ok: true; id: string } | { ok: false; message: string };

/** Cria ou atualiza o evento no Google Agenda. Devolve o id do evento no Google ou o motivo da falha. */
export async function pushEventToGoogle(userId: string, event: CalendarEvent, tz: string): Promise<PushResult> {
  const account = await getGoogleAccount(userId);
  if (!account) return { ok: false, message: "Google Agenda não conectado." };
  const token = await accessToken(userId);
  if (!token) return { ok: false, message: (await getGoogleAccount(userId))?.lastError ?? tokenErrorMessage("") };
  const calendar = encodeURIComponent(account.calendarId);
  const url = event.googleEventId
    ? `${API}/calendars/${calendar}/events/${encodeURIComponent(event.googleEventId)}`
    : `${API}/calendars/${calendar}/events`;
  try {
    const res = await fetch(url, {
      method: event.googleEventId ? "PUT" : "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(googleBody(event, tz)),
      signal: AbortSignal.timeout(8000),
    });
    // Evento apagado direto no Google: cria de novo.
    if ((res.status === 404 || res.status === 410) && event.googleEventId) {
      return pushEventToGoogle(userId, { ...event, googleEventId: null }, tz);
    }
    if (!res.ok) {
      const failed = await failureFrom(res);
      await recordCalendarResult(userId, failed);
      return { ok: false, message: failed.message };
    }
    const json = (await res.json()) as { id?: string };
    if (!json.id) return { ok: false, message: CALENDAR_FAILURE_FALLBACK };
    if (account.lastError) await recordCalendarResult(userId, null);
    return { ok: true, id: json.id };
  } catch {
    return { ok: false, message: "Não foi possível falar com o Google agora." };
  }
}

const CALENDAR_FAILURE_FALLBACK = "O Google não confirmou o evento.";

export async function deleteGoogleEvent(userId: string, googleEventId: string): Promise<void> {
  const account = await getGoogleAccount(userId);
  if (!account) return;
  const token = await accessToken(userId);
  if (!token) return;
  try {
    const res = await fetch(`${API}/calendars/${encodeURIComponent(account.calendarId)}/events/${encodeURIComponent(googleEventId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    // 404/410: o evento já não existe no Google (apagado lá), o que é o resultado esperado.
    if (!res.ok && res.status !== 404 && res.status !== 410) await recordCalendarResult(userId, await failureFrom(res));
  } catch {
    // ignorado: o evento local já foi removido
  }
}
