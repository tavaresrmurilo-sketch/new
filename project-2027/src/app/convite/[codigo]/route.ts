import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { SOURCE_COOKIE, SOURCE_COOKIE_MAX_AGE } from "@/lib/landing/source";
import { normalizeReferralCode } from "@/lib/referral-rules";
import { findReferrer, REFERRAL_COOKIE, REFERRAL_COOKIE_MAX_AGE } from "@/lib/referrals";

/**
 * Link de convite (/convite/CODIGO): guarda o código num cookie do próprio app (lido no cadastro) e
 * leva à página inicial com o aviso do convite. Quem já está logado vai direto para o app: abrir o
 * próprio link não pode transformar uma conta nova no mesmo aparelho em "indicação".
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ codigo: string }> }) {
  const url = request.nextUrl.clone();
  url.search = "";
  if (request.cookies.has(SESSION_COOKIE)) {
    url.pathname = "/hoje";
    return NextResponse.redirect(url);
  }
  url.pathname = "/";
  const code = normalizeReferralCode((await params).codigo);
  if (!code || !(await findReferrer(code))) return NextResponse.redirect(url);
  url.searchParams.set("ref", code);
  const response = NextResponse.redirect(url);
  const secure = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  response.cookies.set(REFERRAL_COOKIE, code, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: REFERRAL_COOKIE_MAX_AGE });
  response.cookies.set(SOURCE_COOKIE, "indicacao", { sameSite: "lax", secure, path: "/", maxAge: SOURCE_COOKIE_MAX_AGE });
  return response;
}
