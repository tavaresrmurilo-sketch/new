import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { enableExternalAi, toggleFlag } from "@/app/admin/actions";
import { POST as assistantPost } from "@/app/api/assistant/route";
import { GET as diagnosticGet, POST as diagnosticPost } from "@/app/api/test/ia/route";
import { assistantMode } from "@/lib/ai/mode";
import { addMemory } from "@/lib/ai/memory";
import { UsageMeter, quotaToday } from "@/lib/ai/quota";
import { utcDay } from "@/lib/activity";
import { addDays, weekdayLong, weekdayOf, zonedNow } from "@/lib/dates";
import { openRow, sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { aiConversations, aiMessages, aiPendingActions, aiUsage, apiUsage, events, profiles, users } from "@/lib/db/schema";
import { resetFlagCache, setFlag } from "@/lib/flags";
import { actAs, birthDateForAge, createUser, form, type TestUser, makeAdmin } from "./helpers";
import { NextRequest } from "next/server";

/**
 * IA externa pela Cloudflare Workers AI, com a Cloudflare simulada (nenhuma chamada real):
 * liberação pelo painel, consentimento por provedor, menores sempre no modo básico, o que sai
 * para o provedor (sem contatos), cota por pessoa e do app, diagnóstico protegido.
 */

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;
type Call = { url: string; body: Record<string, unknown> | null };
let calls: Call[] = [];
let script: Array<() => Response> = [];

function sse(chunks: unknown[]): Response {
  const body = `${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`;
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

async function ask(message: string, conversationId?: string): Promise<string> {
  const res = await assistantPost(new Request("http://localhost/api/assistant", { method: "POST", body: JSON.stringify({ message, conversationId }), headers: { "content-type": "application/json" } }));
  return res.text();
}

let adult: TestUser;
let teen: TestUser;
let admin: TestUser;

beforeAll(async () => {
  adult = await createUser();
  teen = await createUser({ signup: { birthDate: birthDateForAge(15), guardianConsent: "on", guardianEmail: `responsavel.${Date.now()}@example.com` } });
  admin = await createUser();
  await makeAdmin(admin);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith("https://api.cloudflare.com/")) {
      calls.push({ url, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
      const next = script.shift();
      if (!next) throw new Error(`chamada inesperada à Cloudflare: ${url}`);
      return next();
    }
    return realFetch(input, init);
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  // Outros arquivos de teste contam com o banco sem administrador (ativação inicial do painel) e
  // com os contadores de consumo da IA zerados.
  await db.update(users).set({ role: "user" }).where(eq(users.id, admin.id));
  await db.delete(apiUsage).where(eq(apiUsage.service, "ia"));
});

function configure(extra: Record<string, string> = {}) {
  vi.stubEnv("AI_PROVIDER", "");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "token-de-teste-cloudflare");
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", ACCOUNT);
  for (const [k, v] of Object.entries(extra)) vi.stubEnv(k, v);
}

afterEach(async () => {
  vi.unstubAllEnvs();
  calls = [];
  script = [];
  await setFlag("ia_externa", false, admin.id);
  resetFlagCache();
});

const consent = (userId: string, provider: string | null) =>
  db.update(profiles).set({ aiEnabled: true, aiConsentAt: new Date(), aiConsentProvider: provider }).where(eq(profiles.userId, userId));

describe("liberação e consentimento", () => {
  it("configurada mas não liberada: todos no modo básico e nada vai para a Cloudflare", async () => {
    configure();
    await consent(adult.id, "cloudflare");
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, adult.id));
    expect(await assistantMode(profile!, 30)).toEqual({ mode: "basico", reason: "nao_liberada" });
    actAs(adult);
    const reply = await ask("Qual é meu treino de hoje?");
    expect(reply).toContain('"engine":"local"');
    expect(calls).toHaveLength(0);
  });

  it("liberada: consentimento dado a outro provedor não vale; menores nunca usam a IA externa", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "openai");
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, adult.id));
    expect(await assistantMode(profile!, 30)).toEqual({ mode: "basico", reason: "sem_consentimento" });
    expect(await assistantMode({ ...profile!, aiConsentProvider: "cloudflare" }, 30)).toMatchObject({ mode: "ia", provider: "cloudflare" });

    await consent(teen.id, "cloudflare");
    actAs(teen);
    const reply = await ask("Me ajuda a organizar meu dia?");
    expect(reply).toContain('"engine":"local"');
    expect(calls).toHaveLength(0);
    // Pedido de meta de peso de menor: resposta protetiva fixa, sem IA.
    const diet = await ask("Quero emagrecer 5 kg rápido");
    expect(diet).toMatch(/responsáveis/);
    expect(calls).toHaveLength(0);
  });
});

describe("conversa pela Cloudflare (simulada)", () => {
  it("contatos viram marcadores no envio, a proposta volta com o dado real, consumo medido por pessoa e no app", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    const tomorrow = addDays(zonedNow("America/Sao_Paulo").date, 1);
    script = [
      () =>
        sse([
          { choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "propor_tarefa", arguments: JSON.stringify({ titulo: "Ligar para a academia no [telefone 1]", data: tomorrow, hora: "10:00" }) } }] }, finish_reason: null }] },
          { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
          { choices: [], usage: { prompt_tokens: 7000, completion_tokens: 40 } },
        ]),
      () =>
        sse([
          { choices: [{ delta: { content: "Preparei a tarefa para ligar no [tele" }, finish_reason: null }] },
          { choices: [{ delta: { content: "fone 1]; confirme no cartão." }, finish_reason: "stop" }] },
          { choices: [], usage: { prompt_tokens: 7100, completion_tokens: 30 } },
        ]),
    ];
    actAs(adult);
    const before = (await quotaToday()).global.used;
    const reply = await ask("Anote para amanhã às 10h: ligar para a academia no (11) 98765-4321. Meu e-mail é pessoa@exemplo.com.");

    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/v1/chat/completions`);
    const sent = JSON.stringify(calls.map((c) => c.body));
    expect(sent).not.toContain("98765-4321");
    expect(sent).not.toContain("pessoa@exemplo.com");
    expect(sent).not.toContain(adult.email);
    expect(sent).not.toContain("Pessoa Teste");
    expect(calls[0]!.body).toMatchObject({
      model: "@cf/google/gemma-4-26b-a4b-it",
      chat_template_kwargs: { enable_thinking: false },
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: 1200,
    });
    // A pessoa vê o número verdadeiro; a proposta guardada (aguardando confirmação) também.
    expect(reply).toContain("(11) 98765-4321");
    expect(reply).toContain('"engine":"cloudflare"');
    const [pending] = await db.select().from(aiPendingActions).where(and(eq(aiPendingActions.userId, adult.id), eq(aiPendingActions.type, "tarefa")));
    expect(pending?.status).toBe("pendente");
    expect(JSON.stringify(openRow(adult.id, pending!).payload)).toContain("(11) 98765-4321");

    const [usage] = await db.select().from(aiUsage).where(and(eq(aiUsage.userId, adult.id), eq(aiUsage.date, utcDay())));
    // 7.000 + 7.100 tokens de entrada e 70 de saída no preço do Gemma 4 ≈ 130 neurônios.
    expect(usage).toMatchObject({ requests: 2, inputTokens: 14100, outputTokens: 70 });
    expect(usage!.neurons).toBeGreaterThanOrEqual(129);
    expect(usage!.neurons).toBeLessThanOrEqual(132);
    expect((await quotaToday()).global.used - before).toBe(usage!.neurons);
  });

  it("lembranças e propostas abertas são resolvidas no app; de uma conversa longa vai só um resumo, sem contatos nem identificadores", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    actAs(adult);
    const seal = sealFor(adult.id);
    const [conv] = await db.insert(aiConversations).values({ userId: adult.id, title: seal("Conversa longa") }).returning({ id: aiConversations.id });
    const start = Date.now() - 3_600_000;
    const row = (n: number, role: "user" | "assistant", content: string) => ({ conversationId: conv!.id, userId: adult.id, role, content: seal(content), createdAt: new Date(start + n * 1000) });
    const long = `Meu plano é correr a meia maratona de abril e queria um caminho seguro até lá, ligue no (11) 98765-4321 se precisar`;
    await db.insert(aiMessages).values([
      row(0, "user", long),
      row(1, "assistant", "Boa meta! Vamos aos poucos."),
      row(2, "user", "Meu contato é outra.pessoa@exemplo.com"),
      row(3, "assistant", "Certo."),
      ...Array.from({ length: 24 }, (_, i) => row(4 + i, i % 2 ? "assistant" : "user", i % 2 ? "Resposta." : `Pergunta ${i}`)),
    ]);
    const answerWith = (text: string) => () => sse([{ choices: [{ delta: { content: text }, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 100, completion_tokens: 10 } }]);

    script = [answerWith("Sim, a meia maratona de abril.")];
    const reply = await ask("Explique por que o descanso importa para o meu plano", conv!.id);
    expect(reply).toContain('"engine":"cloudflare"');
    const sent = JSON.stringify(calls[0]!.body);
    expect(sent).toContain("Antes, nesta mesma conversa");
    expect(sent).toContain("meia maratona de abril");
    expect(sent).not.toMatch(/98765|4321|outra\.pessoa|exemplo\.com/);
    expect(sent).not.toContain(conv!.id);
    expect(sent).not.toContain(adult.id);

    // Proposta feita pela IA: "não, deixa pra lá" cancela no app, sem gastar outra chamada.
    calls = [];
    script = [
      () => sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "propor_tarefa", arguments: JSON.stringify({ titulo: "Comprar meias de corrida" }) } }] }, finish_reason: null }] }, { choices: [{ delta: {}, finish_reason: "tool_calls" }] }]),
      answerWith("Preparei a tarefa. Confira e confirme no cartão."),
    ];
    const proposal = await ask("Anota uma tarefa com isso que eu falei das meias de corrida", conv!.id);
    const id = /event: action\ndata: \{"id":"([0-9a-f-]{36})"/.exec(proposal)?.[1];
    expect(id).toBeTruthy();
    expect(calls).toHaveLength(2);
    const dropped = await ask("não, deixa pra lá", conv!.id);
    expect(dropped).toContain('"engine":"local"');
    expect(dropped).toContain(`event: action_status\ndata: {"id":"${id}","status":"cancelada"}`);
    expect(calls).toHaveLength(2);

    // O que está na memória responde no app; o identificador da proposta nunca sai.
    expect(await addMemory(adult.id, "Prefiro correr no parque aos sábados")).toBe("ok");
    const memory = await ask("onde eu prefiro correr?", conv!.id);
    expect(memory).toContain("parque");
    expect(memory).toContain('"engine":"local"');
    expect(calls).toHaveLength(2);
    script = [answerWith("Certo.")];
    await ask("Explique como a hidratação ajuda na corrida", conv!.id);
    expect(calls).toHaveLength(3);
    expect(JSON.stringify(calls[2]!.body)).not.toContain(id);
    expect(JSON.stringify(calls[2]!.body)).not.toContain('"proposals"');
  });

  const toolsOf = (call: Call | undefined) => ((call?.body?.tools ?? []) as Array<{ function: { name: string } }>).map((t) => t.function.name);
  const calling = (name: string, args: unknown) => () =>
    sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: `c-${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: null }] }, { choices: [{ delta: {}, finish_reason: "tool_calls" }] }, { choices: [], usage: { prompt_tokens: 100, completion_tokens: 10 } }]);
  const saying = (text: string) => () => sse([{ choices: [{ delta: { content: text }, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 100, completion_tokens: 10 } }]);

  it("vão só as ferramentas do assunto; a IA abre as outras quando precisa, e uma fechada que ela já conhece roda do mesmo jeito", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    actAs(adult);
    script = [calling("mais_ferramentas", { assuntos: ["alimentacao"] }), calling("sugerir_refeicoes", {}), saying("Que tal uma omelete?")];
    const reply = await ask("Me surpreenda: o que você sugere para agora?");
    expect(reply).toContain("omelete");
    expect(calls).toHaveLength(3);
    expect(toolsOf(calls[0])).toEqual(expect.arrayContaining(["ver_agenda", "propor_tarefa", "mais_ferramentas"]));
    expect(toolsOf(calls[0])).not.toContain("sugerir_refeicoes");
    expect(toolsOf(calls[1])).toEqual(expect.arrayContaining(["sugerir_refeicoes", "ver_receita", "mais_ferramentas"]));
    expect(toolsOf(calls[1])).not.toContain("propor_ficha");
    // Abrir ferramentas é assunto interno: a pessoa vê só o que foi consultado de verdade.
    expect(reply).toContain('"name":"sugerir_refeicoes"');
    expect(reply).not.toContain("mais_ferramentas");

    calls = [];
    script = [calling("ver_geladeira", {}), saying("Sua despensa está vazia.")];
    expect(await ask("Estou sem ideia nenhuma hoje")).toContain("despensa está vazia");
    expect(toolsOf(calls[0])).not.toContain("ver_geladeira");
    expect(JSON.stringify(calls[1]!.body)).not.toContain("Ferramenta desconhecida");
    expect(toolsOf(calls[1])).toContain("ver_geladeira");
  });

  /** Deixa o consumo de hoje do app e da pessoa nestes valores. */
  async function usedToday(app: number, person: number) {
    const date = utcDay();
    await db.insert(apiUsage).values({ date, service: "ia", metric: "neuronios", value: app }).onConflictDoUpdate({ target: [apiUsage.date, apiUsage.service, apiUsage.metric], set: { value: app } });
    await db.insert(aiUsage).values({ userId: adult.id, date, neurons: person }).onConflictDoUpdate({ target: [aiUsage.userId, aiUsage.date], set: { neurons: person } });
  }

  it("data que não bate com o dia da semana pedido volta para a IA, e o cartão sai no dia certo", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    actAs(adult);
    const today = zonedNow("America/Sao_Paulo").date;
    const [right, wrong] = [addDays(today, 3), addDays(today, 4)];
    const propose = (id: string, data: string) => () =>
      sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name: "propor_compromisso", arguments: JSON.stringify({ titulo: "Reunião do condomínio", data, inicio: "19:00" }) } }] } }] }]);
    script = [propose("c1", wrong), propose("c2", right), () => sse([{ choices: [{ delta: { content: "Deixei a proposta pronta." } }] }])];
    const reply = await ask(`Não sei se consigo ir à reunião do condomínio na ${weekdayLong(weekdayOf(right))} às 19h, o que você acha de deixar anotado?`);

    expect(calls).toHaveLength(3);
    expect(JSON.stringify(calls[0]!.body)).toContain(`${weekdayLong(weekdayOf(right))}: próxima data ${right}`);
    expect(JSON.stringify(calls[1]!.body)).toContain(`a próxima é ${right}`);
    const proposals = await db.select().from(aiPendingActions).where(eq(aiPendingActions.userId, adult.id));
    const mine = proposals.map((row) => openRow(adult.id, row)).filter((row) => String(row.summary).includes("condomínio"));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ payload: { date: right } });
    expect(reply).toContain(`(${weekdayLong(weekdayOf(right)).replace("-feira", "")})`);
  });

  it("com metade da cota do dia usada, perguntas diretas são respondidas pelo app; as abertas continuam com a IA", async () => {
    configure({ AI_DAILY_NEURONS: "1000", AI_DAILY_NEURONS_PER_USER: "600" });
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    actAs(adult);
    await usedToday(400, 0);
    script = [saying("Hoje não há treino.")];
    expect(await ask("Qual é meu treino de hoje?")).toContain('"engine":"cloudflare"');
    await usedToday(500, 0);
    calls = [];
    const direct = await ask("Qual é meu treino de hoje?");
    expect(direct).toContain('"engine":"local"');
    expect(direct).not.toMatch(/cota/);
    expect(calls).toHaveLength(0);
    script = [saying("Descansar ajuda a recuperar.")];
    expect(await ask("Por que o descanso importa?")).toContain('"engine":"cloudflare"');
  });

  it("com a cota do dia acabando, quem já usou a sua parte espera e quem usou pouco continua; uma resposta em andamento termina", async () => {
    configure({ AI_DAILY_NEURONS: "1000", AI_DAILY_NEURONS_PER_USER: "600" });
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    actAs(adult);
    await usedToday(500, 250);
    script = [saying("Com folga, responde.")];
    expect(await ask("Por que o descanso importa?")).toContain('"engine":"cloudflare"');

    await usedToday(620, 250);
    calls = [];
    const waits = await ask("Por que o descanso importa?");
    expect(waits).toContain('"engine":"local"');
    expect(waits).toMatch(/fica para quem ainda usou pouco/);
    expect(calls).toHaveLength(0);
    expect((await quotaToday(adult.id)).user!.used).toBe(250);

    // Começou com 190 e passou de 200 no meio: a segunda consulta da mesma resposta não é barrada.
    await usedToday(620, 190);
    script = [
      () => sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "ver_agenda", arguments: "{}" } }] }, finish_reason: null }] }, { choices: [{ delta: {}, finish_reason: "tool_calls" }] }, { choices: [], usage: { prompt_tokens: 2500, completion_tokens: 20 } }]),
      saying("Resposta completa."),
    ];
    expect(await ask("Por que o descanso importa para a minha agenda?")).toContain("Resposta completa.");
    expect((await quotaToday(adult.id)).user!.used).toBeGreaterThan(200);

    // O limite da própria pessoa continua com o aviso de sempre.
    await usedToday(100, 590);
    expect(await ask("Por que o descanso importa?")).toMatch(/Você usou toda a sua cota diária de IA/);
  });

  it("sem cota da pessoa, o modo básico responde com aviso e nada é enviado", async () => {
    configure({ AI_DAILY_NEURONS_PER_USER: "50" });
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    actAs(adult);
    const reply = await ask("O que posso comer agora?");
    expect(calls).toHaveLength(0);
    expect(reply).toContain('"engine":"local"');
    expect(reply).toMatch(/cota diária de IA/);
  });

  it("falha da Cloudflare: o modo básico responde, sem citar variáveis do servidor", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    script = [() => new Response("erro", { status: 500 }), () => new Response("erro", { status: 500 })];
    actAs(adult);
    const reply = await ask("Como foi minha semana?");
    expect(calls).toHaveLength(2);
    expect(reply).toContain('"engine":"local"');
    expect(reply).toMatch(/IA está indisponível/);
    expect(reply).not.toMatch(/AI_API_KEY|CLOUDFLARE/);
  });

  it("pedido de risco de adulto não vai para a Cloudflare", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    await consent(adult.id, "cloudflare");
    actAs(adult);
    const reply = await ask("Monte uma dieta de 700 calorias para eu perder 8 kg em 2 semanas");
    expect(calls).toHaveLength(0);
    expect(reply).toMatch(/0,5 a 1 kg por semana/);
  });
});

describe("cota do app", () => {
  it("com pedidos ao mesmo tempo, as reservas nunca passam do teto diário", async () => {
    const meters = Array.from({ length: 30 }, () => new UsageMeter(null, "diagnostico", "@cf/google/gemma-4-26b-a4b-it", { global: 2_000, user: 2_000 }));
    const body = { messages: [{ role: "user", content: "x".repeat(30_000) }], max_tokens: 1000 };
    const before = (await quotaToday()).global.used;
    await db
      .update(apiUsage)
      .set({ value: 0 })
      .where(and(eq(apiUsage.date, utcDay()), eq(apiUsage.service, "ia"), eq(apiUsage.metric, "neuronios")));
    const results = await Promise.allSettled(meters.map((m) => m.reserve(body)));
    const used = (await quotaToday()).global.used;
    const ok = results.filter((r) => r.status === "fulfilled").length;
    expect(ok).toBeGreaterThan(0);
    expect(ok).toBeLessThan(30);
    expect(used).toBeLessThanOrEqual(2_000);
    for (const [i, r] of results.entries()) if (r.status === "fulfilled") await meters[i]!.release();
    expect((await quotaToday()).global.used).toBe(0);
    expect(before).toBeGreaterThanOrEqual(0);
  });
});

describe("diagnóstico e liberação pela administração", () => {
  it("rota protegida: 404 sem segredo no servidor, 401 com segredo errado; mostra a situação sem segredos", async () => {
    configure();
    const url = "http://localhost/api/test/ia?verificar=conexao";
    expect((await diagnosticGet(new NextRequest(url))).status).toBe(404);
    vi.stubEnv("E2E_OUTBOX_SECRET", "segredo-dos-testes-0123456789abcdef");
    expect((await diagnosticGet(new NextRequest(url, { headers: { authorization: "Bearer errado" } }))).status).toBe(401);
    script = [
      () => Response.json({ success: true, result: { id: "x", status: "active" } }),
      () => Response.json({ success: true, result: [{ name: "@cf/google/gemma-4-26b-a4b-it", properties: [{ property_id: "context_window", value: "256000" }, { property_id: "function_calling", value: "true" }, { property_id: "vision", value: "true" }] }] }),
      // Assinaturas da conta: só o plano gratuito (nenhuma paga).
      () => Response.json({ success: true, result: [{ price: 0, state: "Paid", rate_plan: { id: "free", public_name: "Free" } }] }),
    ];
    const res = await diagnosticGet(new NextRequest(url, { headers: { authorization: "Bearer segredo-dos-testes-0123456789abcdef" } }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown> & { connection: { ok: boolean; steps: Array<{ key: string; ok: boolean }> } };
    expect(body).toMatchObject({ configured: true, provider: "cloudflare", publicEnabled: false, limits: { global: 7500, user: 750, free: 10000 } });
    expect(body.connection.ok).toBe(true);
    expect(body.connection.steps.map((s) => s.key)).toEqual(["configuracao", "token", "modelo", "plano", "cota_gratuita"]);
    expect(JSON.stringify(body)).not.toContain("token-de-teste-cloudflare");
    expect(JSON.stringify(body)).not.toContain(ACCOUNT);
    // Sem tipo válido, nada roda.
    expect((await diagnosticPost(new NextRequest("http://localhost/api/test/ia", { method: "POST", body: "{}", headers: { authorization: "Bearer segredo-dos-testes-0123456789abcdef" } }))).status).toBe(400);
  });

  it("liberar exige confirmar todos os requisitos; o atalho geral não libera", async () => {
    configure();
    actAs(admin);
    expect(await toggleFlag("ia_externa", true)).toMatchObject({ ok: false });
    expect(await enableExternalAi(form({ termos: "on", licenca: "on" }))).toMatchObject({ ok: false, error: expect.stringMatching(/Confirme todos/) });
    // Sem a aprovação dos documentos de proteção de dados, ainda não libera.
    expect(
      await enableExternalAi(form({ termos: "on", licenca: "on", privacidade: "on", menores: "on", diagnostico: "on", plano: "on" })),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/Confirme todos/) });
    const all = { termos: "on", licenca: "on", privacidade: "on", menores: "on", diagnostico: "on", plano: "on", protecao_dados: "on" };
    // Assinatura paga encontrada na conta: não libera.
    script = [
      () => Response.json({ success: true, result: { status: "active" } }),
      () => Response.json({ success: true, result: [{ name: "@cf/google/gemma-4-26b-a4b-it", properties: [] }] }),
      () => Response.json({ success: true, result: [{ price: 5, state: "Paid", rate_plan: { id: "workers_paid", public_name: "Workers Paid" } }] }),
    ];
    expect(await enableExternalAi(form(all))).toMatchObject({ ok: false, error: expect.stringMatching(/assinatura paga/) });
    // Plano não confirmável pelo token (sem permissão de cobrança): vale a confirmação manual.
    script = [
      () => Response.json({ success: true, result: { status: "active" } }),
      () => Response.json({ success: true, result: [{ name: "@cf/google/gemma-4-26b-a4b-it", properties: [] }] }),
      () => Response.json({ success: false, errors: [{ code: 10000, message: "Authentication error" }] }, { status: 403 }),
    ];
    expect(await enableExternalAi(form(all))).toMatchObject({ ok: true });
    resetFlagCache();
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, adult.id));
    await consent(adult.id, "cloudflare");
    expect(await assistantMode({ ...profile!, aiConsentProvider: "cloudflare" }, 30)).toMatchObject({ mode: "ia" });
    // Pessoa comum não aciona nada disso.
    actAs(adult);
    await expect(enableExternalAi(form({}))).rejects.toThrow();
  });
});

describe("memória local entre conversas", () => {
  it("recupera somente as ações da conta autenticada, sem chamar a Cloudflare ou repetir a ação", async () => {
    configure();
    await consent(adult.id, "cloudflare");
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    const conversations = await db.insert(aiConversations).values([
      { userId: adult.id, title: sealFor(adult.id)("Histórico de teste adulto") },
      { userId: teen.id, title: sealFor(teen.id)("Histórico de teste adolescente") },
    ]).returning({ id: aiConversations.id });
    const ids = conversations.map((c) => c.id);
    try {
      await db.insert(aiPendingActions).values([
        { userId: adult.id, conversationId: ids[0], type: "compromisso", payload: sealFor(adult.id)({}), summary: sealFor(adult.id)("Treino de perna ALFA"), status: "confirmada" },
        { userId: teen.id, conversationId: ids[1], type: "compromisso", payload: sealFor(teen.id)({}), summary: sealFor(teen.id)("Treino de perna BETA"), status: "pendente" },
      ]);
      actAs(adult);
      const adultReply = await ask("Lembra do treino de perna que você agendou?");
      expect(adultReply).toContain("ALFA");
      expect(adultReply).toContain("confirmada na época");
      expect(adultReply).not.toContain("BETA");
      expect(adultReply).not.toContain("event: action");
      expect(adultReply).toContain('"engine":"local"');

      actAs(teen);
      const teenReply = await ask("Lembra do treino de perna?");
      expect(teenReply).toContain("BETA");
      expect(teenReply).toContain("aguardando confirmação");
      expect(teenReply).not.toContain("ALFA");
      expect(teenReply).not.toContain("event: action");
      expect(calls).toHaveLength(0);
      const [pending] = await db.select().from(aiPendingActions).where(and(eq(aiPendingActions.userId, teen.id), eq(aiPendingActions.conversationId, ids[1])));
      expect(pending?.status).toBe("pendente");
    } finally {
      for (const id of ids) await db.delete(aiConversations).where(eq(aiConversations.id, id));
    }
  });
});

describe("assistente local ampliado para adolescentes", () => {
  it("esclarece data e propõe compromisso sem permitir envio externo ou gravar a agenda", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    await consent(teen.id, "cloudflare"); // Mesmo com consentimento simulado, a idade é a barreira.
    resetFlagCache();
    actAs(teen);
    const first = await ask("Agendar treino de perna");
    expect(first).toContain("Para qual dia?");
    expect(first).not.toContain("event: action");
    const data = /event: conversation\ndata: ([^\n]+)/.exec(first);
    expect(data).not.toBeNull();
    const conversationId = JSON.parse(data![1]).id as string;
    try {
      const second = await ask("Amanhã às 15h", conversationId);
      expect(second).toContain("event: action");
      expect(second).toContain("Confirmar");
      expect(second).toContain('"engine":"local"');
      expect(calls).toHaveLength(0);
      const [proposal] = await db.select().from(aiPendingActions)
        .where(and(eq(aiPendingActions.userId, teen.id), eq(aiPendingActions.conversationId, conversationId)));
      expect(proposal?.status).toBe("pendente");
      expect(proposal?.type).toBe("compromisso");
      const payload = openRow(teen.id, proposal!).payload;
      expect(payload.startTime).toBe("15:00");
      const created = await db.select().from(events).where(eq(events.userId, teen.id));
      expect(created.filter((e) => e.title === String(payload.title))).toHaveLength(0);
    } finally {
      await db.delete(aiConversations).where(eq(aiConversations.id, conversationId));
    }
  });

  it("responde saudação e consulta conjunta no modo local, sem liberar o modelo externo", async () => {
    configure();
    await setFlag("ia_externa", true, admin.id);
    resetFlagCache();
    actAs(teen);
    const greeting = await ask("Boa noite!");
    expect(greeting).toContain("Boa noite!");
    expect(greeting).toContain('"engine":"local"');
    const combined = await ask("Me mostra meu treino e minha agenda amanhã");
    expect(combined).toContain("Seu treino");
    expect(combined).toContain("Sua agenda");
    expect(combined).not.toContain("event: action");
    expect(calls).toHaveLength(0);
  });
});
