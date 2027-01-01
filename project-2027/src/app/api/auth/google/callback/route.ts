import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { afterResponse } from "@/lib/after-response";
import { requestDevice, sendGoogleLinkedNotice } from "@/lib/auth/account-email";
import { proveEmail } from "@/lib/auth/email-proof";
import { exchangeGoogleLoginCode, GOOGLE_LOGIN_COOKIE, GOOGLE_SIGNUP_COOKIE, sealPendingSignup } from "@/lib/auth/google-login";
import { signedInRecently } from "@/lib/auth/identity";
import { createSession, getProfile, getSession } from "@/lib/auth/session";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { oauthAccounts, users } from "@/lib/db/schema";
import { emailAvailable } from "@/lib/email/send";
import { requestAppUrl } from "@/lib/env";
import { internalPath } from "@/lib/internal-path";
import { safeErrorMessage } from "@/lib/safe-log";

export const dynamic = "force-dynamic";

/**
 * Retorno do Google: confere o "state", troca o código (com PKCE) e entra na conta ligada ao
 * Google, numa conta existente com o mesmo e-mail (verificado pelo Google) ou leva ao cadastro.
 */
export async function GET(request: NextRequest) {
  const cookie = request.cookies.get(GOOGLE_LOGIN_COOKIE)?.value ?? "";
  const go = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    response.cookies.set(GOOGLE_LOGIN_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return response;
  };
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return go("/entrar?google=cancelado");
  const [state = "", verifier = "", next = ""] = cookie.split(".");
  const code = params.get("code");
  const returned = params.get("state") ?? "";
  if (!code || !state || !verifier || !returned || !safeEqual(state, returned)) return go("/entrar?google=erro");

  let identity;
  try {
    identity = await exchangeGoogleLoginCode(code, verifier, requestAppUrl(request.headers.get("host")));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error("[google-login] falha", safeErrorMessage(error));
    return go(reason === "invalid_client" || reason === "unauthorized_client" ? "/entrar?google=configuracao" : "/entrar?google=erro");
  }

  // Pessoa já logada (Ajustes › Segurança): vincula o Google à conta atual.
  const session = await getSession();
  if (session) {
    const [other] = await db
      .select({ userId: oauthAccounts.userId })
      .from(oauthAccounts)
      .where(and(eq(oauthAccounts.provider, "google"), eq(oauthAccounts.subject, identity.sub)))
      .limit(1);
    if (other && other.userId !== session.user.id) return go("/ajustes?google_login=em_uso#seguranca");
    if (!other) {
      // Um Google de outro endereço passa a abrir esta conta: só logo depois de entrar, e com aviso.
      const foreign = identity.email !== session.user.email;
      if (foreign && !signedInRecently(session)) return go("/ajustes?google_login=confirmar#seguranca");
      await db.insert(oauthAccounts).values({ userId: session.user.id, provider: "google", subject: identity.sub, email: identity.email }).onConflictDoNothing();
      if (foreign && emailAvailable()) {
        const device = await requestDevice();
        afterResponse("google-vinculado", () => sendGoogleLinkedNotice(session.user, identity.email, device));
      }
    }
    return go("/ajustes?google_login=vinculado#seguranca");
  }

  const [linked] = await db.select({ userId: oauthAccounts.userId }).from(oauthAccounts).where(and(eq(oauthAccounts.provider, "google"), eq(oauthAccounts.subject, identity.sub))).limit(1);
  let userId = linked?.userId ?? null;
  let renewed = false;
  if (!userId) {
    const [existing] = await db
      .select({ id: users.id, email: users.email, emailVerifiedAt: users.emailVerifiedAt, suspendedAt: users.suspendedAt })
      .from(users)
      .where(eq(users.email, identity.email))
      .limit(1);
    if (existing?.suspendedAt) return go("/entrar?google=suspensa");
    // O Google confirmou que a pessoa controla este e-mail: vincula à conta existente (ver email-proof.ts).
    const proof = existing ? await proveEmail(existing) : "recomecar";
    if (existing && proof !== "recomecar") {
      await db.insert(oauthAccounts).values({ userId: existing.id, provider: "google", subject: identity.sub, email: identity.email }).onConflictDoNothing();
      userId = existing.id;
      renewed = proof === "acesso_renovado";
    }
  }

  if (!userId) {
    const response = go("/cadastro/google");
    response.cookies.set(GOOGLE_SIGNUP_COOKIE, sealPendingSignup(identity), {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:" || process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 1800,
    });
    return response;
  }

  const [account] = await db.select({ suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (account?.suspendedAt) return go("/entrar?google=suspensa");
  await db.update(oauthAccounts).set({ lastLoginAt: new Date() }).where(and(eq(oauthAccounts.provider, "google"), eq(oauthAccounts.subject, identity.sub)));
  await createSession(userId, "google");
  const profile = await getProfile(userId);
  let target = "/hoje";
  try {
    target = internalPath(decodeURIComponent(next)) ?? target;
  } catch {
    // "next" inválido: segue para o painel.
  }
  return go(!profile?.onboardedAt ? "/onboarding" : renewed ? "/hoje?acesso=renovado" : target);
}
