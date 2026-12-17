import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { exchangeGoogleLoginCode, GOOGLE_LOGIN_COOKIE, GOOGLE_SIGNUP_COOKIE, sealPendingSignup } from "@/lib/auth/google-login";
import { createSession, getProfile, getSession } from "@/lib/auth/session";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { oauthAccounts, users } from "@/lib/db/schema";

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
    identity = await exchangeGoogleLoginCode(code, verifier);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error("[google-login] falha", reason);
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
      await db.insert(oauthAccounts).values({ userId: session.user.id, provider: "google", subject: identity.sub, email: identity.email }).onConflictDoNothing();
    }
    return go("/ajustes?google_login=vinculado#seguranca");
  }

  const [linked] = await db.select({ userId: oauthAccounts.userId }).from(oauthAccounts).where(and(eq(oauthAccounts.provider, "google"), eq(oauthAccounts.subject, identity.sub))).limit(1);
  let userId = linked?.userId ?? null;
  if (!userId) {
    const [existing] = await db.select({ id: users.id, emailVerifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.email, identity.email)).limit(1);
    if (existing) {
      // O Google confirmou que a pessoa controla este e-mail: vincula à conta existente.
      await db.insert(oauthAccounts).values({ userId: existing.id, provider: "google", subject: identity.sub, email: identity.email }).onConflictDoNothing();
      if (!existing.emailVerifiedAt) await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, existing.id));
      userId = existing.id;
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
    const decoded = decodeURIComponent(next);
    if (decoded.startsWith("/") && !decoded.startsWith("//") && !decoded.startsWith("/\\")) target = decoded;
  } catch {
    // "next" inválido: segue para o painel.
  }
  return go(profile?.onboardedAt ? target : "/onboarding");
}
