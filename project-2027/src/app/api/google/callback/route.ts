import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { requestAppUrl } from "@/lib/env";
import { familyGate } from "@/lib/family/service";
import { connectGoogleAccount } from "@/lib/google";
import { safeErrorMessage } from "@/lib/safe-log";

export const dynamic = "force-dynamic";

const STATE_COOKIE = "p27_google_state";

function sameValue(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Retorno do Google após a autorização: confere o "state" e guarda os tokens cifrados. */
export async function GET(request: NextRequest) {
  const back = (status: string) => {
    const response = NextResponse.redirect(new URL(`/ajustes?google=${status}#integracoes`, request.url));
    response.cookies.set(STATE_COOKIE, "", { path: "/api/google", maxAge: 0 });
    return response;
  };
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/entrar?next=/ajustes", request.url));

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return back("cancelado");
  const code = params.get("code");
  const state = params.get("state");
  const cookie = request.cookies.get(STATE_COOKIE)?.value ?? "";
  if (!code || !state || !cookie || !sameValue(cookie, `${state}.${session.user.id}`)) return back("erro");
  // Menores: a permissão do responsável é conferida de novo (pode ter sido desligada no meio do caminho).
  if (!(await familyGate(session.user.id, "google_agenda")).ok) return back("responsavel");

  try {
    await connectGoogleAccount(session.user.id, code, requestAppUrl(request.headers.get("host")));
    return back("conectado");
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    console.error("[google] falha ao conectar", safeErrorMessage(error));
    if (reason === "google_scope_missing") return back("sem_agenda");
    if (reason === "google_no_refresh_token") return back("sem_permissao");
    if (reason === "invalid_client" || reason === "unauthorized_client") return back("configuracao");
    return back("erro");
  }
}
