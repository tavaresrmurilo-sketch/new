import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { takeAction, textWeight } from "@/lib/action-quota";
import { getProfile, getSession } from "@/lib/auth/session";
import { trackFeature } from "@/lib/activity";
import { isEnabled } from "@/lib/flags";
import { loadHistory, runAssistantTurn, suggestionsAfter, takeMessage, unansweredMessage } from "@/lib/ai/engine";
import { TOOL_LABEL } from "@/lib/ai/labels";
import { getMemories } from "@/lib/ai/memory";
import { zonedNow } from "@/lib/dates";
import { ageOn } from "@/lib/profile-options";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { aiConversations, aiMessages } from "@/lib/db/schema";
import { safeErrorMessage } from "@/lib/safe-log";
import { sameOrigin } from "@/lib/same-origin";
import { readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1, { error: "Escreva uma mensagem." }).max(2000, { error: "Mensagem longa demais (máx. 2000 caracteres)." }),
  /** Reenvio depois de uma falha: a pergunta que já ficou guardada sem resposta não se repete. */
  retry: z.boolean().optional(),
});

function titleFrom(message: string): string {
  const clean = message.replace(/\s+/g, " ").trim();
  return clean.length > 60 ? `${clean.slice(0, 57).trimEnd()}…` : clean;
}

/**
 * Conversa com o assistente via Server-Sent Events:
 * conversation → (text | tool | action | action_status)* → done (com sugestões de próximos passos) | error.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const profile = await getProfile(session.user.id);
  if (!profile) return NextResponse.json({ error: "Conclua a configuração inicial." }, { status: 409 });

  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Requisição inválida." }, { status: 400 });
  const { message } = parsed.data;
  const userId = session.user.id;

  if (!(await isEnabled("assistente"))) return NextResponse.json({ error: "O assistente está temporariamente desativado." }, { status: 503 });
  if (!(await takeMessage(userId))) {
    return NextResponse.json({ error: "Muitas mensagens em pouco tempo. Aguarde alguns minutos." }, { status: 429 });
  }
  if (!(await takeAction(userId, 1 + textWeight(message)))) {
    return NextResponse.json({ error: "Você chegou ao limite diário de alterações. Tente de novo amanhã." }, { status: 429 });
  }
  await trackFeature(userId, "assistente");

  const seal = sealFor(userId);
  let conversationId = parsed.data.conversationId;
  let title: string;
  if (conversationId) {
    const [conv] = await db
      .select({ id: aiConversations.id, title: aiConversations.title })
      .from(aiConversations)
      .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, userId)))
      .limit(1);
    if (!conv) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
    title = conv.title.open(userId);
  } else {
    title = titleFrom(message);
    const [conv] = await db.insert(aiConversations).values({ userId, title: seal(title) }).returning({ id: aiConversations.id });
    conversationId = conv.id;
  }

  const history = await loadHistory(userId, conversationId);
  if (!parsed.data.retry || (await unansweredMessage(userId, conversationId)) !== message) {
    await db.insert(aiMessages).values({ conversationId, userId, role: "user", content: seal(message) });
  }

  const now = zonedNow(profile.timezone);
  const memories = (await getMemories(userId)).map((m) => m.content);
  const ctx = { userId, userName: session.user.name, profile, age: ageOn(session.user.birthDate, now.date), now, today: now.date, conversationId, memories };
  const encoder = new TextEncoder();
  const convId = conversationId;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: string, data: unknown) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // O navegador fechou a conexão; a resposta continua sendo gerada e salva.
          open = false;
        }
      };
      send("conversation", { id: convId, title });
      try {
        const result = await runAssistantTurn(ctx, history, message, {
          onText: (delta) => send("text", { delta }),
          onTool: (name) => send("tool", { name, label: TOOL_LABEL[name] ?? "Consultando seus dados" }),
          onAction: (action) => send("action", action),
          onActionStatus: (id, status) => send("action_status", { id, status }),
        });
        const [saved] = await db
          .insert(aiMessages)
          .values({ conversationId: convId, userId, role: "assistant", content: seal(result.text), actions: seal(result.actions), engine: result.engine, usedGoogle: Boolean(result.usedGoogle) })
          .returning({ id: aiMessages.id });
        await db.update(aiConversations).set({ updatedAt: new Date() }).where(and(eq(aiConversations.id, convId), eq(aiConversations.userId, userId)));
        const turns = [...history, { role: "user" as const, content: message }, { role: "assistant" as const, content: result.text, proposals: result.actions }];
        send("done", { messageId: saved.id, engine: result.engine, suggestions: result.guarded ? [] : suggestionsAfter(turns, ctx) });
      } catch (err) {
        console.error("[assistente] erro ao responder", safeErrorMessage(err));
        send("error", { message: "Não foi possível responder agora. Tente novamente em instantes." });
      } finally {
        if (open) {
          try {
            controller.close();
          } catch {
            // já fechado
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
