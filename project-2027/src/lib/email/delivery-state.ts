import { sanitizeProviderMessage } from "@/lib/email/errors";

/**
 * Situação da entrega de um e-mail a partir dos eventos que a Brevo registra para ele
 * (requests, delivered, opened, softBounces, hardBounces, blocked, spam...). Função pura.
 */
export type DeliveryState = "entregue" | "adiado" | "falhou" | "spam";

export type ProviderEvent = { event?: unknown; reason?: unknown; date?: unknown };

export const DELIVERY_LABEL: Record<DeliveryState, string> = {
  entregue: "Entregue",
  adiado: "Adiado (nova tentativa do provedor)",
  falhou: "Não entregue",
  spam: "Marcado como spam",
};

function kindOf(event: unknown): DeliveryState | null {
  const name = typeof event === "string" ? event.toLowerCase().replace(/[^a-z]/g, "") : "";
  if (/^(hardbounce|invalid|blocked|error)/.test(name)) return "falhou";
  if (/^(spam|complaint)/.test(name)) return "spam";
  if (/^(delivered|opened|uniqueopened|open|click|loadedbyproxy|proxyopen|firstopening)/.test(name)) return "entregue";
  if (/^(softbounce|deferred|bounce)/.test(name)) return "adiado";
  return null;
}

const PRIORITY: DeliveryState[] = ["falhou", "spam", "entregue", "adiado"];

/** O evento mais forte decide: falha definitiva > spam > entregue > adiado. Sem eventos úteis: null. */
export function deliveryFromEvents(events: ProviderEvent[]): { state: DeliveryState; detail: string | null } | null {
  let best: { state: DeliveryState; detail: string | null } | null = null;
  for (const e of events) {
    const state = kindOf(e.event);
    if (!state) continue;
    if (best && PRIORITY.indexOf(state) >= PRIORITY.indexOf(best.state)) continue;
    const reason = typeof e.reason === "string" && e.reason.trim() ? sanitizeProviderMessage(e.reason) : null;
    best = { state, detail: state === "entregue" ? null : reason };
  }
  return best;
}

/** Endereços de provedores gratuitos: a Brevo pode reescrever o remetente (regras DMARC de Gmail e Yahoo). */
const FREE_MAILBOX = new Set([
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "hotmail.com.br",
  "outlook.com",
  "outlook.com.br",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.com.br",
  "icloud.com",
  "me.com",
  "bol.com.br",
  "uol.com.br",
  "terra.com.br",
  "proton.me",
  "protonmail.com",
]);

export function isFreeMailbox(email: string): boolean {
  return FREE_MAILBOX.has(email.toLowerCase().split("@")[1] ?? "");
}
