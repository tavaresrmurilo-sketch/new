import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { AssistantActionView } from "@/lib/db/schema";
import type { AiConfig } from "@/lib/env";
import { buildContextBlock, SYSTEM_PROMPT } from "./prompt";
import { ASSISTANT_TOOLS, runTool, toolJsonSchema } from "./tools";
import type { ChatTurn, StreamCallbacks, ToolContext } from "./types";

const MAX_TOOL_ROUNDS = 6;
const MAX_TOKENS = 8000;

export class AiTurnError extends Error {
  constructor(
    readonly kind: "auth" | "rate_limit" | "bad_request" | "unavailable",
    message: string,
    readonly emittedText: boolean,
  ) {
    super(message);
  }
}

function client(config: AiConfig) {
  return new Anthropic({ apiKey: config.apiKey, baseURL: config.baseUrl, maxRetries: 2, timeout: 90_000 });
}

function anthropicTools(): Anthropic.Tool[] {
  return ASSISTANT_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: toolJsonSchema(t) as Anthropic.Tool.InputSchema,
    // Entradas chegam em streaming; cada uma é validada com Zod antes de executar (runTool).
    eager_input_streaming: true,
  }));
}

function classify(err: unknown, emittedText: boolean): AiTurnError {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiTurnError("auth", "A chave da API foi recusada.", emittedText);
  }
  if (err instanceof Anthropic.RateLimitError) return new AiTurnError("rate_limit", "Limite de uso da API atingido.", emittedText);
  if (err instanceof Anthropic.BadRequestError) return new AiTurnError("bad_request", err.message, emittedText);
  return new AiTurnError("unavailable", err instanceof Error ? err.message : String(err), emittedText);
}

/**
 * Uma volta da conversa com a API da Anthropic: streaming do texto, ferramentas executadas no
 * servidor (com validação) e propostas de ação devolvidas para confirmação.
 */
export async function runAnthropicTurn(
  config: AiConfig,
  ctx: ToolContext,
  history: ChatTurn[],
  message: string,
  cb: StreamCallbacks,
): Promise<{ text: string; actions: AssistantActionView[]; notice?: string }> {
  const api = client(config);
  const tools = anthropicTools();
  const system: Anthropic.TextBlockParam[] = [
    // Bloco estável (com as ferramentas, forma o prefixo em cache); o contexto do dia vem depois.
    { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
    { type: "text", text: buildContextBlock(ctx) },
  ];
  const messages: Anthropic.MessageParam[] = [
    ...history.map((h) => ({ role: h.role, content: h.content }) as Anthropic.MessageParam),
    { role: "user", content: message },
  ];

  const actions: AssistantActionView[] = [];
  let text = "";
  let pendingBreak = false;
  let useEffort = true;
  let notice: string | undefined;

  const emit = (delta: string) => {
    if (!delta) return;
    if (pendingBreak && text.length > 0) {
      const sep = text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
      text += sep;
      cb.onText(sep);
    }
    pendingBreak = false;
    text += delta;
    cb.onText(delta);
  };

  async function streamOnce(): Promise<Anthropic.Message> {
    let attempt = 0;
    for (;;) {
      const before = text.length;
      try {
        const stream = api.messages.stream({
          model: config.model,
          max_tokens: MAX_TOKENS,
          system,
          tools,
          messages,
          ...(useEffort ? { output_config: { effort: config.effort } } : {}),
        });
        stream.on("text", (delta) => emit(delta));
        return await stream.finalMessage();
      } catch (err) {
        // Modelos sem suporte a "effort": repete uma vez sem o parâmetro.
        if (useEffort && err instanceof Anthropic.BadRequestError && /effort|output_config/i.test(err.message) && text.length === before) {
          useEffort = false;
          continue;
        }
        // Erros da API (4xx/5xx) já passaram pelas novas tentativas do SDK.
        if (err instanceof Anthropic.APIError) throw classify(err, text.length > 0);
        // Falha de leitura do stream: repete só se nada foi exibido nesta tentativa.
        if (attempt < 2 && text.length === before) {
          attempt += 1;
          continue;
        }
        throw classify(err, text.length > 0);
      }
    }
  }

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const response = await streamOnce();
    // O conteúdo completo (inclusive blocos de raciocínio) volta para a conversa.
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "refusal") {
      if (!text.trim()) emit("Não posso ajudar com isso. Posso ajudar com alimentação, treinos, hábitos, sono e organização da rotina.");
      break;
    }
    if (response.stop_reason === "max_tokens" || response.stop_reason === "model_context_window_exceeded") {
      notice = "A resposta ficou longa demais e foi cortada. Tente uma pergunta mais específica.";
      break;
    }
    if (response.stop_reason !== "tool_use") break;

    if (round === MAX_TOOL_ROUNDS) {
      notice = "Foram necessárias muitas consultas para esta pergunta. Tente dividi-la em partes.";
      break;
    }

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      cb.onTool?.(block.name);
      const outcome = await runTool(ctx, block.name, block.input);
      if (outcome.action) {
        actions.push(outcome.action);
        cb.onAction?.(outcome.action);
      }
      toolResults.push({ type: "tool_result", tool_use_id: block.id, content: outcome.content, ...(outcome.isError ? { is_error: true } : {}) });
    }
    messages.push({ role: "user", content: toolResults });
    pendingBreak = true;
  }

  return { text, actions, notice };
}

/** Teste de conexão usado em Ajustes: uma chamada mínima. */
export async function pingAnthropic(config: AiConfig): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await client(config).messages.create({ model: config.model, max_tokens: 512, messages: [{ role: "user", content: "Responda apenas: ok" }] });
    return { ok: true };
  } catch (err) {
    const e = classify(err, false);
    return { ok: false, error: e.kind === "auth" ? "Chave recusada pela API." : e.kind === "rate_limit" ? "Limite de uso atingido." : e.message.slice(0, 200) };
  }
}
