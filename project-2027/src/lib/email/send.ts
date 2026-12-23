import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, desc, gte, inArray, ne, sql } from "drizzle-orm";
import { anonymize } from "@/lib/auth/rate-limit";
import { db } from "@/lib/db";
import { emailLog } from "@/lib/db/schema";
import { classifyBrevoError, classifyNetworkError, classifyResendError, failureLogText, isDuplicateOfAcceptedSend, type EmailFailure, type EmailFailureCode } from "@/lib/email/errors";
import { emailConfig, emailDailyLimit, type EmailConfig } from "@/lib/env";
import { recordApiUsage } from "@/lib/usage";
import { redactSensitive } from "@/lib/safe-log";

/** "codigo_novo": o código de acesso para um e-mail que ainda não tem conta. */
export type EmailKind = "verificacao" | "nova_senha" | "senha_alterada" | "responsavel" | "familia" | "codigo" | "codigo_novo" | "comunicado" | "seguranca" | "teste";

export type EmailMessage = {
  kind: EmailKind;
  to: string;
  subject: string;
  html: string;
  text: string;
};

export type SendResult =
  | { ok: true; messageId: string | null }
  | { ok: false; reason: "not_configured" | "daily_limit" | "provider_error"; code?: EmailFailureCode };

/** O app só oferece recursos que dependem de e-mail quando um provedor está configurado. */
export function emailAvailable(): boolean {
  return emailConfig() !== null;
}

/**
 * Domínios reservados para testes (RFC 2606/6761): nunca recebem e-mail de verdade. Mensagens
 * para eles ficam guardadas no banco (caixa de saída de testes) em vez de gastar a cota do provedor.
 */
export function isTestRecipient(email: string): boolean {
  const domain = email.toLowerCase().split("@")[1] ?? "";
  return /^(example\.(com|org|net)|.+\.(test|example|invalid))$/.test(domain);
}

/**
 * E-mails que qualquer visitante faz sair, para endereços que o app ainda não conhece. Juntos, usam no
 * máximo 60% do limite do dia: pedidos em massa não gastam o que quem já tem conta precisa para entrar.
 */
const NEWCOMER_KINDS: EmailKind[] = ["codigo_novo", "verificacao", "responsavel", "familia"];
export function newcomerDailyLimit(): number {
  return Math.floor(emailDailyLimit() * 0.6);
}

/** Envios de hoje (os barrados pelo próprio limite não contam). */
async function sentToday(): Promise<{ all: number; newcomers: number }> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const [row] = await db
    .select({ all: count(), newcomers: sql<number>`count(*) filter (where ${inArray(emailLog.kind, NEWCOMER_KINDS)})::int` })
    .from(emailLog)
    .where(and(gte(emailLog.createdAt, start), ne(emailLog.provider, "teste"), ne(emailLog.status, "limite")));
  return row ?? { all: 0, newcomers: 0 };
}

/** Hoje só saem e-mails para quem já tem conta? (A parte dos endereços novos acabou; o limite total, não.) */
export async function newcomersPaused(): Promise<boolean> {
  const { all, newcomers } = await sentToday();
  return newcomers >= newcomerDailyLimit() && all < emailDailyLimit();
}

type Attempt = { ok: true; messageId: string | null } | { ok: false; failure: EmailFailure };

const TIMEOUT_MS = 8_000;

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Uma chamada à API do provedor. Nunca lança: devolve o sucesso (com o id) ou a falha traduzida.
 * Na Brevo, cada e-mail leva uma chave de idempotência (a mesma nas duas tentativas): se a
 * primeira chegou e só a resposta se perdeu, a segunda não gera um e-mail repetido.
 */
async function callProvider(cfg: EmailConfig, msg: EmailMessage, idempotencyKey: string): Promise<Attempt> {
  const idempotent = cfg.provider === "brevo";
  try {
    if (cfg.provider === "brevo") {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": cfg.apiKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          sender: { name: cfg.fromName, email: cfg.fromEmail },
          to: [{ email: msg.to }],
          subject: msg.subject,
          // A Brevo usa um único tipo de corpo por envio (HTML ou texto); o HTML já traz o endereço
          // do link escrito por extenso.
          htmlContent: msg.html,
          tags: [msg.kind],
          headers: { idempotencyKey },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = await readJson(res);
      if (!res.ok) return { ok: false, failure: classifyBrevoError(res.status, body) };
      const id = body && typeof body === "object" ? (body as { messageId?: unknown }).messageId : null;
      return { ok: true, messageId: typeof id === "string" ? id.slice(0, 200) : null };
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: `${cfg.fromName} <${cfg.fromEmail}>`,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        tags: [{ name: "tipo", value: msg.kind }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await readJson(res);
    if (!res.ok) return { ok: false, failure: classifyResendError(res.status, body) };
    const id = body && typeof body === "object" ? (body as { id?: unknown }).id : null;
    return { ok: true, messageId: typeof id === "string" ? id.slice(0, 200) : null };
  } catch (error) {
    return { ok: false, failure: classifyNetworkError(error, { idempotent }) };
  }
}

/** Pausa antes da nova tentativa (curta: quem pediu o e-mail está esperando a tela responder). */
export const RETRY_DELAY_MS = { padrao: 500, excesso_pedidos: 1_500 } as const;

/**
 * Envia com uma nova tentativa só para instabilidades passageiras (rede, erro 5xx, excesso de
 * pedidos e, com chave de idempotência, tempo esgotado).
 */
async function deliver(cfg: EmailConfig, msg: EmailMessage): Promise<{ result: Attempt; attempts: number }> {
  const key = randomUUID();
  const first = await callProvider(cfg, msg, key);
  if (first.ok || !first.failure.retryable) return { result: first, attempts: 1 };
  const delay = first.failure.code === "excesso_pedidos" ? RETRY_DELAY_MS.excesso_pedidos : RETRY_DELAY_MS.padrao;
  await new Promise((resolve) => setTimeout(resolve, delay));
  const second = await callProvider(cfg, msg, key);
  // A primeira tentativa já tinha sido aceita (a resposta é que se perdeu): conta como enviado.
  if (!second.ok && isDuplicateOfAcceptedSend(second.failure)) return { result: { ok: true, messageId: null }, attempts: 2 };
  return { result: second, attempts: 2 };
}

/** Envia (ou, para domínios de teste, guarda) um e-mail transacional. Nunca lança erro. */
export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const cfg = emailConfig();
  if (!cfg) return { ok: false, reason: "not_configured" };
  const to = msg.to.trim().toLowerCase();
  const toHash = anonymize(`email:${to}`);

  if (isTestRecipient(to)) {
    await db.insert(emailLog).values({
      kind: msg.kind,
      toHash,
      provider: "teste",
      status: "guardado",
      testTo: to,
      testBody: JSON.stringify({ subject: msg.subject, text: msg.text }),
    });
    return { ok: true, messageId: null };
  }

  const { all, newcomers } = await sentToday();
  if (all >= emailDailyLimit() || (NEWCOMER_KINDS.includes(msg.kind) && newcomers >= newcomerDailyLimit())) {
    await db.insert(emailLog).values({ kind: msg.kind, toHash, provider: cfg.provider, status: "limite", errorCode: "limite_diario" });
    console.warn("[email] limite diário atingido");
    return { ok: false, reason: "daily_limit" };
  }

  const { result, attempts } = await deliver(cfg, { ...msg, to });
  if (result.ok) {
    await db.insert(emailLog).values({ kind: msg.kind, toHash, provider: cfg.provider, status: "enviado", attempts, providerMessageId: result.messageId });
    await recordApiUsage("email", "enviados");
    return { ok: true, messageId: result.messageId };
  }
  const { failure } = result;
  await db.insert(emailLog).values({ kind: msg.kind, toHash, provider: cfg.provider, status: "erro", attempts, errorCode: failure.code, error: failureLogText(failure) });
  await recordApiUsage("email", "erros");
  console.error("[email] falha no envio", failure.code, failure.status ?? "", redactSensitive(String(failure.detail ?? "")));
  return { ok: false, reason: "provider_error", code: failure.code };
}

export type RecentEmail = {
  id: number;
  kind: string;
  status: string;
  attempts: number;
  errorCode: string | null;
  error: string | null;
  hasProviderId: boolean;
  delivery: string | null;
  deliveryDetail: string | null;
  createdAt: Date;
};

/** Últimos envios reais (sem os de teste), para o painel. Nunca inclui endereços. */
export async function recentEmails(limit = 20): Promise<RecentEmail[]> {
  const rows = await db
    .select({
      id: emailLog.id,
      kind: emailLog.kind,
      status: emailLog.status,
      attempts: emailLog.attempts,
      errorCode: emailLog.errorCode,
      error: emailLog.error,
      providerMessageId: emailLog.providerMessageId,
      delivery: emailLog.delivery,
      deliveryDetail: emailLog.deliveryDetail,
      createdAt: emailLog.createdAt,
    })
    .from(emailLog)
    .where(ne(emailLog.provider, "teste"))
    .orderBy(desc(emailLog.createdAt), desc(emailLog.id))
    .limit(limit);
  return rows.map(({ providerMessageId, ...r }) => ({ ...r, hasProviderId: Boolean(providerMessageId) }));
}
