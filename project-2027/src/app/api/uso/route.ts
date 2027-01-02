import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { reportedMinutes } from "@/lib/family/rules";
import { recordUsage, todayUsage } from "@/lib/family/service";
import { sameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";

/**
 * Tempo de uso (só contas de menores): a tela junta os minutos e avisa a cada 5, ou quando some. Guarda apenas o total
 * de minutos por dia, sem registrar páginas, horários ou o que foi feito.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const minutes = reportedMinutes(await request.json().catch(() => null));
  const counted = await recordUsage(session.user.id, minutes);
  const usage = counted === null ? null : await todayUsage(session.user.id);
  return NextResponse.json({ ok: true, counted: counted === true, minutes: usage?.minutes ?? null, limit: usage?.limit ?? null });
}
