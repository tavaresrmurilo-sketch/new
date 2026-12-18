import { randomInt } from "node:crypto";

/** Regras puras do código de acesso (testadas sem banco). */

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_ATTEMPTS = 5;
/** Intervalo mínimo entre dois pedidos para o mesmo e-mail. */
export const CODE_RESEND_GAP_MS = 45_000;

/** "123456": só dígitos, sem espaços (aceita "123 456" e "123-456" digitados). */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/[\s.-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}
