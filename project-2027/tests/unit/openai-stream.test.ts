import { describe, expect, it } from "vitest";
import { addToolCallDelta, finishedToolCalls, isRetryableStatus, sseData, type ToolCallSlot } from "@/lib/ai/openai-stream";

describe("chamadas de ferramenta em streaming", () => {
  it("formato OpenAI: pedaços com index, argumentos em partes", () => {
    const calls: ToolCallSlot[] = [];
    addToolCallDelta(calls, { index: 0, id: "a", function: { name: "ver_agenda", arguments: '{"inicio":' } });
    addToolCallDelta(calls, { index: 1, id: "b", function: { name: "ver_tarefas", arguments: "{}" } });
    addToolCallDelta(calls, { index: 0, function: { arguments: '"2026-12-09"}' } });
    expect(finishedToolCalls(calls, 0)).toEqual([
      { id: "a", name: "ver_agenda", args: '{"inicio":"2026-12-09"}' },
      { id: "b", name: "ver_tarefas", args: "{}" },
    ]);
  });

  it("formato Gemini: cada chamada inteira sem index, com a assinatura do raciocínio", () => {
    const calls: ToolCallSlot[] = [];
    const sig = { google: { thought_signature: "EvUDCvID..." } };
    addToolCallDelta(calls, { id: "call_1", type: "function", function: { name: "propor_tarefa", arguments: '{"titulo":"x"}' }, extra_content: sig });
    addToolCallDelta(calls, { id: "call_2", type: "function", function: { name: "ver_agenda", arguments: "{}" } });
    const done = finishedToolCalls(calls, 0);
    expect(done).toHaveLength(2);
    expect(done[0]).toEqual({ id: "call_1", name: "propor_tarefa", args: '{"titulo":"x"}', extra: sig });
    expect(done[1].extra).toBeUndefined();
  });

  it("sem index e sem id: continua a última chamada; ids ausentes ganham um id estável", () => {
    const calls: ToolCallSlot[] = [];
    addToolCallDelta(calls, { function: { name: "ver_", arguments: "{" } });
    addToolCallDelta(calls, { function: { name: "agenda", arguments: "}" } });
    expect(finishedToolCalls(calls, 2)).toEqual([{ id: "call_2_0", name: "ver_agenda", args: "{}" }]);
  });

  it("ignora espaços vazios e chamadas sem nome", () => {
    const calls: ToolCallSlot[] = [];
    addToolCallDelta(calls, { index: 2, id: "c", function: { name: "ver_treino_do_dia", arguments: "{}" } });
    addToolCallDelta(calls, { index: 3, id: "d", function: { arguments: "{}" } });
    expect(finishedToolCalls(calls, 0).map((c) => c.name)).toEqual(["ver_treino_do_dia"]);
  });

  it("lê linhas data: do SSE, inclusive divididas entre pedaços", async () => {
    const enc = new TextEncoder();
    const parts = ['data: {"a":1}\n\nda', 'ta: {"b":2}\n', "data: [DONE]"];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const p of parts) controller.enqueue(enc.encode(p));
        controller.close();
      },
    });
    const out: string[] = [];
    for await (const d of sseData(body)) out.push(d);
    expect(out).toEqual(['{"a":1}', '{"b":2}', "[DONE]"]);
  });

  it("novas tentativas só para sobrecarga e limites", () => {
    expect([429, 500, 502, 503, 504].every(isRetryableStatus)).toBe(true);
    expect([400, 401, 403, 404].some(isRetryableStatus)).toBe(false);
  });
});
