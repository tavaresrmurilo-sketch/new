import "server-only";
import type { AssistantActionView } from "@/lib/db/schema";
import type { AiConfig } from "@/lib/env";
import { AiTurnError } from "./anthropic";
import { buildContextBlock, SYSTEM_PROMPT } from "./prompt";
import { addToolCallDelta, finishedToolCalls, isRetryableStatus, sseData, type ToolCallDelta, type ToolCallSlot } from "./openai-stream";
import { ASSISTANT_TOOLS, runTool, toolJsonSchema } from "./tools";
import type { ChatTurn, StreamCallbacks, ToolContext } from "./types";

/**
 * Adaptador para provedores com API compatível com o formato "chat/completions" (opcional,
 * via AI_PROVIDER=openai). Implementado com fetch + SSE, sem dependências extras.
 */

type OpenAiToolCall = { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown };
type OpenAiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: OpenAiToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

const MAX_TOOL_ROUNDS = 6;

function errorFor(status: number, body: string, emittedText: boolean): AiTurnError {
  if (status === 401 || status === 403) return new AiTurnError("auth", "A chave da API foi recusada.", emittedText);
  if (status === 429) return new AiTurnError("rate_limit", "Limite de uso da API atingido.", emittedText);
  if (status === 400) return new AiTurnError("bad_request", body.slice(0, 300), emittedText);
  return new AiTurnError("unavailable", `HTTP ${status}: ${body.slice(0, 200)}`, emittedText);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function postChat(config: AiConfig, model: string, body: Record<string, unknown>, timeoutMs: number): Promise<Response> {
  return fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({ model, ...body, ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/**
 * Pedido com uma nova tentativa em caso de sobrecarga ou limite (429/5xx). Enquanto nenhuma
 * ferramenta rodou, pode trocar para o modelo reserva (AI_FALLBACK_MODEL); depois disso repete
 * o mesmo modelo, porque as assinaturas de raciocínio pertencem ao modelo que as gerou.
 */
export async function requestChat(
  config: AiConfig,
  state: { model: string },
  body: Record<string, unknown>,
  opts: { allowSwitch: boolean; timeoutMs: number },
): Promise<Response> {
  const first = await postChat(config, state.model, body, opts.timeoutMs);
  if (first.ok || !isRetryableStatus(first.status)) return first;
  await first.body?.cancel().catch(() => undefined);
  if (opts.allowSwitch && config.fallbackModel && config.fallbackModel !== state.model) {
    state.model = config.fallbackModel;
  } else {
    await sleep(1500);
  }
  return postChat(config, state.model, body, opts.timeoutMs);
}

export async function runOpenAiTurn(
  config: AiConfig,
  ctx: ToolContext,
  history: ChatTurn[],
  message: string,
  cb: StreamCallbacks,
): Promise<{ text: string; actions: AssistantActionView[]; notice?: string }> {
  const tools = ASSISTANT_TOOLS.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: toolJsonSchema(t) } }));
  const messages: OpenAiMessage[] = [
    { role: "system", content: `${SYSTEM_PROMPT}\n\n${buildContextBlock(ctx)}` },
    ...history.map((h) => ({ role: h.role, content: h.content }) as OpenAiMessage),
    { role: "user", content: message },
  ];
  const actions: AssistantActionView[] = [];
  let text = "";
  let pendingBreak = false;
  let notice: string | undefined;

  const emit = (delta: string) => {
    if (!delta) return;
    if (pendingBreak && text.length > 0 && !text.endsWith("\n\n")) {
      const sep = text.endsWith("\n") ? "\n" : "\n\n";
      text += sep;
      cb.onText(sep);
    }
    pendingBreak = false;
    text += delta;
    cb.onText(delta);
  };

  const state = { model: config.model };
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    let res: Response;
    try {
      res = await requestChat(config, state, { stream: true, messages, tools, max_tokens: 8000 }, { allowSwitch: round === 0, timeoutMs: 90_000 });
    } catch (err) {
      throw new AiTurnError("unavailable", err instanceof Error ? err.message : String(err), text.length > 0);
    }
    if (!res.ok || !res.body) throw errorFor(res.status, await res.text().catch(() => ""), text.length > 0);

    const calls: ToolCallSlot[] = [];
    let roundText = "";
    let finish: string | null = null;
    for await (const data of sseData(res.body)) {
      if (data === "[DONE]") break;
      let chunk: { choices?: Array<{ delta?: { content?: string | null; tool_calls?: ToolCallDelta[] }; finish_reason?: string | null }> };
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.delta?.content) {
        roundText += choice.delta.content;
        emit(choice.delta.content);
      }
      for (const tc of choice.delta?.tool_calls ?? []) addToolCallDelta(calls, tc);
      if (choice.finish_reason) finish = choice.finish_reason;
    }

    const validCalls = finishedToolCalls(calls, round);
    if (finish === "content_filter") {
      if (!text.trim()) emit("Não posso ajudar com isso. Posso ajudar com alimentação, treinos, hábitos, sono e organização da rotina.");
      break;
    }
    if (finish === "length") {
      notice = "A resposta ficou longa demais e foi cortada. Tente uma pergunta mais específica.";
      break;
    }
    if (validCalls.length === 0) break;
    if (round === MAX_TOOL_ROUNDS) {
      notice = "Foram necessárias muitas consultas para esta pergunta. Tente dividi-la em partes.";
      break;
    }

    messages.push({
      role: "assistant",
      content: roundText || null,
      tool_calls: validCalls.map((c) => ({
        id: c.id,
        type: "function",
        function: { name: c.name, arguments: c.args || "{}" },
        ...(c.extra !== undefined ? { extra_content: c.extra } : {}),
      })),
    });
    for (const c of validCalls) {
      cb.onTool?.(c.name);
      let input: unknown;
      let content: string;
      try {
        input = JSON.parse(c.args || "{}");
      } catch {
        input = undefined;
      }
      if (input === undefined) {
        content = JSON.stringify({ INVALID_JSON: "Os argumentos da ferramenta não são um JSON válido. Envie novamente." });
      } else {
        const outcome = await runTool(ctx, c.name, input);
        content = outcome.content;
        if (outcome.action) {
          actions.push(outcome.action);
          cb.onAction?.(outcome.action);
        }
      }
      messages.push({ role: "tool", tool_call_id: c.id, content });
    }
    pendingBreak = true;
  }

  return { text, actions, notice };
}

export async function pingOpenAi(config: AiConfig): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await requestChat(
      config,
      { model: config.model },
      { max_tokens: 64, messages: [{ role: "user", content: "Responda apenas: ok" }] },
      { allowSwitch: true, timeoutMs: 30_000 },
    );
    if (res.ok) return { ok: true };
    const e = errorFor(res.status, await res.text().catch(() => ""), false);
    return { ok: false, error: e.kind === "auth" ? "Chave recusada pela API." : e.message };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
