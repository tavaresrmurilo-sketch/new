import "server-only";
import { and, eq, gt, isNull, lt, ne, or } from "drizzle-orm";
import { hashToken, randomToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { emailTokens } from "@/lib/db/schema";

/** Para que serve o link: confirmar o e-mail, nova senha, autorização ou painel do responsável. */
export type TokenPurpose = "verificar" | "senha" | "responsavel" | "familia" | "familia_co";

export const TOKEN_TTL_MS: Record<TokenPurpose, number> = {
  verificar: 24 * 3_600_000,
  senha: 3_600_000,
  responsavel: 7 * 24 * 3_600_000,
  familia: 7 * 24 * 3_600_000,
  /** Convite de um responsável já vinculado para o outro responsável (o segundo). */
  familia_co: 7 * 24 * 3_600_000,
};

/**
 * Cria um link novo e devolve o token em claro. Os links anteriores continuam valendo até o novo
 * e-mail sair: se o envio falhar, quem já recebeu um link não fica sem nenhum (ver
 * `retireOtherTokens` e `discardEmailToken`).
 */
export async function issueEmailToken(userId: string, purpose: TokenPurpose, email: string): Promise<{ token: string; id: string }> {
  const token = randomToken(32);
  const [row] = await db
    .insert(emailTokens)
    .values({
      userId,
      purpose,
      email: email.toLowerCase(),
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS[purpose]),
    })
    .returning({ id: emailTokens.id });
  return { token, id: row!.id };
}

/** Depois do envio: os outros links do mesmo tipo e ainda não usados deixam de valer. */
export async function retireOtherTokens(userId: string, purpose: TokenPurpose, keepId: string): Promise<void> {
  await db.delete(emailTokens).where(and(eq(emailTokens.userId, userId), eq(emailTokens.purpose, purpose), isNull(emailTokens.usedAt), ne(emailTokens.id, keepId)));
}

/** O e-mail com este link não saiu: o link é apagado (nunca chegou a ninguém). */
export async function discardEmailToken(id: string): Promise<void> {
  await db.delete(emailTokens).where(eq(emailTokens.id, id));
}

function validToken(token: unknown): token is string {
  return typeof token === "string" && token.length >= 30 && token.length <= 100 && /^[A-Za-z0-9_-]+$/.test(token);
}

/** Lê um link ainda válido sem usá-lo (para mostrar a página antes da confirmação). */
export async function peekEmailToken(token: unknown, purpose: TokenPurpose): Promise<{ userId: string; email: string } | null> {
  if (!validToken(token)) return null;
  const [row] = await db
    .select({ userId: emailTokens.userId, email: emailTokens.email })
    .from(emailTokens)
    .where(and(eq(emailTokens.tokenHash, hashToken(token)), eq(emailTokens.purpose, purpose), isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

/** Usa o link (uma única vez, de forma atômica). */
export async function consumeEmailToken(token: unknown, purpose: TokenPurpose): Promise<{ userId: string; email: string } | null> {
  if (!validToken(token)) return null;
  const [row] = await db
    .update(emailTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(emailTokens.tokenHash, hashToken(token)), eq(emailTokens.purpose, purpose), isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, new Date())))
    .returning({ userId: emailTokens.userId, email: emailTokens.email });
  return row ?? null;
}

/** Limpeza diária: links usados ou vencidos há mais de um dia. */
export async function purgeEmailTokens(now = new Date()): Promise<void> {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  await db.delete(emailTokens).where(or(lt(emailTokens.expiresAt, dayAgo), lt(emailTokens.usedAt, dayAgo)));
}
