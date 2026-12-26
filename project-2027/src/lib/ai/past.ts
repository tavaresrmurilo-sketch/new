import "server-only";
import { and, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { openRow, openRows } from "@/lib/data-crypto";
import { zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { aiConversations, aiMessages, aiPendingActions } from "@/lib/db/schema";
import { matchBySubject } from "./memory-match";
import { RECALL_ACTION_TYPES } from "./recall";

/** Quantas mensagens da própria pessoa a busca relê (as mais recentes). */
const SEARCHED_MESSAGES = 400;

export type PastConversation = { id: string; title: string; date: string; excerpt: string };

/**
 * Conversas antigas sobre um assunto ou de um dia. A busca roda aqui no app, só nas mensagens que
 * a própria conta escreveu, e só quando a pessoa pergunta: nada disso vai para o provedor de IA.
 */
export async function findPastConversations(userId: string, wanted: { query: string; date: string | null }, tz: string, currentId: string, limit = 3): Promise<PastConversation[]> {
  const stored = await db
    .select({ conversationId: aiMessages.conversationId, content: aiMessages.content, createdAt: aiMessages.createdAt })
    .from(aiMessages)
    .where(and(eq(aiMessages.userId, userId), eq(aiMessages.role, "user"), ne(aiMessages.conversationId, currentId)))
    .orderBy(desc(aiMessages.createdAt))
    .limit(SEARCHED_MESSAGES);
  const said = openRows(userId, stored)
    .map((m) => ({ ...m, date: zonedNow(tz, m.createdAt).date }))
    .filter((m) => !wanted.date || m.date === wanted.date);
  const matches = wanted.query ? matchBySubject(said, (m) => m.content, wanted.query) : wanted.date ? [...said].reverse() : said;
  const found: PastConversation[] = [];
  for (const m of matches) {
    if (found.length === limit) break;
    if (found.some((f) => f.id === m.conversationId)) continue;
    const [row] = await db
      .select({ title: aiConversations.title })
      .from(aiConversations)
      .where(and(eq(aiConversations.id, m.conversationId), eq(aiConversations.userId, userId)))
      .limit(1);
    if (row) found.push({ id: m.conversationId, title: openRow(userId, row).title, date: m.date, excerpt: m.content });
  }
  return found;
}

/** As últimas propostas feitas nas conversas (confirmadas ou não), só para consulta. */
export async function findPastActions(userId: string) {
  const rows = await db
    .select({ type: aiPendingActions.type, summary: aiPendingActions.summary, status: aiPendingActions.status, createdAt: aiPendingActions.createdAt })
    .from(aiPendingActions)
    .where(and(eq(aiPendingActions.userId, userId), isNotNull(aiPendingActions.conversationId), inArray(aiPendingActions.type, [...RECALL_ACTION_TYPES])))
    .orderBy(desc(aiPendingActions.createdAt))
    .limit(50);
  return openRows(userId, rows);
}
