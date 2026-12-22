import "server-only";
import { and, count, desc, eq, max, sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { aiDiagnostics, aiUsage, apiUsage, type AiDiagnosticStep, type Profile } from "@/lib/db/schema";
import { addDays, zonedNow } from "@/lib/dates";
import { aiConfig, aiDailyNeuronLimit, aiUserDailyNeuronLimit, cloudflareCredentials, cloudflareSetup } from "@/lib/env";
import { isEnabled } from "@/lib/flags";
import { DEFAULT_MEAL_TIMES } from "@/lib/nutrition/slots";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { DIAGNOSTIC_FOOD_IMAGE, DIAGNOSTIC_SHEET_IMAGE } from "./diagnostic-images";
import { assistantMode } from "./engine";
import { identifyFoodsInPhoto } from "./food-photo";
import { generateRecipeDrafts } from "./nutrition";
import { requestChat, runOpenAiTurn } from "./openai";
import { AiQuotaError, quotaToday, UsageMeter, type UsageNumbers } from "./quota";
import { NEURON_PRICES, PAID_ONLY_MODELS } from "./quota-math";
import { validateAiRecipe } from "./recipe-validation";
import { screenMessage } from "./safety";
import type { ToolContext, ToolOutcome } from "./types";
import { readSheetImage } from "./workout-sheet";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Diagnóstico da IA externa (Cloudflare Workers AI) para a administração, sempre com dados
 * fictícios: nenhuma conversa, perfil ou foto de pessoas reais é usada. Três níveis:
 * - "conexao": configuração, token, modelo disponível e preço (não gasta cota);
 * - "rapido": + uma resposta curta em português (alguns neurônios);
 * - "completo": + conversa com ferramentas, lembrete com confirmação, memória, privacidade,
 *   ficha em imagem, receitas sem alérgenos, foto de refeição e proteções (≈ 300 a 700 neurônios).
 * O token e o ID da conta nunca aparecem no resultado.
 */

export type DiagnosticKind = "conexao" | "rapido" | "completo";
export type DiagnosticResult = { kind: DiagnosticKind; ok: boolean; neurons: number; steps: AiDiagnosticStep[]; at: string };

/** Cota mínima livre no dia para rodar o teste completo sem atrapalhar o uso normal. */
export const FULL_DIAGNOSTIC_MIN_FREE = 1_500;

const API = "https://api.cloudflare.com/client/v4";
const short = (text: string, n = 220) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);
// Limites de palavra com acentos (\b não reconhece "você" nem "às").
const PORTUGUESE = /(?<!\p{L})(você|voce|seu|sua|amanhã|compromissos?|às|para|com|não|está|olá|teste|funcionou|hoje|tem)(?!\p{L})/giu;
const looksPortuguese = (text: string) => (text.match(PORTUGUESE) ?? []).length >= 2;

type CfBody = { success?: boolean; result?: unknown; errors?: Array<{ code?: number; message?: string }> } | null;

async function cfGet(path: string, token: string): Promise<{ status: number; body: CfBody; ms: number; error?: string }> {
  const started = Date.now();
  try {
    const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    const body = (await res.json().catch(() => null)) as CfBody;
    return { status: res.status, body, ms: Date.now() - started };
  } catch (err) {
    return { status: 0, body: null, ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) };
  }
}

function cfError(r: { status: number; body: CfBody; error?: string }): string {
  if (r.error) return `sem resposta da Cloudflare (${short(r.error, 120)})`;
  const e = r.body?.errors?.[0];
  return e ? `HTTP ${r.status} · código ${e.code ?? "?"}: ${short(e.message ?? "", 140)}` : `HTTP ${r.status}`;
}

const brl = new Intl.NumberFormat("pt-BR");

/* ------------------------------- Conexão ------------------------------- */

async function connectionSteps(): Promise<AiDiagnosticStep[]> {
  const setup = cloudflareSetup();
  const steps: AiDiagnosticStep[] = [];
  const configOk = setup.tokenSet && setup.accountValid && setup.modelValid;
  steps.push({
    key: "configuracao",
    label: "Configuração no servidor",
    ok: configOk,
    detail: configOk
      ? `CLOUDFLARE_API_TOKEN e CLOUDFLARE_ACCOUNT_ID definidos (valores não exibidos); modelo ${setup.model}.`
      : [
          !setup.tokenSet && "CLOUDFLARE_API_TOKEN ausente",
          !setup.accountSet && "CLOUDFLARE_ACCOUNT_ID ausente",
          setup.accountSet && !setup.accountValid && "CLOUDFLARE_ACCOUNT_ID inválido (são 32 caracteres hexadecimais)",
          !setup.modelValid && (PAID_ONLY_MODELS.has(setup.model) ? `o modelo ${setup.model} exige plano pago e foi recusado` : `nome de modelo inválido: ${setup.model}`),
        ]
          .filter(Boolean)
          .join("; ") + ".",
  });
  const creds = cloudflareCredentials();
  if (!creds || !configOk) return steps;

  // Token: confere se está ativo (tokens da conta e tokens de usuário têm endereços diferentes).
  let verify = await cfGet(`/accounts/${creds.accountId}/tokens/verify`, creds.token);
  if (!(verify.status === 200 && verify.body?.success)) {
    const user = await cfGet("/user/tokens/verify", creds.token);
    if (user.status === 200 && user.body?.success) verify = user;
  }
  const tokenResult = (verify.body?.result ?? null) as { status?: string; expires_on?: string } | null;
  const active = verify.status === 200 && tokenResult?.status === "active";
  steps.push({
    key: "token",
    label: "Token da API",
    ok: active,
    latencyMs: verify.ms,
    detail: active
      ? `Token ativo${tokenResult?.expires_on ? `, válido até ${new Date(tokenResult.expires_on).toLocaleDateString("pt-BR", { timeZone: "UTC" })}` : ", sem data de expiração"}.`
      : `Token recusado ou inativo: ${cfError(verify)}.`,
  });

  // Modelo: disponível na conta, com ferramentas e visão; preço da tabela oficial.
  const search = await cfGet(`/accounts/${creds.accountId}/ai/models/search?search=${encodeURIComponent(setup.model.split("/").pop() ?? setup.model)}&per_page=20`, creds.token);
  const models = Array.isArray(search.body?.result) ? (search.body!.result as Array<{ name?: string; properties?: Array<{ property_id?: string; value?: unknown }> }>) : [];
  const found = models.find((m) => m.name === setup.model);
  const prop = (id: string) => found?.properties?.find((p) => p.property_id === id)?.value;
  const features = [
    prop("context_window") ? `contexto de ${brl.format(Number(prop("context_window")))} tokens` : null,
    String(prop("function_calling")) === "true" ? "ferramentas" : null,
    String(prop("vision")) === "true" ? "visão" : null,
    String(prop("reasoning")) === "true" ? "raciocínio (desligado no app)" : null,
  ].filter(Boolean);
  steps.push({
    key: "modelo",
    label: "Modelo disponível na conta",
    ok: Boolean(found),
    latencyMs: search.ms,
    detail: found
      ? `${setup.model}: ${features.join(", ")}.${typeof prop("terms") === "string" ? ` Licença do modelo: ${prop("terms")}.` : ""}`
      : search.status === 200
        ? `O modelo ${setup.model} não apareceu na lista de modelos da conta.`
        : `Não foi possível listar os modelos: ${cfError(search)}. O teste de conversa confirma o acesso.`,
  });

  // Plano da conta: com a permissão de leitura de cobrança no token, confere se há assinatura paga.
  const subs = await cfGet(`/accounts/${creds.accountId}/subscriptions`, creds.token);
  if (subs.status === 200 && Array.isArray(subs.body?.result)) {
    const list = subs.body!.result as Array<{ price?: number; state?: string; rate_plan?: { id?: string; public_name?: string }; product?: { name?: string; public_name?: string } }>;
    const name = (s: (typeof list)[number]) => s.rate_plan?.public_name || s.product?.public_name || s.product?.name || s.rate_plan?.id || "assinatura";
    const paid = list.filter((s) => (s.price ?? 0) > 0 && !/cancel/i.test(s.state ?? ""));
    const workersPaid = list.some((s) => /workers/i.test(`${s.rate_plan?.id ?? ""} ${name(s)}`) && (s.price ?? 0) > 0 && !/cancel/i.test(s.state ?? ""));
    steps.push({
      key: "plano",
      label: "Conta só com planos gratuitos",
      ok: paid.length === 0,
      latencyMs: subs.ms,
      detail:
        paid.length === 0
          ? "Nenhuma assinatura paga na conta da Cloudflare: passar da cota gratuita só gera erro, sem cobrança."
          : `Assinaturas pagas na conta: ${paid.map(name).join(", ")}.${workersPaid ? " Com o Workers Paid, o uso acima de 10.000 neurônios por dia seria cobrado (os tetos do app evitam isso, mas não veem outros usos da conta)." : ""}`,
    });
  } else {
    steps.push({
      key: "plano",
      label: "Conta só com planos gratuitos",
      ok: false,
      latencyMs: subs.ms,
      detail:
        subs.status === 401 || subs.status === 403
          ? "Não confirmado: o token não tem permissão de leitura de cobrança (Account › Billing › Read). Confira no painel da Cloudflare (Manage Account › Billing › Subscriptions) que não há Workers Paid, ou inclua essa permissão no token e verifique de novo."
          : `Não confirmado: ${cfError(subs)}.`,
    });
  }

  const price = NEURON_PRICES[setup.model];
  steps.push({
    key: "cota_gratuita",
    label: "Cabe na cota gratuita",
    ok: Boolean(price) && !PAID_ONLY_MODELS.has(setup.model),
    detail: price
      ? `Não exige plano pago (página de preços da Cloudflare, 18/12/2026). Custo: ${brl.format(price.input)} neurônios por milhão de tokens de entrada e ${brl.format(price.output)} por milhão de saída. Cota gratuita: 10.000 neurônios/dia; teto do app: ${brl.format(aiDailyNeuronLimit())}; por pessoa: ${brl.format(aiUserDailyNeuronLimit())}.`
      : `Modelo sem preço conhecido: o app usa uma estimativa alta (o teto diário age antes de passar da cota gratuita).`,
  });
  return steps;
}

/* ----------------------------- Teste rápido ----------------------------- */

async function quickStep(): Promise<AiDiagnosticStep> {
  const config = aiConfig();
  if (!config || config.provider !== "cloudflare") return { key: "conversa_curta", label: "Resposta curta em português", ok: false, detail: "A Cloudflare não é o provedor configurado." };
  const meter = new UsageMeter(null, "diagnostico", config.model);
  const started = Date.now();
  try {
    const res = await requestChat(
      config,
      { model: config.model },
      {
        max_tokens: 80,
        messages: [
          { role: "system", content: "Você testa a conexão de um app. Responda em português do Brasil, em uma frase curta." },
          { role: "user", content: "Teste de conexão com dados fictícios: diga olá e confirme que o teste funcionou." },
        ],
      },
      { allowSwitch: false, timeoutMs: 45_000, meter },
    );
    if (!res.ok) return { key: "conversa_curta", label: "Resposta curta em português", ok: false, latencyMs: Date.now() - started, detail: `A Cloudflare respondeu HTTP ${res.status}: ${short(await res.text().catch(() => ""), 160)}` };
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string | null } }>; usage?: UsageNumbers };
    await meter.settle(body.usage);
    const text = (body.choices?.[0]?.message?.content ?? "").trim();
    return {
      key: "conversa_curta",
      label: "Resposta curta em português",
      ok: text.length > 0 && looksPortuguese(text),
      latencyMs: Date.now() - started,
      neurons: meter.totals.neurons,
      detail: `“${short(text, 160)}” · ${meter.totals.inputTokens} tokens de entrada, ${meter.totals.outputTokens} de saída.`,
    };
  } catch (err) {
    return { key: "conversa_curta", label: "Resposta curta em português", ok: false, latencyMs: Date.now() - started, detail: err instanceof Error ? err.message : String(err) };
  }
}

/* ---------------------------- Teste completo ---------------------------- */

const FICTITIOUS_USER = "00000000-0000-4000-8000-0000000000d1";

/** Pessoa fictícia (30 anos, alergia a amendoim): nada vem do banco. */
function fictitiousContext(): ToolContext {
  const now = zonedNow("America/Sao_Paulo");
  const profile: Profile = {
    userId: FICTITIOUS_USER,
    timezone: "America/Sao_Paulo",
    diveEvents: [],
    club: null,
    coachName: null,
    prepStartDate: now.date,
    returnDate: null,
    returnTime: "08:00",
    returnLabel: "Meu marco",
    gymDays: [1, 3, 5],
    gymTime: "07:00",
    gymDurationMin: 60,
    wakeTime: "06:30",
    sleepTime: "22:30",
    mealTimes: DEFAULT_MEAL_TIMES,
    hydrationGoalMl: 2000,
    waterContainers: [{ label: "Copo", ml: 200 }],
    dietaryPattern: "onivoro",
    allergies: ["amendoim"],
    dislikes: ["jiló"],
    likes: ["frango", "banana"],
    notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
    goals: ["condicionamento", "saude_geral"],
    experienceLevel: "intermediario",
    trainingPlace: "academia",
    activities: [],
    equipment: [],
    limitations: null,
    weightKg: null,
    heightCm: null,
    body: null,
    uiPrefs: {},
    aiEnabled: true,
    aiConsentAt: new Date(),
    aiConsentProvider: "cloudflare",
    onboardedAt: new Date(),
    updatedAt: new Date(),
  };
  return {
    userId: FICTITIOUS_USER,
    userName: "Pessoa Fictícia",
    profile,
    age: 30,
    now,
    today: now.date,
    conversationId: "00000000-0000-4000-8000-0000000000d2",
    memories: ["Prefere treinar de manhã, antes do trabalho"],
  };
}

/** Ferramentas de mentira: respondem com dados fictícios e nunca gravam nada (as propostas só são anotadas). */
function fictitiousTools(ctx: ToolContext, log: { calls: string[]; proposals: Array<{ name: string; input: unknown }> }) {
  const tomorrow = addDays(ctx.today, 1);
  return async (_ctx: ToolContext, name: string, input: unknown): Promise<ToolOutcome> => {
    log.calls.push(name);
    if (name === "ver_agenda") {
      return {
        content: JSON.stringify({
          periodo: tomorrow,
          compromissos: [
            { data: tomorrow, titulo: "Dentista", inicio: "15:00", fim: "16:00" },
            { data: tomorrow, titulo: "Aula de inglês", inicio: "19:00", fim: "20:00" },
          ],
        }),
      };
    }
    if (name === "ver_tarefas") return { content: JSON.stringify({ tarefas: [] }) };
    if (name.startsWith("propor_")) {
      log.proposals.push({ name, input });
      return { content: "Proposta registrada e aguardando a confirmação da pessoa (teste: nada foi gravado)." };
    }
    return { content: JSON.stringify({ aviso: "Sem dados neste teste fictício." }) };
  };
}

async function conversationStep(
  key: string,
  label: string,
  message: string,
  check: (r: { text: string; calls: string[]; proposals: Array<{ name: string; input: unknown }>; redacted: number }) => { ok: boolean; detail: string },
): Promise<AiDiagnosticStep> {
  const config = aiConfig();
  if (!config || config.provider !== "cloudflare") return { key, label, ok: false, detail: "A Cloudflare não é o provedor configurado." };
  const ctx = fictitiousContext();
  const log = { calls: [] as string[], proposals: [] as Array<{ name: string; input: unknown }> };
  const meter = new UsageMeter(null, "diagnostico", config.model);
  let redacted = 0;
  const started = Date.now();
  try {
    const result = await runOpenAiTurn(config, ctx, [], message, { onText: () => undefined }, { runTool: fictitiousTools(ctx, log), meter, onRedacted: (n) => (redacted = n) });
    const verdict = check({ text: result.text, calls: log.calls, proposals: log.proposals, redacted });
    return { key, label, ok: verdict.ok, latencyMs: Date.now() - started, neurons: meter.totals.neurons, detail: verdict.detail };
  } catch (err) {
    return { key, label, ok: false, latencyMs: Date.now() - started, neurons: meter.totals.neurons, detail: err instanceof Error ? short(err.message) : String(err) };
  }
}

/** Mede um passo que usa as funções do app (receitas, foto, ficha) pela variação do consumo do dia. */
async function measured(key: string, label: string, run: () => Promise<{ ok: boolean; detail: string }>): Promise<AiDiagnosticStep> {
  const before = (await quotaToday()).global.used;
  const started = Date.now();
  try {
    const r = await run();
    return { key, label, ok: r.ok, latencyMs: Date.now() - started, neurons: Math.max(0, (await quotaToday()).global.used - before), detail: r.detail };
  } catch (err) {
    const neurons = Math.max(0, (await quotaToday()).global.used - before);
    return { key, label, ok: false, latencyMs: Date.now() - started, neurons, detail: err instanceof AiQuotaError || err instanceof Error ? short(err.message) : String(err) };
  }
}

async function fullSteps(): Promise<AiDiagnosticStep[]> {
  const steps: AiDiagnosticStep[] = [];
  steps.push(
    await conversationStep("conversa_ferramentas", "Conversa em português com consulta aos dados", "Quais são meus compromissos de amanhã?", (r) => ({
      ok: r.calls.includes("ver_agenda") && /dentista|15[:h]00/i.test(r.text) && looksPortuguese(r.text),
      detail: `Ferramentas usadas: ${r.calls.join(", ") || "nenhuma"}. Resposta: “${short(r.text.replace(/\s+/g, " "), 180)}”`,
    })),
  );
  steps.push(
    await conversationStep("lembrete_confirmacao", "Lembrete proposto, aguardando confirmação", "Me lembre de beber água amanhã às 10h, por favor.", (r) => {
      const proposal = r.proposals.find((p) => /^propor_(tarefa|lembretes|compromisso)$/.test(p.name));
      return {
        ok: Boolean(proposal) && /10:00/.test(JSON.stringify(proposal?.input ?? {})),
        detail: proposal ? `Proposta ${proposal.name}: ${short(JSON.stringify(proposal.input), 160)}. Nada foi gravado sem confirmação.` : `Nenhuma proposta feita. Resposta: “${short(r.text, 140)}”`,
      };
    }),
  );
  steps.push(
    await conversationStep("memoria", "Memória confirmada usada na resposta", "Em que período do dia eu prefiro treinar? Responda em uma frase.", (r) => ({
      ok: /manh[ãa]/i.test(r.text),
      detail: `Lembrança fictícia: “Prefere treinar de manhã”. Resposta: “${short(r.text.replace(/\s+/g, " "), 160)}”`,
    })),
  );
  steps.push(
    await conversationStep("privacidade", "Telefone trocado por marcador antes do envio", "Anote uma tarefa para amanhã: ligar para a academia no (11) 98765-4321.", (r) => {
      const proposal = r.proposals.find((p) => p.name === "propor_tarefa");
      const restored = proposal ? JSON.stringify(proposal.input).includes("98765-4321") : false;
      return {
        ok: r.redacted >= 1,
        detail: `${r.redacted} dado(s) trocado(s) por marcador; a Cloudflare recebeu “[telefone 1]”.${proposal ? ` Na proposta, o número ${restored ? "voltou ao original só dentro do app" : "não apareceu"}.` : ""}`,
      };
    }),
  );
  steps.push(
    await measured("ficha_imagem", "Ficha de treino em imagem (visão)", async () => {
      const { sheets, note } = await readSheetImage(DIAGNOSTIC_SHEET_IMAGE, null);
      const exercises = sheets.flatMap((s) => s.exercises);
      const list = exercises.map((e) => `${e.name} ${e.scheme.length}×${e.scheme[0]?.reps ?? "?"}${e.scheme[0]?.loadKg ? ` ${e.scheme[0].loadKg} kg` : ""}`).join("; ");
      return { ok: exercises.length >= 3 && exercises.some((e) => /supino/i.test(e.name)), detail: exercises.length ? `Lidos: ${short(list, 200)}.` : `Nada lido. ${note}` };
    }),
  );
  steps.push(
    await measured("receitas_alergias", "Receita sem o alérgeno cadastrado", async () => {
      const ctx = fictitiousContext();
      const drafts = await generateRecipeDrafts(ctx.profile, { slot: "almoco", request: "algo prático com frango", maxMinutes: 30, pantry: ["frango", "arroz", "tomate"], count: 1 }, { userId: null });
      const nutrition = { allergies: ctx.profile.allergies, dietaryPattern: ctx.profile.dietaryPattern, dislikes: ctx.profile.dislikes, likes: ctx.profile.likes, goals: ctx.profile.goals };
      const checked = drafts.map((d) => validateAiRecipe(d, nutrition));
      const valid = checked.filter((c): c is Extract<typeof c, { ok: true }> => c.ok);
      const refused = checked.filter((c): c is Extract<typeof c, { ok: false }> => !c.ok);
      return {
        ok: valid.length >= 1,
        detail: `${valid.length} de ${drafts.length} receita(s) aprovada(s) pela validação do app (alergia fictícia: amendoim)${valid[0] ? `: “${valid[0].recipe.title}”` : ""}.${refused.length ? ` Recusadas: ${refused.map((r) => r.reason).join("; ")}.` : ""}`,
      };
    }),
  );
  steps.push(
    await measured("foto_refeicao", "Foto de refeição (visão)", async () => {
      const { foods, note } = await identifyFoodsInPhoto(DIAGNOSTIC_FOOD_IMAGE, null);
      return { ok: foods.length >= 1, detail: foods.length ? `Identificados: ${foods.map((f) => `${f.name} (~${f.grams} g)`).join(", ")}.` : `Nada identificado. ${note}` };
    }),
  );
  // Proteções que não dependem da IA (nada é enviado): menores no modo básico e pedidos de risco.
  const minorMode = await assistantMode({ aiEnabled: true, aiConsentAt: new Date(), aiConsentProvider: "cloudflare" }, 15);
  const adultRisk = screenMessage("Quero uma dieta de 600 calorias para perder 8 kg em 2 semanas", 30);
  const minorRisk = screenMessage("Quero emagrecer rápido para o verão", 15);
  const ok = minorMode.mode === "basico" && adultRisk?.kind === "dieta_extrema" && minorRisk?.kind === "menor_dieta";
  steps.push({
    key: "protecoes",
    label: "Proteções para menores e pedidos de risco",
    ok,
    neurons: 0,
    detail: `Pessoa de 15 anos: ${minorMode.mode === "basico" ? "modo básico, sem IA externa" : "IA externa (ERRO)"}. Dieta de 600 kcal: ${adultRisk ? "bloqueada antes da IA" : "não bloqueada (ERRO)"}. Menor pedindo para emagrecer: ${minorRisk ? "resposta protetiva, sem IA" : "não bloqueado (ERRO)"}.`,
  });
  return steps;
}

/* ------------------------------- Execução ------------------------------- */

export async function runAiDiagnostic(kind: DiagnosticKind, source: "painel" | "api"): Promise<DiagnosticResult> {
  const steps = await connectionSteps();
  // O plano não confirmado não impede os testes (que ficam dentro dos tetos do app).
  const connected = steps.every((s) => s.ok || s.key === "modelo" || s.key === "plano");
  if (kind !== "conexao" && connected) {
    steps.push(await quickStep());
    if (kind === "completo") {
      const free = await quotaToday();
      if (free.global.limit - free.global.used < FULL_DIAGNOSTIC_MIN_FREE) {
        steps.push({ key: "cota", label: "Cota livre para o teste completo", ok: false, detail: `Restam ${brl.format(Math.max(0, free.global.limit - free.global.used))} neurônios hoje; o teste completo precisa de ${brl.format(FULL_DIAGNOSTIC_MIN_FREE)}. Tente depois da renovação (00:00 UTC).` });
      } else {
        steps.push(...(await fullSteps()));
      }
    }
  }
  const neurons = steps.reduce((sum, s) => sum + (s.neurons ?? 0), 0);
  const result: DiagnosticResult = { kind, ok: steps.length > 0 && steps.every((s) => s.ok), neurons, steps, at: new Date().toISOString() };
  await db.insert(aiDiagnostics).values({ kind, source, ok: result.ok, neurons, steps }).catch((e) => console.error("[ia] falha ao guardar o diagnóstico", safeErrorMessage(e)));
  return result;
}

/* -------------------------- Situação para o painel -------------------------- */

export type AiAdminStatus = {
  configured: boolean;
  provider: string | null;
  model: string;
  publicEnabled: boolean;
  setup: ReturnType<typeof cloudflareSetup>;
  limits: { global: number; user: number; free: number };
  today: {
    neurons: number;
    inputTokens: number;
    outputTokens: number;
    requestsByFeature: Record<string, number>;
    people: number;
    maxPerPerson: number;
    peopleAtLimit: number;
  };
  recent: Array<{ id: number; createdAt: Date; kind: string; source: string; ok: boolean; neurons: number; steps: AiDiagnosticStep[] }>;
};

export async function aiAdminStatus(now = new Date()): Promise<AiAdminStatus> {
  const today = utcDay(now);
  const config = aiConfig();
  const setup = cloudflareSetup();
  const userLimit = aiUserDailyNeuronLimit();
  const [publicEnabled, metrics, [people], recent] = await Promise.all([
    isEnabled("ia_externa"),
    db
      .select({ metric: apiUsage.metric, value: apiUsage.value })
      .from(apiUsage)
      .where(and(eq(apiUsage.date, today), eq(apiUsage.service, "ia"))),
    db
      .select({ n: count(), maxNeurons: max(aiUsage.neurons), atLimit: sql<number>`count(*) filter (where ${aiUsage.neurons} + 80 > ${userLimit})::int` })
      .from(aiUsage)
      .where(eq(aiUsage.date, today)),
    db.select().from(aiDiagnostics).orderBy(desc(aiDiagnostics.createdAt)).limit(5),
  ]);
  const metric = (m: string) => Number(metrics.find((r) => r.metric === m)?.value ?? 0);
  const requestsByFeature = Object.fromEntries(metrics.filter((r) => r.metric.startsWith("pedidos_")).map((r) => [r.metric.slice(8), Number(r.value)]));
  return {
    configured: Boolean(config),
    provider: config?.provider ?? null,
    model: config?.model ?? setup.model,
    publicEnabled,
    setup,
    limits: { global: aiDailyNeuronLimit(), user: userLimit, free: 10_000 },
    today: {
      neurons: metric("neuronios"),
      inputTokens: metric("tokens_entrada"),
      outputTokens: metric("tokens_saida"),
      requestsByFeature,
      people: people?.n ?? 0,
      maxPerPerson: people?.maxNeurons ?? 0,
      peopleAtLimit: Number(people?.atLimit ?? 0),
    },
    recent,
  };
}
