import "server-only";
import { cookies } from "next/headers";
import { decrypt, encrypt } from "@/lib/crypto";

/**
 * Cookie cifrado (1 hora) de quem acertou a senha de uma conta ainda sem o e-mail confirmado: o link
 * aberto neste navegador confirma a conta mantendo a senha (ver email-proof.ts).
 */
export const PENDING_EMAIL_COOKIE = "p27_pending_email";

export async function rememberPendingEmail(email: string): Promise<void> {
  const jar = await cookies();
  jar.set(PENDING_EMAIL_COOKIE, encrypt(JSON.stringify({ email, exp: Date.now() + 3_600_000 })), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 3600,
  });
}

export async function readPendingEmail(): Promise<string | null> {
  const value = (await cookies()).get(PENDING_EMAIL_COOKIE)?.value;
  if (!value || value.length > 1000) return null;
  try {
    const data = JSON.parse(decrypt(value)) as { email?: string; exp?: number };
    return data.email && typeof data.exp === "number" && data.exp > Date.now() ? data.email : null;
  } catch {
    return null;
  }
}

export async function forgetPendingEmail(): Promise<void> {
  (await cookies()).delete(PENDING_EMAIL_COOKIE);
}

/** "joao.silva@gmail.com" → "jo•••@gmail.com" (mostra o suficiente para a pessoa reconhecer). */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}•••@${domain}`;
}
