import { and, desc, eq, gte } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { emailLog } from "@/lib/db/schema";
import { isTestRecipient } from "@/lib/email/send";
import { e2eOutboxSecret } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Caixa de saída de testes: devolve os últimos e-mails "enviados" para um endereço de domínio
 * reservado a testes (example.com, .test), que nunca saem de verdade. Só funciona com o segredo
 * E2E_OUTBOX_SECRET; sem ele configurado, a rota nem existe (404).
 */
export async function GET(request: NextRequest) {
  const secret = e2eOutboxSecret();
  if (!secret) return new NextResponse(null, { status: 404 });
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || !safeEqual(given, secret)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const to = (request.nextUrl.searchParams.get("to") ?? "").trim().toLowerCase();
  if (!to || !isTestRecipient(to)) return NextResponse.json({ error: "Só endereços de teste." }, { status: 400 });
  const rows = await db
    .select({ kind: emailLog.kind, body: emailLog.testBody, createdAt: emailLog.createdAt })
    .from(emailLog)
    .where(and(eq(emailLog.testTo, to), gte(emailLog.createdAt, new Date(Date.now() - 30 * 60_000))))
    .orderBy(desc(emailLog.createdAt))
    .limit(10);
  return NextResponse.json({
    emails: rows.map((r) => ({ kind: r.kind, at: r.createdAt.toISOString(), ...(JSON.parse(r.body ?? "{}") as { subject?: string; text?: string }) })),
  });
}
