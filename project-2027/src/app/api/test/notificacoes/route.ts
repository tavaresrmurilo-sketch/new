import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { isTestRecipient } from "@/lib/email/send";
import { e2eOutboxSecret } from "@/lib/env";
import { notify } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * Avisos de exemplo para os testes ponta a ponta da central de notificações. Como a caixa de
 * saída de e-mails de teste: só com o segredo E2E_OUTBOX_SECRET (sem ele a rota nem existe) e só
 * para contas de teste (marcadas no banco e com e-mail de domínio reservado). Nada vai ao celular.
 */
export async function POST(request: NextRequest) {
  const secret = e2eOutboxSecret();
  if (!secret) return new NextResponse(null, { status: 404 });
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || !safeEqual(given, secret)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !isTestRecipient(email)) return NextResponse.json({ error: "Só contas de teste." }, { status: 400 });
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), eq(users.isTest, true)))
    .limit(1);
  if (!user) return NextResponse.json({ error: "Conta de teste não encontrada." }, { status: 404 });

  const run = Date.now().toString(36);
  const base = Date.now() - 60_000;
  const samples = [
    { title: "Hora de beber água", body: "Você registrou 0,5 de 2,5 L hoje. (teste automático)", url: "/nutricao/agua", tag: "agua" },
    { title: "Treino às 18:00", body: "Treino A. Coma algo leve antes e deixe a garrafa de água por perto. (teste automático)", url: "/treino", tag: "academia" },
    { title: "Hora de beber água", body: "Você registrou 1 de 2,5 L hoje. (teste automático)", url: "/nutricao/agua", tag: "agua" },
  ];
  const ids: string[] = [];
  for (const [i, s] of samples.entries()) {
    const result = await notify(user.id, { ...s, dedupeKey: `e2e:${run}:${i}` }, { push: false, now: new Date(base + i * 1000) });
    if (result.id) ids.push(result.id);
  }
  return NextResponse.json({ ok: true, ids });
}
