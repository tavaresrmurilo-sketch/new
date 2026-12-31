import { createHmac, randomBytes } from "node:crypto";
import { APP_NAME } from "@/lib/brand";

/**
 * Códigos de uso único por tempo (TOTP, RFC 6238) para a verificação em duas etapas dos
 * administradores: funciona com qualquer aplicativo autenticador gratuito (Google Authenticator,
 * Microsoft Authenticator, Authy, 1Password…). SHA-1, 6 dígitos e 30 s, o padrão que todos aceitam.
 */
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Tolerância de relógio: aceita o intervalo anterior e o seguinte (±30 s). */
export const TOTP_WINDOW = 1;
export const RECOVERY_CODE_COUNT = 10;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(data: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Segredo em base32 inválido");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Segredo novo: 160 bits aleatórios (tamanho recomendado pela RFC 4226), em base32. */
export function newTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpStep(nowMs: number): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

/** HOTP (RFC 4226) do intervalo `step`. */
export function totpAt(secret: string, step: number, digits = TOTP_DIGITS): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary = ((hmac[offset]! & 0x7f) << 24) | (hmac[offset + 1]! << 16) | (hmac[offset + 2]! << 8) | hmac[offset + 3]!;
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/** "123 456", "123-456" → "123456"; qualquer outra coisa → null. */
export function normalizeTotp(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/[\s.-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

/**
 * Confere o código dentro da tolerância de relógio e devolve o intervalo aceito. Intervalos
 * iguais ou anteriores ao último usado são recusados: um código visto (ou interceptado) não
 * pode ser reaproveitado.
 */
export function matchTotp(secret: string, raw: unknown, nowMs: number, lastStep: number | null): number | null {
  const code = normalizeTotp(raw);
  if (!code) return null;
  const current = totpStep(nowMs);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta++) {
    const step = current + delta;
    if (lastStep !== null && step <= lastStep) continue;
    if (constantTimeEqual(totpAt(secret, step), code)) return step;
  }
  return null;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Endereço lido pelo aplicativo autenticador (QR code). */
export function otpauthUri(secret: string, account: string, issuer = APP_NAME): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = new URLSearchParams({ secret, issuer, algorithm: "SHA1", digits: String(TOTP_DIGITS), period: String(TOTP_PERIOD_SECONDS) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** Segredo em grupos de 4 letras, para digitar no aplicativo quando não der para ler o QR code. */
export function formatSecret(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

/** Código de recuperação: 10 caracteres sem letras ambíguas, em dois grupos (ex.: "K7QXM-2RTWP"). */
export function newRecoveryCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(10);
  let code = "";
  for (const byte of bytes) code += alphabet[byte % alphabet.length];
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/** Normaliza o código de recuperação digitado (maiúsculas, sem espaços nem hífen). */
export function normalizeRecoveryCode(raw: unknown): string | null {
  const clean = String(raw ?? "").toUpperCase().replace(/[\s-]/g, "");
  return /^[A-Z0-9]{10}$/.test(clean) ? clean : null;
}
