/**
 * Partes puras (testáveis) do adaptador "chat/completions": leitura do SSE e montagem das
 * chamadas de ferramenta que chegam em pedaços.
 */

export type ToolCallDelta = {
  index?: number;
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
  /** Gemini: assinatura do raciocínio ({ google: { thought_signature } }). */
  extra_content?: unknown;
};

export type ToolCallSlot = { id: string; name: string; args: string; extra?: unknown };

/**
 * Junta um pedaço de `tool_calls` às chamadas da rodada. No formato da OpenAI cada pedaço traz
 * `index`; o endpoint compatível do Gemini manda cada chamada inteira num pedaço só, sem
 * `index`, e com a assinatura do raciocínio em `extra_content`, que precisa voltar na rodada
 * seguinte (sem ela o Gemini 3 recusa o pedido).
 */
export function addToolCallDelta(calls: ToolCallSlot[], tc: ToolCallDelta): void {
  let slot: ToolCallSlot;
  if (typeof tc.index === "number" && tc.index >= 0) {
    slot = calls[tc.index] ??= { id: "", name: "", args: "" };
  } else {
    const last = calls.at(-1);
    if (last && (!tc.id || tc.id === last.id)) {
      slot = last;
    } else {
      slot = { id: "", name: "", args: "" };
      calls.push(slot);
    }
  }
  if (tc.id) slot.id = tc.id;
  if (tc.function?.name) slot.name += tc.function.name;
  if (tc.function?.arguments) slot.args += tc.function.arguments;
  if (tc.extra_content !== undefined && tc.extra_content !== null) slot.extra = tc.extra_content;
}

/** Chamadas completas (com nome), com ids estáveis para casar com as respostas das ferramentas. */
export function finishedToolCalls(calls: ToolCallSlot[], round: number): ToolCallSlot[] {
  return calls.filter((c): c is ToolCallSlot => Boolean(c?.name)).map((c, i) => ({ ...c, id: c.id || `call_${round}_${i}` }));
}

/** Linhas "data:" de um corpo SSE. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index: number;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
  const rest = buffer.trim();
  if (rest.startsWith("data:")) yield rest.slice(5).trim();
}

/** Sobrecarga ou limite temporário: vale tentar de novo (ou trocar para o modelo reserva). */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

/** Últimas `max` mensagens do histórico, começando por uma mensagem da pessoa (como as APIs exigem). */
export function trimHistory<T extends { role: "user" | "assistant" }>(history: T[], max: number): T[] {
  const recent = history.slice(-Math.max(0, max));
  while (recent.length > 0 && recent[0]!.role !== "user") recent.shift();
  return recent;
}
