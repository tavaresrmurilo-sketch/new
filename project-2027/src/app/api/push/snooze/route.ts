import { count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { oneAtATime } from "@/lib/auth/rate-limit";
import { getSession } from "@/lib/auth/session";
import { sameOrigin } from "@/lib/same-origin";
import { snoozedReminders } from "@/lib/db/schema";
import { internalPath } from "@/lib/internal-path";
import { resolveSnoozedUrl } from "@/lib/notifications";
import { readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Quanto adiar: o agendador roda a cada 15 min, então chega entre 30 e 45 min depois. */
const SNOOZE_MINUTES = 30;
const MAX_PENDING = 10;

const snoozeSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().max(300),
  // Só caminhos do próprio app (nada de links externos em notificações).
  url: z.string().max(200).refine((url) => internalPath(url) !== null),
  tag: z.string().max(80).optional().nullable(),
});

/**
 * "Adiar 30 min" na notificação: o service worker reenvia o lembrete para cá e o agendador
 * entrega de novo. Exige a sessão (cookie SameSite=Lax) e aceita só chamadas do próprio site.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const parsed = snoozeSchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Lembrete inválido." }, { status: 400 });
  const userId = session.user.id;
  // O aviso chega com o link da central ("/notificacoes/abrir/<id>"): guarda a tela de destino.
  const url = await resolveSnoozedUrl(userId, parsed.data.url);
  // Contagem e gravação sob a mesma trava: uma rajada de pedidos não passa do limite.
  const saved = await oneAtATime([`adiar:${userId}`], async (tx) => {
    const [row] = await tx.select({ n: count() }).from(snoozedReminders).where(eq(snoozedReminders.userId, userId));
    if ((row?.n ?? 0) >= MAX_PENDING) return false;
    await tx.insert(snoozedReminders).values({
      userId,
      title: parsed.data.title,
      body: parsed.data.body,
      url,
      tag: parsed.data.tag ?? null,
      sendAt: new Date(Date.now() + SNOOZE_MINUTES * 60_000),
    });
    return true;
  });
  if (!saved) return NextResponse.json({ error: "Muitos lembretes adiados." }, { status: 429 });
  return NextResponse.json({ ok: true, minutes: SNOOZE_MINUTES });
}
