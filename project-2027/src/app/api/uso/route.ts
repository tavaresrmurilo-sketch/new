import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { todayUsage, recordUsagePing } from "@/lib/family/service";
import { sameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";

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
