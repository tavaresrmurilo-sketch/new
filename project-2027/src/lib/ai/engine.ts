import "server-only";
import { recordApiUsage } from "@/lib/usage";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { takeSlot } from "@/lib/auth/rate-limit";
import { openRows } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { aiConversations, aiMessages, aiPendingActions, type AssistantActionView, type Profile } from "@/lib/db/schema";
import { aiConfig, type AiProviderName } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { ADULT_AGE } from "@/lib/profile-options";
import { AiTurnError, runAnthropicTurn } from "./anthropic";
import { runLocalTurn } from "./local";
import { runOpenAiTurn } from "./openai";
import { ACTION_TTL_MS, getActionStatuses } from "./pending";
import { formatActionRecall, formatSavedMemories, isMemoryListQuestion, recallQuery, RECALL_ACTION_TYPES, resolveReadOnlyFollowup, resolveEventFollowup, routinePreferenceReply } from "./recall";
import { AiQuotaError, quotaMessage } from "./quota";
import { screenMessage } from "./safety";
import type { ChatTurn, StreamCallbacks, ToolContext, TurnResult } from "./types";
import { safeErrorMessage } from "@/lib/safe-log";

export const MESSAGES_PER_HOUR = 60;

export type AssistantMode =
  | { mode: "ia"; provider: AiProviderName; model: string }
  | { mode: "basico"; reason: "sem_chave" | "nao_liberada" | "desativado" | "idade" | "sem_consentimento" };

/** Nome do provedor para as telas e para o aviso de privacidade. */
export const PROVIDER_LABEL: Record<AiProviderName, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "compatível com OpenAI",
  cloudflare: "Cloudflare Workers AI",
};

/**
 * Como o assistente vai responder para esta pessoa (sem expor a chave). A IA externa só é usada
 * quando a administração a libera para o público (chave "ia_externa" do painel, desligada por
 * padrão), por maiores de 18 anos que consentiram com o envio dos dados para aquele provedor
 * (regras do provedor e LGPD). Nos demais casos, o modo básico responde dentro do app, sem
 * enviar nada para fora.
 */
export async function assistantMode(profile: Pick<Profile, "aiEnabled" | "aiConsentAt" | "aiConsentProvider">, age: number | null): Promise<AssistantMode> {
  const config = aiConfig();
  if (!config) return { mode: "basico", reason: "sem_chave" };
  if (age === null || age < ADULT_AGE) return { mode: "basico", reason: "idade" };
  if (!(await isEnabled("ia_externa"))) return { mode: "basico", reason: "nao_liberada" };
  if (!profile.aiEnabled) return { mode: "basico", reason: "desativado" };
  // O consentimento vale para o provedor informado na hora: trocar de provedor pede um novo.
  if (!profile.aiConsentAt || profile.aiConsentProvider !== config.provider) return { mode: "basico", reason: "sem_consentimento" };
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
  const stored = await db
    .select({ role: aiMessages.role, content: aiMessages.content, actions: aiMessages.actions })
    .from(aiMessages)
    .where(and(eq(aiMessages.conversationId, conversationId), eq(aiMessages.userId, userId)))
    .orderBy(desc(aiMessages.createdAt))
    .limit(limit);
  const rows = openRows(userId, stored).reverse();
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

/** Usa uma das mensagens da hora (apagar conversas não devolve). false = limite atingido. */
export function takeMessage(userId: string): Promise<boolean> {
  return takeSlot(`assistente:${userId}`, MESSAGES_PER_HOUR, 60);
}

export async function getConversationMessages(userId: string, conversationId: string) {
  const stored = await db
    .select()
    .from(aiMessages)
    .where(and(eq(aiMessages.conversationId, conversationId), eq(aiMessages.userId, userId)))
    .orderBy(asc(aiMessages.createdAt));
  const rows = openRows(userId, stored);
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

/** Na Cloudflare, os avisos às pessoas não citam variáveis (o diagnóstico fica no painel). */
const CLOUDFLARE_FAILURE: Record<AiTurnError["kind"], string> = {
  auth: "A IA está indisponível no momento.",
  rate_limit: "O limite de uso da IA foi atingido.",
  bad_request: "A IA não conseguiu processar este pedido.",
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
    const resolved = resolveEventFollowup(history, resolveReadOnlyFollowup(history, message));
    // A junção com uma mensagem antiga passa novamente pela triagem de segurança.
    const contextualRisk = screenMessage(resolved, ctx.age);
    if (contextualRisk) {
      out.onText(contextualRisk.text);
      return { text: streamed, actions: [], engine: "local" };
    }
    const result = await runLocalTurn(ctx, resolved);
    out.onText(result.text);
    for (const a of result.actions) out.onAction?.(a);
    if (notice) out.onText(`\n\n_${notice}_`);
    return { text: streamed, actions: streamedActions, engine: "local", notice };
  };

  // Pedidos de risco (crise, compensações, dietas extremas, substâncias; para menores, qualquer
  // meta de peso) têm resposta fixa e segura, em qualquer modo, sem enviar nada ao provedor.
  const risk = screenMessage(message, ctx.age);
  if (risk) {
    out.onText(risk.text);
    return { text: streamed, actions: [], engine: "local" };
  }

  // Consultas explícitas de memória são resolvidas localmente, inclusive com a cota esgotada.
  // Nunca recorremos a propostas de memória apagadas ou a ações de outra conta.
  if (isMemoryListQuestion(message)) {
    out.onText(formatSavedMemories(ctx.memories));
    return { text: streamed, actions: [], engine: "local" };
  }
  const preference = routinePreferenceReply(message, ctx.memories);
  if (preference) {
    out.onText(preference);
    return { text: streamed, actions: [], engine: "local" };
  }
  const recall = recallQuery(message);
  if (recall) {
    const actions = await db
      .select({ type: aiPendingActions.type, summary: aiPendingActions.summary, status: aiPendingActions.status, createdAt: aiPendingActions.createdAt })
      .from(aiPendingActions)
      .where(and(eq(aiPendingActions.userId, ctx.userId), isNotNull(aiPendingActions.conversationId), inArray(aiPendingActions.type, [...RECALL_ACTION_TYPES])))
      .orderBy(desc(aiPendingActions.createdAt))
      .limit(50);
    out.onText(formatActionRecall(recall, openRows(ctx.userId, actions), Date.now(), ACTION_TTL_MS));
    return { text: streamed, actions: [], engine: "local" };
  }

  const mode = await assistantMode(ctx.profile, ctx.age);
  const config = aiConfig();
  if (mode.mode === "basico" || !config) return local();

  try {
    await recordApiUsage("ia", "requisicoes");
    const result = config.provider === "anthropic" ? await runAnthropicTurn(config, ctx, history, message, out) : await runOpenAiTurn(config, ctx, history, message, out);
    if (!result.text.trim() && result.actions.length === 0) out.onText("Não consegui montar uma resposta agora. Pode reformular a pergunta?");
    if (result.notice) out.onText(`\n\n_${result.notice}_`);
    return { text: streamed, actions: streamedActions, engine: config.provider, notice: result.notice };
  } catch (err) {
    if (err instanceof AiQuotaError) {
      // Cota do dia acabou (da pessoa ou do app): o modo básico assume, com aviso.
      const notice = quotaMessage(err.scope, ctx.profile.timezone);
      if (streamed.trim()) {
        out.onText(`\n\n_${notice}_`);
        return { text: streamed, actions: streamedActions, engine: config.provider, notice };
      }
      return local(notice);
    }
    const e = err instanceof AiTurnError ? err : new AiTurnError("unavailable", err instanceof Error ? err.message : String(err), streamed.length > 0);
    console.error(`[assistente] falha na IA (${e.kind}):`, safeErrorMessage(e));
    const reason = (config.provider === "cloudflare" ? CLOUDFLARE_FAILURE : FAILURE_REASON)[e.kind];
    if (streamed.trim()) {
      out.onText(`\n\n_${reason} A resposta foi interrompida._`);
      return { text: streamed, actions: streamedActions, engine: config.provider, notice: reason };
    }
    return local(`${reason} Respondi no modo básico, com os dados do app.`);
  }
}

export async function listConversations(userId: string, limit = 40) {
  const rows = await db
    .select({ id: aiConversations.id, title: aiConversations.title, updatedAt: aiConversations.updatedAt })
    .from(aiConversations)
    .where(eq(aiConversations.userId, userId))
    .orderBy(desc(aiConversations.updatedAt))
    .limit(limit);
  return openRows(userId, rows);
}
