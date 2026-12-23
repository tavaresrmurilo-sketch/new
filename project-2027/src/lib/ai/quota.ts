import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { aiUsage, apiUsage } from "@/lib/db/schema";
import { aiDailyNeuronLimit, aiUserDailyNeuronLimit } from "@/lib/env";
import { recordApiUsage } from "@/lib/usage";
import { AiMessageError } from "./errors";
import { estimateInputTokens, neuronsFor, outputBudget } from "./quota-math";
import { safeErrorMessage } from "@/lib/safe-log";

/**
 * Cota diária da IA externa (Cloudflare Workers AI), medida em neurônios como a própria
 * Cloudflare cobra. A cota gratuita é de 10.000 neurônios por dia para a conta (zera às 00:00
 * UTC); o app usa um teto menor (AI_DAILY_NEURONS) e um teto por pessoa (AI_DAILY_NEURONS_PER_USER).
 *
 * Cada pedido reserva antes o custo estimado (entrada + saída máxima). A reserva é atômica no
 * banco: com muitos pedidos ao mesmo tempo, o total nunca passa do teto. Depois da resposta, a
 * reserva vira o consumo real informado pela Cloudflare (tokens de entrada e de saída).
 */

export type AiFeature = "assistente" | "receitas" | "foto" | "ficha" | "diagnostico";

export class AiQuotaError extends AiMessageError {
  constructor(
    readonly scope: "usuario" | "global",
    message: string,
  ) {
    super(message);
    this.name = "AiQuotaError";
  }
}

/** Hora em que a cota renova (00:00 UTC), no fuso da pessoa: "21:00". */
export function quotaResetLabel(timeZone = "America/Sao_Paulo", now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  try {
    return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone }).format(next);
  } catch {
    return "21:00";
  }
}

export function quotaMessage(scope: "usuario" | "global", timeZone?: string): string {
  const reset = quotaResetLabel(timeZone);
  return scope === "usuario"
    ? `Você usou toda a sua cota diária de IA. O modo básico continua funcionando; a cota renova às ${reset}.`
    : `A cota diária gratuita de IA do app acabou. O modo básico continua funcionando; a cota renova às ${reset}.`;
}

async function addGlobal(date: string, neurons: number, limit: number | null): Promise<boolean> {
  if (neurons <= 0) return true;
  if (limit !== null && neurons > limit) return false;
  const result = await db.execute(sql`
    insert into ${apiUsage} (date, service, metric, value) values (${date}, 'ia', 'neuronios', ${neurons})
    on conflict (date, service, metric) do update set value = ${apiUsage.value} + excluded.value
    ${limit !== null ? sql`where ${apiUsage.value} + excluded.value <= ${limit}` : sql``}
    returning value`);
  return result.rows.length > 0;
}

async function addUser(userId: string, date: string, neurons: number, limit: number | null): Promise<boolean> {
  if (neurons <= 0) return true;
  if (limit !== null && neurons > limit) return false;
  const result = await db.execute(sql`
    insert into ${aiUsage} (user_id, date, neurons) values (${userId}, ${date}, ${neurons})
    on conflict (user_id, date) do update set neurons = ${aiUsage.neurons} + excluded.neurons
    ${limit !== null ? sql`where ${aiUsage.neurons} + excluded.neurons <= ${limit}` : sql``}
    returning neurons`);
  return result.rows.length > 0;
}

/** Ajusta o consumo já reservado (positivo ou negativo), sem ficar abaixo de zero. */
async function adjust(userId: string | null, date: string, delta: number, tokens: { input: number; output: number }, requests = 0): Promise<void> {
  if (delta !== 0) {
    await db
      .update(apiUsage)
      .set({ value: sql`greatest(0, ${apiUsage.value} + ${delta})` })
      .where(and(eq(apiUsage.date, date), eq(apiUsage.service, "ia"), eq(apiUsage.metric, "neuronios")));
  }
  if (userId) {
    await db
      .update(aiUsage)
      .set({
        neurons: sql`greatest(0, ${aiUsage.neurons} + ${delta})`,
        requests: sql`${aiUsage.requests} + ${requests}`,
        inputTokens: sql`${aiUsage.inputTokens} + ${tokens.input}`,
        outputTokens: sql`${aiUsage.outputTokens} + ${tokens.output}`,
      })
      .where(and(eq(aiUsage.userId, userId), eq(aiUsage.date, date)));
  }
  if (tokens.input > 0 || tokens.output > 0) {
    for (const [metric, value] of [
      ["tokens_entrada", tokens.input],
      ["tokens_saida", tokens.output],
    ] as const) {
      if (value <= 0) continue;
      await db
        .insert(apiUsage)
        .values({ date, service: "ia", metric, value })
        .onConflictDoUpdate({ target: [apiUsage.date, apiUsage.service, apiUsage.metric], set: { value: sql`${apiUsage.value} + ${value}` } });
    }
  }
}

export type UsageNumbers = { prompt_tokens?: number | null; completion_tokens?: number | null } | null | undefined;

/**
 * Medidor de um uso da IA (uma conversa, uma receita, uma foto): reserva antes de cada pedido e
 * acerta depois com o consumo real. Sem consumo informado, a reserva fica como consumo (para
 * nunca medir a menos).
 */
export class UsageMeter {
  private reserved = 0;
  private date = utcDay();
  readonly totals = { neurons: 0, inputTokens: 0, outputTokens: 0, requests: 0 };

  constructor(
    readonly userId: string | null,
    readonly feature: AiFeature,
    readonly model: string,
    private readonly limits: { global: number; user: number } = { global: aiDailyNeuronLimit(), user: aiUserDailyNeuronLimit() },
  ) {}

  /** Reserva o custo estimado do pedido; lança AiQuotaError se passar de algum teto. */
  async reserve(body: Record<string, unknown>): Promise<void> {
    await this.settle(undefined);
    this.date = utcDay();
    const estimate = Math.ceil(neuronsFor(this.model, estimateInputTokens(body), outputBudget(body)));
    if (this.userId && !(await addUser(this.userId, this.date, estimate, this.limits.user))) {
      throw new AiQuotaError("usuario", quotaMessage("usuario"));
    }
    if (!(await addGlobal(this.date, estimate, this.limits.global))) {
      if (this.userId) await adjust(this.userId, this.date, -estimate, { input: 0, output: 0 }).catch(() => undefined);
      throw new AiQuotaError("global", quotaMessage("global"));
    }
    this.reserved = estimate;
  }

  /** O pedido falhou sem gerar resposta: devolve a reserva. */
  async release(): Promise<void> {
    if (this.reserved <= 0) return;
    const amount = this.reserved;
    this.reserved = 0;
    await adjust(this.userId, this.date, -amount, { input: 0, output: 0 }).catch((e) => console.error("[cota] falha ao devolver a reserva", safeErrorMessage(e)));
  }

  /** Troca a reserva pelo consumo real (tokens informados pela Cloudflare). */
  async settle(usage: UsageNumbers): Promise<void> {
    if (this.reserved <= 0) return;
    const reserved = this.reserved;
    this.reserved = 0;
    const input = Math.max(0, Math.round(usage?.prompt_tokens ?? 0));
    const output = Math.max(0, Math.round(usage?.completion_tokens ?? 0));
    const actual = usage && (input > 0 || output > 0) ? Math.ceil(neuronsFor(this.model, input, output)) : reserved;
    this.totals.neurons += actual;
    this.totals.requests += 1;
    await recordApiUsage("ia", `pedidos_${this.feature}`);
    this.totals.inputTokens += input;
    this.totals.outputTokens += output;
    await adjust(this.userId, this.date, actual - reserved, { input, output }, 1).catch((e) => console.error("[cota] falha ao registrar o consumo", safeErrorMessage(e)));
  }
}

export type QuotaSnapshot = {
  date: string;
  global: { used: number; limit: number };
  user?: { used: number; limit: number; requests: number };
};

/** Consumo de hoje (dia UTC): do app e, se informado, da pessoa. */
export async function quotaToday(userId?: string, now = new Date()): Promise<QuotaSnapshot> {
  const date = utcDay(now);
  const [[global], userRows] = await Promise.all([
    db
      .select({ value: apiUsage.value })
      .from(apiUsage)
      .where(and(eq(apiUsage.date, date), eq(apiUsage.service, "ia"), eq(apiUsage.metric, "neuronios"))),
    userId ? db.select().from(aiUsage).where(and(eq(aiUsage.userId, userId), eq(aiUsage.date, date))) : Promise.resolve([]),
  ]);
  const snapshot: QuotaSnapshot = { date, global: { used: Number(global?.value ?? 0), limit: aiDailyNeuronLimit() } };
  if (userId) snapshot.user = { used: userRows[0]?.neurons ?? 0, limit: aiUserDailyNeuronLimit(), requests: userRows[0]?.requests ?? 0 };
  return snapshot;
}

/** A pessoa (ou o app) já não tem cota para um pedido típico hoje. */
export async function quotaExhausted(userId: string): Promise<"usuario" | "global" | null> {
  const q = await quotaToday(userId);
  // Um pedido típico do assistente custa por volta de 80 neurônios.
  if (q.user && q.user.used + 80 > q.user.limit) return "usuario";
  if (q.global.used + 80 > q.global.limit) return "global";
  return null;
}
