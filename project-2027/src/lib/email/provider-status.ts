import "server-only";
import { and, asc, eq, gte, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { APP_NAME } from "@/lib/brand";
import { db } from "@/lib/db";
import { emailLog } from "@/lib/db/schema";
import { deliveryFromEvents, isFreeMailbox, type ProviderEvent } from "@/lib/email/delivery-state";
import { classifyBrevoError, classifyNetworkError, EMAIL_FAILURE_HELP, type EmailFailureCode } from "@/lib/email/errors";
import { brevoKeyKind, emailConfig, emailFromVariable } from "@/lib/env";

const BREVO = "https://api.brevo.com/v3";

async function brevoGet(apiKey: string, path: string): Promise<{ ok: true; body: unknown } | { ok: false; code: EmailFailureCode; detail: string }> {
  try {
    const res = await fetch(`${BREVO}${path}`, { headers: { "api-key": apiKey, accept: "application/json" }, signal: AbortSignal.timeout(8_000), cache: "no-store" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const failure = classifyBrevoError(res.status, body);
      return { ok: false, code: failure.code, detail: failure.detail };
    }
    return { ok: true, body };
  } catch (error) {
    const failure = classifyNetworkError(error);
    return { ok: false, code: failure.code, detail: failure.detail };
  }
}

export type ProviderCheck =
  | { configured: false; fromVariable: "EMAIL_FROM" | "EMAIL_FORM" | null; hasKey: boolean }
  | {
      configured: true;
      provider: "brevo" | "resend";
      fromVariable: "EMAIL_FROM" | "EMAIL_FORM" | null;
      fromName: string;
      fromEmail: string;
      senderFreeMailbox: boolean;
      /** Pelo prefixo: chave de API (certa) ou chave SMTP (não serve para a API). */
      keyKind: "api" | "smtp" | "outra" | null;
      /** Chave aceita e IP liberado (a Brevo aplica o bloqueio de IP a todas as rotas da API). */
      connection: { ok: true; plan: string | null; credits: number | null; relayEnabled: boolean | null } | { ok: false; code: EmailFailureCode; help: string; detail: string } | null;
      /** O remetente está cadastrado e validado na Brevo? null quando não deu para conferir. */
      sender: { found: boolean; active: boolean | null } | null;
    };

/**
 * Confere a integração sem enviar nada: chave, bloqueio de IP, plano e remetente. Não devolve
 * dados da conta (nome, endereço, login SMTP) nem a chave.
 */
export async function checkEmailProvider(): Promise<ProviderCheck> {
  const cfg = emailConfig();
  const fromVariable = emailFromVariable();
  if (!cfg) return { configured: false, fromVariable, hasKey: Boolean(process.env.BREVO_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim()) };
  const base = {
    configured: true as const,
    provider: cfg.provider,
    fromVariable,
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
    senderFreeMailbox: isFreeMailbox(cfg.fromEmail),
    keyKind: cfg.provider === "brevo" ? brevoKeyKind() : null,
  };
  if (cfg.provider !== "brevo") return { ...base, connection: null, sender: null };

  const account = await brevoGet(cfg.apiKey, "/account");
  if (!account.ok) {
    return { ...base, connection: { ok: false, code: account.code, help: EMAIL_FAILURE_HELP[account.code], detail: account.detail }, sender: null };
  }
  const a = (account.body ?? {}) as { plan?: { type?: unknown; credits?: unknown }[]; relay?: { enabled?: unknown } };
  const plan = Array.isArray(a.plan) ? a.plan[0] : undefined;
  const connection = {
    ok: true as const,
    plan: typeof plan?.type === "string" ? plan.type : null,
    credits: typeof plan?.credits === "number" ? plan.credits : null,
    relayEnabled: typeof a.relay?.enabled === "boolean" ? a.relay.enabled : null,
  };

  const senders = await brevoGet(cfg.apiKey, "/senders");
  let sender: { found: boolean; active: boolean | null } | null = null;
  if (senders.ok) {
    const list = ((senders.body ?? {}) as { senders?: { email?: unknown; active?: unknown }[] }).senders ?? [];
    const match = list.find((s) => typeof s.email === "string" && s.email.toLowerCase() === cfg.fromEmail.toLowerCase());
    sender = { found: Boolean(match), active: match ? (typeof match.active === "boolean" ? match.active : null) : null };
  }
  return { ...base, connection, sender };
}

/** Resumo de uma linha para o painel e para a rota de diagnóstico. */
export function providerCheckProblems(check: ProviderCheck): string[] {
  if (!check.configured) {
    if (!check.hasKey) return ["Nenhuma chave de provedor configurada (BREVO_API_KEY)."];
    return [check.fromVariable ? "O remetente (EMAIL_FROM) está em formato inválido." : `Falta o remetente: crie a variável EMAIL_FROM (ex.: ${APP_NAME} <seu-email@dominio>).`];
  }
  const out: string[] = [];
  if (check.keyKind === "smtp") out.push("BREVO_API_KEY contém a chave SMTP (começa com xsmtpsib-). Use a chave de API (começa com xkeysib-), criada em SMTP e API → Chaves de API.");
  if (check.connection && !check.connection.ok) out.push(check.connection.help);
  if (check.connection?.ok && check.connection.relayEnabled === false) out.push(EMAIL_FAILURE_HELP.conta_inativa);
  if (check.sender && !check.sender.found) out.push("O remetente não aparece na lista de remetentes da Brevo. Sem domínio autenticado, adicione e valide o endereço em Remetentes.");
  if (check.sender?.found && check.sender.active === false) out.push("O remetente está cadastrado na Brevo, mas ainda não foi validado (confirme pelo código enviado ao endereço).");
  return out;
}

/**
 * A rota de eventos da Brevo aceita no máximo 5 pedidos por minuto e 2 por segundo (documentação
 * "Rate limits"): cada rodada faz até 4 consultas, com intervalo entre elas.
 */
export const DELIVERY_LOOKUPS_PER_RUN = 4;
const LOOKUP_SPACING_MS = 600;

/** Por quanto tempo a resposta de um e-mail é aguardada visita a visita; depois, ela vem quando houver outra visita. */
const WAIT_FOR_DELIVERY_MS = 60 * 60_000;

/**
 * Consulta na Brevo o que aconteceu com os e-mails aceitos nos últimos 3 dias (entregue, devolvido, bloqueado, spam).
 * Roda junto com os lembretes. `waiting`: ainda há o que conferir, e a próxima visita do agendador não deve ser pulada.
 */
export async function syncEmailDeliveries(now = new Date()): Promise<{ checked: number; updated: number; waiting: boolean } | null> {
  const cfg = emailConfig();
  if (!cfg || cfg.provider !== "brevo") return null;
  const pending = await db
    .select({ id: emailLog.id, messageId: emailLog.providerMessageId, createdAt: emailLog.createdAt, checkedAt: emailLog.deliveryCheckedAt })
    .from(emailLog)
    .where(
      and(
        eq(emailLog.status, "enviado"),
        eq(emailLog.provider, "brevo"),
        isNotNull(emailLog.providerMessageId),
        gte(emailLog.createdAt, new Date(now.getTime() - 3 * 86_400_000)),
        lte(emailLog.createdAt, new Date(now.getTime() - 60_000)),
        or(isNull(emailLog.delivery), eq(emailLog.delivery, "adiado")),
        or(isNull(emailLog.deliveryCheckedAt), lt(emailLog.deliveryCheckedAt, new Date(now.getTime() - 10 * 60_000))),
      ),
    )
    // Primeiro os que nunca foram conferidos: um endereço que não responde não segura a fila.
    .orderBy(sql`${emailLog.deliveryCheckedAt} asc nulls first`, asc(emailLog.createdAt))
    .limit(DELIVERY_LOOKUPS_PER_RUN);
  let updated = 0;
  let waiting = pending.length === DELIVERY_LOOKUPS_PER_RUN && pending.at(-1)!.checkedAt === null;
  const recent = (sentAt: Date) => now.getTime() - sentAt.getTime() < WAIT_FOR_DELIVERY_MS;
  for (const [i, row] of pending.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, LOOKUP_SPACING_MS));
    const query = new URLSearchParams({ messageId: row.messageId!, limit: "50", sort: "desc" });
    const res = await brevoGet(cfg.apiKey, `/smtp/statistics/events?${query.toString()}`);
    if (!res.ok) {
      // Chave sem acesso às estatísticas ou instabilidade: tenta de novo na próxima rodada.
      console.warn("[email] status de entrega indisponível", res.code);
      waiting ||= recent(row.createdAt);
      break;
    }
    const events = ((res.body ?? {}) as { events?: ProviderEvent[] }).events ?? [];
    const state = deliveryFromEvents(events);
    await db
      .update(emailLog)
      .set({ deliveryCheckedAt: now, ...(state ? { delivery: state.state, deliveryDetail: state.detail } : {}) })
      .where(eq(emailLog.id, row.id));
    if (state) updated++;
    if (!state || state.state === "adiado") waiting ||= recent(row.createdAt);
  }
  return { checked: pending.length, updated, waiting };
}
