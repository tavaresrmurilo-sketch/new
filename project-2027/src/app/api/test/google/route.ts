import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { e2eOutboxSecret } from "@/lib/env";
import { checkGoogleCredentials, googleSetup, googleUsage, verifyCalendarConnections } from "@/lib/google-status";

export const dynamic = "force-dynamic";

/**
 * Diagnóstico do Google (login e Agenda) para os testes do app publicado: configuração, endereços
 * de retorno, conferência do cliente e do segredo (sem login), uso em números e, com
 * ?verificar=agenda, se as conexões renovam o acesso e a agenda responde. Nunca devolve o
 * cliente, o segredo, tokens, e-mails ou nomes. Só com o segredo E2E_OUTBOX_SECRET; sem ele, 404.
 */
export async function GET(request: NextRequest) {
  const secret = e2eOutboxSecret();
  if (!secret) return new NextResponse(null, { status: 404 });
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || !safeEqual(given, secret)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const [setup, credentials] = await Promise.all([googleSetup(), checkGoogleCredentials()]);
  // Opcional: confere as conexões com a agenda (renovação do acesso e resposta da agenda, sem ler eventos).
  const verification = request.nextUrl.searchParams.get("verificar") === "agenda" ? await verifyCalendarConnections() : undefined;
  const usage = await googleUsage();
  return NextResponse.json({ ...setup, credentials, ...usage, ...(verification ? { verification } : {}), at: new Date().toISOString() });
}
