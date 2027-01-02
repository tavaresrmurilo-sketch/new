import "server-only";
import type { AssistantActionView } from "@/lib/db/schema";
import type { AiConfig } from "@/lib/env";
import { safeErrorMessage } from "@/lib/safe-log";
import { AiTurnError } from "./errors";
import { AiMessageError } from "./errors";
import { buildContextBlock, SYSTEM_PROMPT } from "./prompt";
import { addToolCallDelta, finishedToolCalls, isRetryableStatus, sseData, trimHistory, type ToolCallDelta, type ToolCallSlot } from "./openai-stream";
import { Redactor, REDACTION_NOTE } from "./privacy";
import { AiQuotaError, UsageMeter, type AiFeature, type UsageNumbers } from "./quota";
import { datesNote } from "./said-day";
import { MORE_TOOLS, moreTools, openTools, requestedTopics, topicsOf, topicsWith } from "./tool-choice";
import { ASSISTANT_TOOLS, runTool, toolJsonSchema } from "./tools";
import type { ChatTurn, StreamCallbacks, ToolContext, ToolOutcome } from "./types";

/**
 * Adaptador para provedores com API compatível com o formato "chat/completions": OpenAI e afins
 * (AI_PROVIDER=openai) e a Cloudflare Workers AI. Implementado com fetch + SSE, sem dependências.
 *
 * Na Cloudflare, cada pedido passa pelo medidor da cota diária (reserva antes, consumo real
 * depois), o raciocínio interno do modelo fica desligado (gasta cota sem melhorar respostas
 * curtas), o histórico enviado é menor e contatos e documentos viram marcadores (privacy.ts).
 */

/** Na Cloudflare: histórico enviado, saída máxima por resposta e rodadas de ferramentas. */
export const CLOUDFLARE_LIMITS = { history: 12, maxTokens: 1200, toolRounds: 4 } as const;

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

/** Corpo final do pedido. Na Cloudflare, o raciocínio interno do modelo fica desligado. */
export function chatBody(config: AiConfig, model: string, body: Record<string, unknown>): Record<string, unknown> {
  if (config.provider === "cloudflare") return { model, chat_template_kwargs: { enable_thinking: false }, ...body };
  return { model, ...body, ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}) };
}

function postChat(config: AiConfig, model: string, body: Record<string, unknown>, timeoutMs: number): Promise<Response> {
  return fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(chatBody(config, model, body)),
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
  opts: { allowSwitch: boolean; timeoutMs: number; meter?: UsageMeter },
): Promise<Response> {
  // Na Cloudflare todo pedido é medido: sem medidor, nada é enviado (a cota gratuita é o limite).
  const meter = config.provider === "cloudflare" ? opts.meter : undefined;
  if (config.provider === "cloudflare" && !meter) throw new Error("Pedido à Cloudflare sem medidor de cota.");
  if (meter) await meter.reserve(chatBody(config, state.model, body));
  try {
    const first = await postChat(config, state.model, body, opts.timeoutMs);
    if (first.ok || !isRetryableStatus(first.status)) {
      if (!first.ok) await meter?.release();
      return first;
    }
    await first.body?.cancel().catch(() => undefined);
    if (opts.allowSwitch && config.fallbackModel && config.fallbackModel !== state.model) {
      state.model = config.fallbackModel;
    } else {
      await sleep(1500);
    }
    const second = await postChat(config, state.model, body, opts.timeoutMs);
    if (!second.ok) await meter?.release();
    return second;
  } catch (err) {
    await meter?.release();
    throw err;
  }
}

export type TurnOptions = {
  /** Quem executa as ferramentas (padrão: as do app). O diagnóstico usa uma versão com dados fictícios. */
  runTool?: (ctx: ToolContext, name: string, input: unknown) => Promise<ToolOutcome>;
  /** Medidor da cota (padrão na Cloudflare: o da pessoa da conversa). */
  meter?: UsageMeter;
  /** Recebe o número de dados trocados por marcadores (para o diagnóstico). */
  onRedacted?: (count: number) => void;
};

export async function runOpenAiTurn(
  config: AiConfig,
  ctx: ToolContext,
  history: ChatTurn[],
  message: string,
  cb: StreamCallbacks,
  opts: TurnOptions = {},
): Promise<{ text: string; actions: AssistantActionView[]; notice?: string }> {
  const cloudflare = config.provider === "cloudflare";
  const redactor = cloudflare ? new Redactor() : null;
  const hide = (value: string) => (redactor ? redactor.redact(value) : value);
  const meter = opts.meter ?? (cloudflare ? new UsageMeter(ctx.userId, "assistente", config.model) : undefined);
  const execute = opts.runTool ?? runTool;
  const definition = (t: { name: string; description: string; parameters: Record<string, unknown> }) => ({ type: "function" as const, function: t });
  const all = ASSISTANT_TOOLS.map((t) => definition({ name: t.name, description: t.description, parameters: toolJsonSchema(t) }));
  // Na Cloudflare, só as ferramentas dos assuntos da conversa: as descrições eram a maior parte do gasto.
  const topics = cloudflare ? topicsOf(message, history) : null;
  const tools = () => {
    if (!topics) return all;
    const open = openTools(topics);
    const more = moreTools(topics);
    return [...all.filter((t) => open.has(t.function.name)), ...(more ? [definition(more)] : [])];
  };
  const recent = cloudflare ? trimHistory(history, CLOUDFLARE_LIMITS.history) : history;
  const contextBlock = hide(buildContextBlock(ctx));
  const turns = recent.map((h) => ({ role: h.role, content: hide(h.content) }) as OpenAiMessage);
  const userMessage = hide(message) + datesNote(ctx.saidDay ?? message, ctx.today);
  const note = redactor && redactor.count > 0 ? `\n${REDACTION_NOTE}` : "";
  const messages: OpenAiMessage[] = [{ role: "system", content: `${SYSTEM_PROMPT}\n\n${contextBlock}${note}` }, ...turns, { role: "user", content: userMessage }];
  const actions: AssistantActionView[] = [];
  let maxRounds: number = cloudflare ? CLOUDFLARE_LIMITS.toolRounds : MAX_TOOL_ROUNDS;
  const restorer = redactor?.streamRestorer();
  let text = "";
  let pendingBreak = false;
  let notice: string | undefined;

  const emitRaw = (delta: string) => {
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
  // Marcadores voltam a ser os dados reais só aqui no app (nunca no que vai para o provedor).
  const emit = (delta: string) => emitRaw(restorer ? restorer.push(delta) : delta);
  const flushRestorer = () => {
    if (restorer) emitRaw(restorer.flush());
  };

  const state = { model: config.model };
  const body = (extra: Record<string, unknown>) =>
    cloudflare
      ? { stream: true, messages, tools: tools(), max_tokens: CLOUDFLARE_LIMITS.maxTokens, temperature: 0.4, stream_options: { include_usage: true }, ...extra }
      : { stream: true, messages, tools: tools(), max_tokens: 8000, ...extra };
  for (let round = 0; round <= maxRounds; round++) {
    let res: Response;
    try {
      res = await requestChat(config, state, body({}), { allowSwitch: round === 0, timeoutMs: 90_000, meter });
    } catch (err) {
      if (err instanceof AiQuotaError) throw err;
      throw new AiTurnError("unavailable", err instanceof Error ? err.message : String(err), text.length > 0);
    }
    if (!res.ok || !res.body) throw errorFor(res.status, await res.text().catch(() => ""), text.length > 0);

    const calls: ToolCallSlot[] = [];
    let roundText = "";
    let finish: string | null = null;
    let usage: UsageNumbers = null;
    try {
      for await (const data of sseData(res.body)) {
        if (data === "[DONE]") break;
        let chunk: { choices?: Array<{ delta?: { content?: string | null; tool_calls?: ToolCallDelta[] }; finish_reason?: string | null }>; usage?: UsageNumbers };
        try {
          chunk = JSON.parse(data);
        } catch {
          continue;
        }
        if (chunk.usage) usage = chunk.usage;
        const choice = chunk.choices?.[0];
        if (!choice) continue;
        if (choice.delta?.content) {
          roundText += choice.delta.content;
          emit(choice.delta.content);
        }
        for (const tc of choice.delta?.tool_calls ?? []) addToolCallDelta(calls, tc);
        if (choice.finish_reason) finish = choice.finish_reason;
      }
    } finally {
      // Sem o consumo informado (conexão caiu), a reserva fica como consumo: nunca mede a menos.
      await meter?.settle(usage);
    }
    flushRestorer();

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
    if (round === maxRounds) {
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
    // Abrir ferramentas é um passo a mais, só do app: não conta no limite de consultas.
    if (validCalls.every((c) => c.name === MORE_TOOLS) && maxRounds === CLOUDFLARE_LIMITS.toolRounds) maxRounds++;
    for (const c of validCalls) {
      if (c.name !== MORE_TOOLS) cb.onTool?.(c.name);
      let input: unknown;
      let content: string;
      try {
        input = JSON.parse(c.args || "{}");
      } catch {
        input = undefined;
      }
      if (topics && c.name === MORE_TOOLS) {
        const opened = requestedTopics(input);
        for (const topic of opened) topics.add(topic);
        content = `Abertas: ${[...openTools(new Set(opened))].join(", ")}. Use a que precisar.`;
      } else if (input === undefined) {
        content = JSON.stringify({ INVALID_JSON: "Os argumentos da ferramenta não são um JSON válido. Envie novamente." });
      } else {
        // Chamou uma que conhece pelas instruções e não estava aberta: roda do mesmo jeito e fica aberta.
        const closed = topics && !openTools(topics).has(c.name) ? topicsWith(c.name)[0] : undefined;
        if (closed) topics!.add(closed);
        const outcome = await execute(ctx, c.name, redactor ? redactor.restoreDeep(input) : input);
        content = hide(outcome.content);
        if (outcome.action) {
          actions.push(outcome.action);
          cb.onAction?.(outcome.action);
        }
      }
      messages.push({ role: "tool", tool_call_id: c.id, content });
    }
    pendingBreak = true;
  }

  flushRestorer();
  opts.onRedacted?.(redactor?.count ?? 0);
  return { text, actions, notice };
}

export async function pingOpenAi(config: AiConfig, userId: string | null = null): Promise<{ ok: true } | { ok: false; error: string }> {
  const meter = config.provider === "cloudflare" ? new UsageMeter(userId, "diagnostico", config.model) : undefined;
  try {
    const res = await requestChat(
      config,
      { model: config.model },
      { max_tokens: 64, messages: [{ role: "user", content: "Responda apenas: ok" }] },
      { allowSwitch: true, timeoutMs: 30_000, meter },
    );
    if (res.ok) {
      const body = (await res.json().catch(() => null)) as { usage?: UsageNumbers } | null;
      await meter?.settle(body?.usage);
      return { ok: true };
    }
    const e = errorFor(res.status, await res.text().catch(() => ""), false);
    return { ok: false, error: e.kind === "auth" ? "Chave recusada pela API." : e.message };
  } catch (err) {
    return { ok: false, error: safeErrorMessage(err) };
  }
}

/**
 * Pedido sem streaming que devolve JSON (receitas, foto, ficha). Tenta a saída estruturada
 * (json_schema) e, se o provedor recusar (400), o modo JSON simples. Na Cloudflare, mede a cota
 * da pessoa e do app; sem cota, lança AiQuotaError (com a mensagem para a pessoa).
 */
export async function requestJson(
  config: AiConfig,
  o: {
    userId: string | null;
    feature: AiFeature;
    maxTokens: number;
    timeoutMs: number;
    messages: unknown[];
    schemaName: string;
    schema: Record<string, unknown>;
    /** false: JSON pedido só pelas instruções (sem saída estruturada), quando o esquema faz o modelo se repetir. */
    structured?: boolean;
  },
): Promise<unknown> {
  const meter = config.provider === "cloudflare" ? new UsageMeter(o.userId, o.feature, config.model) : undefined;
  // Extração em JSON: temperatura baixa na Cloudflare (o padrão do modelo é 1, que favorece
  // respostas longas e repetitivas que estouram o limite e chegam cortadas).
  const base = { max_tokens: o.maxTokens, messages: o.messages, ...(config.provider === "cloudflare" ? { temperature: 0.2 } : {}) };
  const state = { model: config.model };
  let res = await requestChat(
    config,
    state,
    o.structured === false ? base : { ...base, response_format: { type: "json_schema", json_schema: { name: o.schemaName, strict: true, schema: o.schema } } },
    { allowSwitch: true, timeoutMs: o.timeoutMs, meter },
  );
  if (res.status === 400 && o.structured !== false) {
    await res.body?.cancel().catch(() => undefined);
    res = await requestChat(config, state, { ...base, response_format: { type: "json_object" } }, { allowSwitch: false, timeoutMs: o.timeoutMs, meter });
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    if (res.status === 401 || res.status === 403) throw new AiMessageError("A chave da API foi recusada.");
    if (res.status === 429) throw new AiMessageError("Limite de uso da IA atingido. Tente mais tarde.");
    throw new AiMessageError(`A IA respondeu com erro ${res.status}.`);
  }
  let body: { choices?: Array<{ message?: { content?: string | null }; finish_reason?: string | null }>; usage?: UsageNumbers };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    // Sem o consumo informado, a reserva fica como consumo (nunca mede a menos).
    await meter?.settle(undefined);
    throw new AiMessageError("A IA não devolveu o resultado no formato esperado.");
  }
  await meter?.settle(body.usage);
  const text = body.choices?.[0]?.message?.content ?? "";
  if (body.choices?.[0]?.finish_reason === "length") throw new AiMessageError("A resposta da IA passou do limite de tamanho e veio cortada.");
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    throw new AiMessageError("A IA não devolveu o resultado no formato esperado.");
  }
}
