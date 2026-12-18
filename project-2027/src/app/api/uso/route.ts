import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { todayUsage, recordUsagePing } from "@/lib/family/service";

export const dynamic = "force-dynamic";

/** Só aceita chamadas do próprio site (o cookie de sessão já é SameSite=Lax). */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host || new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/**
 * Tempo de uso (só contas de menores): a tela aberta avisa a cada minuto. Guarda apenas o total de
 * minutos por dia, sem registrar páginas, horários ou o que foi feito.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const counted = await recordUsagePing(session.user.id);
  const usage = counted ? await todayUsage(session.user.id) : null;
  return NextResponse.json({ ok: true, counted, minutes: usage?.minutes ?? null, limit: usage?.limit ?? null });
}
