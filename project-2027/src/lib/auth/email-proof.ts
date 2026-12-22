import "server-only";
import { and, eq, inArray, isNull, notExists, sql } from "drizzle-orm";
import { randomToken } from "@/lib/crypto";
import { db } from "@/lib/db";
import { oauthAccounts, profiles, users } from "@/lib/db/schema";
import { hashPassword } from "./password";
import { readPendingEmail } from "./pending-email";
import { endAllSessions, getSession } from "./session";

/**
 * Primeira prova de que alguém controla o e-mail de uma conta (código, Google ou link).
 *
 * Até essa prova, a conta pode ter sido criada por outra pessoa, com um e-mail que não era dela. Quem
 * prova o e-mail sem mostrar que já usava a conta neste navegador não herda nada que alguém possa ter
 * deixado preparado (senha, sessões, Google, responsável):
 * - conta nunca usada: some, e a pessoa faz o próprio cadastro, com os próprios aceites;
 * - conta em uso: os dados ficam e só os acessos antigos são desligados.
 */
export type EmailProof = "confirmado" | "acesso_renovado" | "recomecar";

type Account = { id: string; email: string; emailVerifiedAt: Date | null };

/** Este navegador já provou o acesso à conta: está logado nela ou acertou a senha há menos de 1 hora. */
export async function accountOpenHere(account: Account): Promise<boolean> {
  return (await getSession())?.user.id === account.id || (await readPendingEmail()) === account.email;
}

/** Link de confirmação de uma conta já em uso, aberto num navegador onde ninguém entrou nela. */
export async function confirmationNeedsLogin(account: Account & { verificationRequired: boolean }): Promise<boolean> {
  return !account.emailVerifiedAt && !account.verificationRequired && !(await accountOpenHere(account));
}

export async function proveEmail(account: Account): Promise<EmailProof> {
  if (account.emailVerifiedAt) return "confirmado";
  if (await accountOpenHere(account)) {
    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, account.id));
    return "confirmado";
  }
  if (await discardUnusedSignup(account.id)) return "recomecar";
  const now = new Date();
  await db
    .update(users)
    .set({ emailVerifiedAt: now, passwordHash: await hashPassword(randomToken(32)), passwordSet: false, passwordChangedAt: now })
    .where(eq(users.id, account.id));
  await endForeignAccess(account);
  return "acesso_renovado";
}

/** Cadastro que esperava a confirmação do e-mail e nunca foi usado: ninguém perde dado nenhum. */
export async function discardUnusedSignup(userId: string): Promise<boolean> {
  const gone = await db
    .delete(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.verificationRequired, true),
        isNull(users.emailVerifiedAt),
        notExists(db.select({ one: sql`1` }).from(profiles).where(eq(profiles.userId, users.id))),
      ),
    )
    .returning({ id: users.id });
  return gone.length > 0;
}

/** Encerra todas as sessões e desvincula qualquer Google com e-mail diferente do da conta. */
export async function endForeignAccess(account: { id: string; email: string }): Promise<void> {
  await endAllSessions(account.id);
  // Comparado aqui, e não no banco: lá o e-mail pode estar cifrado.
  const linked = await db.select({ id: oauthAccounts.id, email: oauthAccounts.email }).from(oauthAccounts).where(eq(oauthAccounts.userId, account.id));
  const foreign = linked.filter((l) => l.email !== account.email).map((l) => l.id);
  if (foreign.length > 0) await db.delete(oauthAccounts).where(and(eq(oauthAccounts.userId, account.id), inArray(oauthAccounts.id, foreign)));
}
