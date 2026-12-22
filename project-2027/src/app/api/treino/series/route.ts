import { NextResponse } from "next/server";
import { z } from "zod";
import { takeAction } from "@/lib/action-quota";
import { getSession } from "@/lib/auth/session";
import { sameOrigin } from "@/lib/same-origin";
import { setWriteSchema, writeSessionSets } from "@/lib/training/session-writes";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  sessionId: z.string().refine(isUuid),
  sets: z.array(setWriteSchema).max(200),
});

/**
 * Salvamento ao fechar o app ou trocar de aba: a tela do treino manda aqui (com keepalive, que o
 * navegador conclui mesmo depois de a página sumir) as séries ainda não confirmadas pelo servidor.
 * As mesmas regras do salvamento automático: só o dono, só em treino em andamento.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const text = await request.text().catch(() => "");
  if (text.length > 100_000) return NextResponse.json({ error: "Envio grande demais." }, { status: 413 });
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  if (!(await takeAction(session.user.id))) return NextResponse.json({ error: "Limite diário de alterações atingido." }, { status: 429 });
  const result = await writeSessionSets(session.user.id, parsed.data.sessionId, parsed.data.sets);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 409 });
  return NextResponse.json({ ok: true, saved: result.data.saved });
}
