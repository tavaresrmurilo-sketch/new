import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { openNotification } from "@/lib/notifications";
import { isUuid } from "@/lib/validation";

/**
 * Toque num aviso (no celular ou na central): marca como lido e abre a tela dele. Só funciona
 * para avisos da própria conta; sem sessão, passa pelo login e volta para cá.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) {
    const login = new URL("/entrar", request.url);
    login.searchParams.set("next", `/notificacoes/abrir/${id}`);
    return NextResponse.redirect(login, 303);
  }
  const target = isUuid(id) ? await openNotification(session.user.id, id) : null;
  return NextResponse.redirect(new URL(target ?? "/notificacoes", request.url), 303);
}
