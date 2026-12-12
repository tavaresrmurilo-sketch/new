import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Token do formulário de cadastro: horário de emissão assinado com o segredo do app.
 * Bloqueia envios automáticos que não carregam a página (sem token), que enviam rápido demais
 * (robôs preenchem em milissegundos) ou que reaproveitam um token antigo.
 */
export const FORM_TOKEN_MIN_MS = 3_000;
export const FORM_TOKEN_MAX_MS = 2 * 60 * 60 * 1000;

export type FormTokenCheck = "ok" | "invalid" | "too_fast" | "expired";

function sign(secret: string, purpose: string, issuedAt: string): string {
  return createHmac("sha256", secret).update(`form:${purpose}:${issuedAt}`).digest("base64url");
}

export function issueFormToken(secret: string, purpose: string, now = Date.now()): string {
  const issuedAt = String(now);
  return `${issuedAt}.${sign(secret, purpose, issuedAt)}`;
}

export function checkFormToken(secret: string, purpose: string, token: unknown, now = Date.now()): FormTokenCheck {
  if (typeof token !== "string" || token.length > 200) return "invalid";
  const [issuedAt, signature] = token.split(".");
  if (!issuedAt || !signature || !/^\d{10,16}$/.test(issuedAt)) return "invalid";
  const expected = Buffer.from(sign(secret, purpose, issuedAt));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return "invalid";
  const age = now - Number(issuedAt);
  if (age < 0) return "invalid";
  if (age < FORM_TOKEN_MIN_MS) return "too_fast";
  if (age > FORM_TOKEN_MAX_MS) return "expired";
  return "ok";
}
