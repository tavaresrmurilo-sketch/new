import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { appSecret } from "@/lib/env";

/** Token aleatório (base64url) para sessões, links de compartilhamento e estado OAuth. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Hash com chave (HMAC-SHA256) — o banco guarda só o hash, nunca o token em si. */
export function hashToken(token: string): string {
  return createHmac("sha256", appSecret()).update(token).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function encryptionKey(): Buffer {
  return createHash("sha256").update(`p27:enc:v1:${appSecret()}`).digest();
}

/** AES-256-GCM. Formato: v1.<iv>.<tag>.<dados> em base64url. */
export function encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decrypt(payload: string): string {
  const [version, iv, tag, data] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Formato de dado cifrado inválido");
  // Sem o tamanho fixo, o Node aceitaria um selo de integridade encurtado (4 bytes), mais fácil de adivinhar.
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
