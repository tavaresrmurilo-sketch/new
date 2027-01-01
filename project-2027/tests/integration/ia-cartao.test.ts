import { and, desc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as assistantPost } from "@/app/api/assistant/route";
import { addDays, weekdayOf, zonedNow } from "@/lib/dates";
import { openRow } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { aiPendingActions, apiUsage, events, profiles, tasks, users } from "@/lib/db/schema";
import { resetFlagCache, setFlag } from "@/lib/flags";
import { confirmAssistantAction } from "@/app/(app)/assistente/actions";
import { actAs, createUser, makeAdmin, type TestUser } from "./helpers";

/**
 * O cartão de confirmação com a IA externa ligada (Cloudflare simulada, nenhuma chamada real): pedidos completos são
 * montados no app; se a IA responde sem criar o cartão, o app cria; se não dá, a pessoa fica sabendo.
 */

const realFetch = globalThis.fetch;
let calls = 0;
let script: string[] = [];
let adult: TestUser;
let admin: TestUser;
const today = () => zonedNow("America/Sao_Paulo").date;

/** Resposta só com texto, sem nenhuma ferramenta: é o defeito que o modelo apresenta. */
const onlyText = (text: string) => {
  const chunks = [{ choices: [{ delta: { content: text }, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 100, completion_tokens: 10 } }];
  return new Response(`${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } });
};

beforeAll(async () => {
  adult = await createUser();
  admin = await createUser();
  await makeAdmin(admin);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith("https://api.cloudflare.com/")) return realFetch(input, init);
    calls += 1;
    const next = script.shift();
    if (next === undefined) throw new Error("chamada inesperada à Cloudflare");
    return onlyText(next);
  });
});

beforeEach(async () => {
  vi.stubEnv("AI_PROVIDER", "");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "token-de-teste-cloudflare");
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "0123456789abcdef0123456789abcdef");
  await setFlag("ia_externa", true, admin.id);
  resetFlagCache();
  await db.update(profiles).set({ aiEnabled: true, aiConsentAt: new Date(), aiConsentProvider: "cloudflare" }).where(eq(profiles.userId, adult.id));
  await db.delete(aiPendingActions).where(eq(aiPendingActions.userId, adult.id));
  actAs(adult);
  calls = 0;
  script = [];
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await setFlag("ia_externa", false, admin.id);
  resetFlagCache();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await db.update(users).set({ role: "user" }).where(eq(users.id, admin.id));
  await db.delete(apiUsage).where(eq(apiUsage.service, "ia"));
});

async function ask(message: string): Promise<string> {
  const res = await assistantPost(new Request("http://localhost/api/assistant", { method: "POST", body: JSON.stringify({ message }), headers: { "content-type": "application/json" } }));
  expect(res.status).toBe(200);
  return res.text();
}
const cards = async () => {
  const rows = await db.select().from(aiPendingActions).where(eq(aiPendingActions.userId, adult.id)).orderBy(desc(aiPendingActions.createdAt));
  return rows.map((r) => openRow(adult.id, r)).map((r) => ({ id: r.id, type: r.type, payload: r.payload as Record<string, unknown>, status: r.status }));
};

describe("pedido completo: o app monta o cartão, com o dia e o horário certos", () => {
  const tomorrow = () => addDays(today(), 1);
  it.each([
    ["marque dentista amanhã às 15h", "compromisso", { title: "Dentista", startTime: "15:00", endTime: "16:00", category: "saude" }],
    ["adicione reunião com a equipe amanhã às 9h por 30 minutos", "compromisso", { title: "Reunião com a equipe", startTime: "09:00", endTime: "09:30" }],
    ["coloque na agenda aula de inglês amanhã às 19h", "compromisso", { title: "Aula de inglês", startTime: "19:00" }],
    ["crie a tarefa beber água amanhã às 10h", "tarefa", { title: "Beber água", dueTime: "10:00" }],
    ["adicione comprar leite amanhã às 18h", "tarefa", { title: "Comprar leite", dueTime: "18:00" }],
    ["crie uma tarefa chamada pagar o aluguel amanhã", "tarefa", { title: "Pagar o aluguel", dueTime: null }],
  ])("%s", async (message, type, expected) => {
    const reply = await ask(message);
    expect(calls).toBe(0);
    expect(reply).toContain('"engine":"local"');
    const [card, ...others] = await cards();
    expect(others).toHaveLength(0);
    expect(card).toMatchObject({ type, status: "pendente", payload: { ...expected, [type === "tarefa" ? "dueDate" : "date"]: tomorrow() } });
    expect(reply).toContain(card!.id);
  });

  it("dois pedidos na mesma frase: dois cartões", async () => {
    await ask("marque dentista amanhã às 15h e me lembre de levar os exames amanhã às 8h");
    expect(calls).toBe(0);
    expect((await cards()).map((c) => [c.type, c.payload.title]).sort()).toEqual([["compromisso", "Dentista"], ["tarefa", "Levar os exames"]]);
  });

  it("repetição: o compromisso confirmado volta toda semana, e nada é gravado antes da confirmação", async () => {
    const reply = await ask("marque inglês toda terça às 19h");
    expect(reply).toContain("toda semana");
    const [card] = await cards();
    expect(card!.payload).toMatchObject({ repeat: "weekly", startTime: "19:00" });
    expect(weekdayOf(String(card!.payload.date))).toBe(2);
    const saved = () => db.select().from(events).where(and(eq(events.userId, adult.id), eq(events.recurrence, "weekly")));
    expect(await saved()).toHaveLength(0);
    expect(await confirmAssistantAction(card!.id)).toMatchObject({ ok: true });
    expect(await saved()).toEqual([expect.objectContaining({ date: card!.payload.date, startTime: "19:00", endTime: "20:00" })]);
  });
});

describe("a IA responde sem criar o cartão", () => {
  it("o app cria com o mesmo pedido, depois da resposta dela", async () => {
    script = ["Amanhã você tem treino às 18h. Preparei o dentista e estou aguardando a sua confirmação."];
    const reply = await ask("marque dentista amanhã às 15h e me diga o que tenho nesse dia");
    expect(calls).toBe(1);
    expect(reply).toContain('"engine":"cloudflare"');
    expect(reply).not.toContain("não foi criado");
    expect(await cards()).toEqual([expect.objectContaining({ type: "compromisso", payload: expect.objectContaining({ title: "Dentista", date: addDays(today(), 1), startTime: "15:00" }) })]);
  });

  it("vale também para outros cartões prometidos, como o dia de descanso", async () => {
    script = ["Tudo bem descansar! Confira no cartão de confirmação."];
    await ask("coloque um dia de descanso amanhã");
    expect(await cards()).toEqual([expect.objectContaining({ type: "descanso", payload: expect.objectContaining({ date: addDays(today(), 1) }) })]);
  });

  it("sem dados para montar, avisa que nada foi criado e como pedir; quando ela pergunta, só espera", async () => {
    script = ["Pronto, preparei as tarefas e estou aguardando a sua confirmação."];
    expect(await ask("crie três tarefas para amanhã")).toContain("não foi criado, e nada foi alterado");
    script = ["Quais são as três tarefas?"];
    expect(await ask("crie três tarefas para amanhã")).not.toContain("não foi criado");
    script = ["Dormir bem ajuda os músculos a se recuperarem."];
    expect(await ask("por que dormir bem ajuda no treino de força?")).not.toContain("não foi criado");
    expect(await cards()).toHaveLength(0);
    expect(await db.select().from(tasks).where(eq(tasks.userId, adult.id))).toHaveLength(0);
  });
});
