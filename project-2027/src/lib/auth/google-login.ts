import "server-only";
import { createHash } from "node:crypto";
import { decrypt, encrypt, randomToken } from "@/lib/crypto";
import { appUrl, googleConfig } from "@/lib/env";

/**
 * Login com Google (OpenID Connect, fluxo de código com PKCE). Usa o mesmo cliente OAuth do
 * Google Agenda (GOOGLE_CLIENT_ID/SECRET), com outro endereço de retorno. O id_token chega
 * direto do endpoint de token do Google por TLS, então basta conferir emissor, público,
 * validade e e-mail verificado (OpenID Connect Core, seção 3.1.3.7).
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

export const GOOGLE_LOGIN_COOKIE = "p27_google_login";
export const GOOGLE_SIGNUP_COOKIE = "p27_google_signup";
const SIGNUP_TTL_MS = 30 * 60_000;

/** Volta para o mesmo endereço em que a pessoa estava (`base`): é lá que está o cookie que confere a resposta. */
export function googleLoginRedirectUri(base = appUrl()): string | null {
  return base ? `${base}/api/auth/google/callback` : null;
}

export function googleLoginAvailable(): boolean {
  return Boolean(googleConfig() && googleLoginRedirectUri());
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomToken(48);
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function buildGoogleLoginUrl(state: string, challenge: string, base?: string): string | null {
  const cfg = googleConfig();
  const redirectUri = googleLoginRedirectUri(base);
  if (!cfg || !redirectUri) return null;
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    access_type: "online",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `${AUTH_URL}?${params.toString()}`;
}

export type GoogleIdentity = { sub: string; email: string; name: string | null };

type IdTokenClaims = {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
};

/** Confere as afirmações do id_token. Devolve null se algo não bater. */
export function parseIdToken(idToken: string, clientId: string, now = Date.now()): GoogleIdentity | null {
  let claims: IdTokenClaims;
  try {
    claims = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as IdTokenClaims;
  } catch {
    return null;
  }
  const audOk = Array.isArray(claims.aud) ? claims.aud.includes(clientId) : claims.aud === clientId;
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (!claims.iss || !ISSUERS.has(claims.iss) || !audOk) return null;
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= now) return null;
  if (typeof claims.sub !== "string" || !claims.sub || typeof claims.email !== "string" || !verified) return null;
  return { sub: claims.sub, email: claims.email.trim().toLowerCase(), name: claims.name?.trim().slice(0, 60) || null };
}

export async function exchangeGoogleLoginCode(code: string, verifier: string, base?: string): Promise<GoogleIdentity> {
  const cfg = googleConfig();
  const redirectUri = googleLoginRedirectUri(base);
  if (!cfg || !redirectUri) throw new Error("google_not_configured");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !json.id_token) throw new Error(json.error ?? `google_token_${res.status}`);
  const identity = parseIdToken(json.id_token, cfg.clientId);
  if (!identity) throw new Error("google_invalid_id_token");
  return identity;
}

/** Cadastro pelo Google ainda sem data de nascimento e aceites: guardado cifrado em cookie. */
export function sealPendingSignup(identity: GoogleIdentity, now = Date.now()): string {
  return encrypt(JSON.stringify({ ...identity, exp: now + SIGNUP_TTL_MS }));
}

export function openPendingSignup(value: string | undefined, now = Date.now()): GoogleIdentity | null {
  if (!value || value.length > 2000) return null;
  try {
    const data = JSON.parse(decrypt(value)) as GoogleIdentity & { exp: number };
    if (typeof data.exp !== "number" || data.exp < now || !data.sub || !data.email) return null;
    return { sub: data.sub, email: data.email, name: data.name ?? null };
  } catch {
    return null;
  }
}
