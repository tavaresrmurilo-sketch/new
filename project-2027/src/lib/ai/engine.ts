import "server-only";
import { recordApiUsage } from "@/lib/usage";
import { and, asc, count, desc, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiConversations, aiMessages, type AssistantActionView, type Profile } from "@/lib/db/schema";
import { aiConfig } from "@/lib/env";
import { ADULT_AGE } from "@/lib/profile-options";
import { AiTurnError, runAnthropicTurn } from "./anthropic";
import { runLocalTurn } from "./local";
import { runOpenAiTurn } from "./openai";
import { getActionStatuses } from "./pending";
import type { ChatTurn, StreamCallbacks, ToolContext, TurnResult } from "./types";

export const MESSAGES_PER_HOUR = 60;

export type AssistantMode =
  | { mode: "ia"; provider: "anthropic" | "openai"; model: string }
  | { mode: "basico"; reason: "sem_chave" | "desativado" | "idade" | "sem_consentimento" };

/**
 * Como o assistente vai responder para esta pessoa (sem expor a chave). A IA externa só é usada
 * por maiores de 18 anos que consentiram com o envio dos dados (regras do provedor e LGPD);
 * nos demais casos, o modo básico responde dentro do app, sem enviar nada para fora.
 */
export function assistantMode(profile: Pick<Profile, "aiEnabled" | "aiConsentAt">, age: number | null): AssistantMode {
  const config = aiConfig();
  if (!config) return { mode: "basico", reason: "sem_chave" };
  if (age === null || age < ADULT_AGE) return { mode: "basico", reason: "idade" };
  if (!profile.aiEnabled) return { mode: "basico", reason: "desativado" };
  if (!profile.aiConsentAt) return { mode: "basico", reason: "sem_consentimento" };
  return { mode: "ia", provider: config.provider, model: config.model };
}

const STATUS_NOTE: Record<AssistantActionView["status"], string> = {
  pendente: "aguardando confirmação",
  confirmada: "confirmada pela pessoa",
  cancelada: "cancelada pela pessoa",
  expirada: "expirou sem confirmação",
  falhou: "falhou",
};

/** Últimas mensagens da conversa no formato da API (alternando papéis, começando pela pessoa). */
export async function loadHistory(userId: string, conversationId: string, limit = 20): Promise<ChatTurn[]> {
  const rows = await db
    .select({ role: aiMessages.role, content: aiMessages.content, actions: aiMessages.actions })
    .from(aiMessages)
    .where(and(eq(aiMessages.conversationId, conversationId), eq(aiMessages.userId, userId)))
    .orderBy(desc(aiMessages.createdAt))
    .limit(limit);
  rows.reverse();
  const ids = rows.flatMap((r) => (r.actions ?? []).map((a) => a.id));
  const statuses = await getActionStatuses(userId, ids);
  const turns: ChatTurn[] = [];
  for (const r of rows) {
    const role = r.role === "assistant" ? "assistant" : "user";
    let content = r.content.slice(0, 6000);
    const actions = r.actions ?? [];
    if (role === "assistant" && actions.length > 0) {
      const notes = actions.map((a) => `${a.summary} (${STATUS_NOTE[statuses.get(a.id)?.status ?? a.status]})`).join("; ");
      content = `${content}\n\n[Propostas feitas: ${notes}]`.trim();
    }
    if (!content.trim()) continue;
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content = `${last.content}\n\n${content}`;
    else turns.push({ role, content });
  }
  while (turns.length > 0 && turns[0].role !== "user") turns.shift();
  // A nova mensagem da pessoa entra depois: o histórico precisa terminar com o assistente.
  while (turns.length > 0 && turns[turns.length - 1].role === "user") turns.pop();
  return turns;
}

export async function isAssistantRateLimited(userId: string): Promise<boolean> {
  const since = new Date(Date.now() - 3_600_000);
  const [row] = await db
    .select({ total: count() })
    .from(aiMessages)
    .where(and(eq(aiMessages.userId, userId), eq(aiMessages.role, "user"), gte(aiMessages.createdAt, since)));
  return (row?.total ?? 0) >= MESSAGES_PER_HOUR;
}

export async function getConversationMessages(userId: string, conversationId: string) {
  const rows = await db
    .select()
    .from(aiMessages)
    .where(and(eq(aiMessages.conversationId, conversationId), eq(aiMessages.userId, userId)))
    .orderBy(asc(aiMessages.createdAt));
  const ids = rows.flatMap((r) => (r.actions ?? []).map((a) => a.id));
  const statuses = await getActionStatuses(userId, ids);
  return rows.map((r) => ({
    id: r.id,
    role: r.role as "user" | "assistant",
    content: r.content,
    engine: r.engine,
    createdAt: r.createdAt.toISOString(),
    actions: (r.actions ?? []).map((a) => {
      const s = statuses.get(a.id);
      return s ? { ...a, status: s.status, result: s.result ?? a.result } : a;
    }),
  }));
}

const FAILURE_REASON: Record<AiTurnError["kind"], string> = {
  auth: "A chave da IA foi recusada (confira AI_API_KEY nas variáveis de ambiente).",
  rate_limit: "O limite de uso da IA foi atingido.",
  bad_request: "A IA recusou a requisição (confira AI_MODEL nas variáveis de ambiente).",
  unavailable: "A IA está indisponível no momento.",
};

/**
 * Responde a uma mensagem: com IA quando configurada e ativada; senão (ou se a IA falhar antes
 * de responder), no modo básico, que usa as mesmas ferramentas com regras fixas.
 */
export async function runAssistantTurn(ctx: ToolContext, history: ChatTurn[], message: string, cb: StreamCallbacks): Promise<TurnResult> {
  let streamed = "";
  const streamedActions: AssistantActionView[] = [];
  const out: StreamCallbacks = {
    onText: (d) => {
      streamed += d;
      cb.onText(d);
    },
    onTool: cb.onTool,
    onAction: (a) => {
      streamedActions.push(a);
      cb.onAction?.(a);
    },
  };

  const local = async (notice?: string): Promise<TurnResult> => {
    const result = await runLocalTurn(ctx, message);
    out.onText(result.text);
    for (const a of result.actions) out.onAction?.(a);
    if (notice) out.onText(`\n\n_${notice}_`);
    return { text: streamed, actions: streamedActions, engine: "local", notice };
  };

  const mode = assistantMode(ctx.profile, ctx.age);
  const config = aiConfig();
  if (mode.mode === "basico" || !config) return local();

  try {
    const run = config.provider === "openai" ? runOpenAiTurn : runAnthropicTurn;
    await recordApiUsage("ia", "requisicoes");
    const result = await run(config, ctx, history, message, out);
    if (!result.text.trim() && result.actions.length === 0) out.onText("Não consegui montar uma resposta agora. Pode reformular a pergunta?");
    if (result.notice) out.onText(`\n\n_${result.notice}_`);
    return { text: streamed, actions: streamedActions, engine: config.provider, notice: result.notice };
  } catch (err) {
    const e = err instanceof AiTurnError ? err : new AiTurnError("unavailable", err instanceof Error ? err.message : String(err), streamed.length > 0);
    console.error(`[assistente] falha na IA (${e.kind}):`, e.message);
    const reason = FAILURE_REASON[e.kind];
    if (streamed.trim()) {
      out.onText(`\n\n_${reason} A resposta foi interrompida._`);
      return { text: streamed, actions: streamedActions, engine: config.provider, notice: reason };
    }
    return local(`${reason} Respondi no modo básico, com os dados do app.`);
  }
}

export async function listConversations(userId: string, limit = 40) {
  return db
    .select({ id: aiConversations.id, title: aiConversations.title, updatedAt: aiConversations.updatedAt })
    .from(aiConversations)
    .where(eq(aiConversations.userId, userId))
    .orderBy(desc(aiConversations.updatedAt))
    .limit(limit);
}
