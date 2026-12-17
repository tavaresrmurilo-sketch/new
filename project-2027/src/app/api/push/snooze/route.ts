import { count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { snoozedReminders } from "@/lib/db/schema";
import { resolveSnoozedUrl } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/** Quanto adiar: o agendador roda a cada 15 min, então chega entre 30 e 45 min depois. */
const SNOOZE_MINUTES = 30;
const MAX_PENDING = 10;

const snoozeSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().max(300),
  // Só caminhos do próprio app (nada de links externos em notificações).
  url: z.string().max(200).regex(/^\/(?!\/)[^\s]*$/),
  tag: z.string().max(80).optional().nullable(),
});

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
 * "Adiar 30 min" na notificação: o service worker reenvia o lembrete para cá e o agendador
 * entrega de novo. Exige a sessão (cookie SameSite=Lax) e aceita só chamadas do próprio site.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const parsed = snoozeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Lembrete inválido." }, { status: 400 });
  const [row] = await db.select({ n: count() }).from(snoozedReminders).where(eq(snoozedReminders.userId, session.user.id));
  if ((row?.n ?? 0) >= MAX_PENDING) return NextResponse.json({ error: "Muitos lembretes adiados." }, { status: 429 });
  // O aviso chega com o link da central ("/notificacoes/abrir/<id>"): guarda a tela de destino.
  const url = await resolveSnoozedUrl(session.user.id, parsed.data.url);
  await db.insert(snoozedReminders).values({
    userId: session.user.id,
    title: parsed.data.title,
    body: parsed.data.body,
    url,
    tag: parsed.data.tag ?? null,
    sendAt: new Date(Date.now() + SNOOZE_MINUTES * 60_000),
  });
  return NextResponse.json({ ok: true, minutes: SNOOZE_MINUTES });
}
