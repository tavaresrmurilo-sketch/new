import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { wakeScreens } from "@/lib/warm-up";

export const dynamic = "force-dynamic";

/**
 * Visita leve, opcional: chamada a cada 5 minutos por um agendador externo, mantém acordado o servidor das telas
 * entre as visitas de lembretes. Não consulta nem acorda o banco de dados (ver README, "Servidor sempre acordado").
 */
export async function GET(request: Request) {
  const auth = cronAuthorized(request);
  if (auth === "missing_secret") return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  if (auth === "denied") return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  return NextResponse.json({ ok: true, telas: await wakeScreens("leve") });
}
