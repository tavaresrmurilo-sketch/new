import "server-only";
import { count, gte } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { signupCode, signupHourlyLimit, signupMode } from "@/lib/env";

export type RegistrationState = "open" | "code" | "closed";

/**
 * Cadastro aberto ao público por padrão. SIGNUP_MODE permite ao responsável pelo app exigir um
 * código de convite ("convite") ou fechar novos cadastros ("fechado") — por exemplo, durante um
 * ataque de cadastros em massa —, sem mudar código.
 */
export function registrationState(): RegistrationState {
  const mode = signupMode();
  if (mode === "closed") return "closed";
  if (mode === "code") return signupCode() ? "code" : "closed";
  return "open";
}

/** Limite global de contas novas por hora (proteção contra cadastros em massa). */
export async function signupCapReached(now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - 3_600_000);
  const [row] = await db.select({ total: count() }).from(users).where(gte(users.createdAt, since));
  return (row?.total ?? 0) >= signupHourlyLimit();
}
