import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { requestAppUrl } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { familyGate } from "@/lib/family/service";
import { buildGoogleAuthUrl, googleAvailable } from "@/lib/google";

export const dynamic = "force-dynamic";

const GOOGLE_STATE_COOKIE = "p27_google_state";

/** Inicia a conexão com o Google Agenda (OAuth 2.0). */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/entrar?next=/ajustes", request.url));
  if (!googleAvailable() || !(await isEnabled("google_agenda"))) return NextResponse.redirect(new URL("/ajustes?google=indisponivel#integracoes", request.url));
  // Menores: conectar o Google Agenda depende da permissão do responsável (painel da família).
  if (!(await familyGate(session.user.id, "google_agenda")).ok) return NextResponse.redirect(new URL("/ajustes?google=responsavel#integracoes", request.url));
  const state = randomBytes(24).toString("base64url");
  const url = buildGoogleAuthUrl(state, requestAppUrl(request.headers.get("host")));
  if (!url) return NextResponse.redirect(new URL("/ajustes?google=indisponivel#integracoes", request.url));
  const response = NextResponse.redirect(url);
  response.cookies.set(GOOGLE_STATE_COOKIE, `${state}.${session.user.id}`, {
    httpOnly: true,
    secure: new URL(request.url).protocol === "https:" || process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/google",
    maxAge: 600,
  });
  return response;
}
