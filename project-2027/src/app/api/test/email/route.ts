import { and, count, gte, ne } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { emailLog } from "@/lib/db/schema";
import { checkEmailProvider, providerCheckProblems } from "@/lib/email/provider-status";
import { e2eOutboxSecret } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Diagnóstico do envio de e-mails para os testes automáticos do app publicado: confere chave,
 * bloqueio de IP, plano e remetente na Brevo (sem enviar nada) e resume os envios das últimas
 * 24 h. Nunca devolve a chave, o remetente, endereços ou dados da conta da Brevo. Só com o
 * segredo E2E_OUTBOX_SECRET; sem ele configurado, a rota nem existe (404).
 */
export async function GET(request: NextRequest) {
  const secret = e2eOutboxSecret();
  if (!secret) return new NextResponse(null, { status: 404 });
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || !safeEqual(given, secret)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const check = await checkEmailProvider();
  const since = new Date(Date.now() - 86_400_000);
  const rows = await db
    .select({ kind: emailLog.kind, status: emailLog.status, delivery: emailLog.delivery, errorCode: emailLog.errorCode, n: count() })
    .from(emailLog)
    .where(and(gte(emailLog.createdAt, since), ne(emailLog.provider, "teste")))
    .groupBy(emailLog.kind, emailLog.status, emailLog.delivery, emailLog.errorCode);
  return NextResponse.json({
    configured: check.configured,
    provider: check.configured ? check.provider : null,
    fromVariable: check.fromVariable,
    keyKind: check.configured ? check.keyKind : null,
    senderFreeMailbox: check.configured ? check.senderFreeMailbox : null,
    connection: check.configured ? check.connection : null,
    sender: check.configured ? check.sender : null,
    problems: providerCheckProblems(check),
    last24h: rows,
    at: new Date().toISOString(),
  });
}
