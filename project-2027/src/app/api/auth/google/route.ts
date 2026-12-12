import { NextResponse, type NextRequest } from "next/server";
import { buildGoogleLoginUrl, GOOGLE_LOGIN_COOKIE, googleLoginAvailable, pkcePair } from "@/lib/auth/google-login";
import { randomToken } from "@/lib/crypto";

export const dynamic = "force-dynamic";

function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/hoje";
  return next.slice(0, 300);
}

/** Inicia o login com Google (OpenID Connect com PKCE). */
export async function GET(request: NextRequest) {
  if (!googleLoginAvailable()) return NextResponse.redirect(new URL("/entrar?google=indisponivel", request.url));
  const state = randomToken(24);
  const { verifier, challenge } = pkcePair();
  const url = buildGoogleLoginUrl(state, challenge);
  if (!url) return NextResponse.redirect(new URL("/entrar?google=indisponivel", request.url));
  const response = NextResponse.redirect(url);
  const next = encodeURIComponent(safeNext(request.nextUrl.searchParams.get("next")));
  response.cookies.set(GOOGLE_LOGIN_COOKIE, `${state}.${verifier}.${next}`, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:" || process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 600,
  });
  return response;
}
