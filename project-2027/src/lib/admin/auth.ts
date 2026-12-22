import "server-only";
import { count, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSession, type SessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { adminMfaGate } from "./mfa";

export type AdminUser = SessionUser & { role: "admin" };

/**
 * Exige um administrador. O papel é lido do banco a cada chamada (nunca do cliente nem de
 * cookie), então tirar o papel de alguém vale na hora. Quem não é admin recebe 404: a área
 * administrativa nem aparece como existente.
 *
 * Também exige a verificação em duas etapas (app autenticador) nesta sessão, renovada a cada
 * MFA_SESSION_HOURS: sem ela, vai para a configuração ou para a verificação. Só as telas da própria
 * verificação usam `{ mfa: "pendente" }`.
 *
 * Chame em TODA página, ação e rota do painel (não só no layout): no Next.js, o layout pode não
 * ser executado de novo numa navegação, e a checagem precisa estar junto dos dados.
 */
export async function requireAdmin(options: { mfa?: "exigida" | "pendente" } = {}): Promise<AdminUser & { sessionId: string }> {
  const session = await getSession();
  if (!session) redirect("/entrar?next=/admin");
  const [row] = await db.select({ role: users.role, suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!row || row.role !== "admin" || row.suspendedAt) notFound();
  if (options.mfa !== "pendente") {
    const gate = await adminMfaGate(session.user.id, session.sessionId);
    if (gate === "configurar") redirect("/admin/seguranca");
    if (gate === "verificar") redirect("/admin/verificar");
  }
  return { ...session.user, role: "admin", sessionId: session.sessionId };
}

export async function isAdmin(userId: string): Promise<boolean> {
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.role === "admin";
}

export async function adminCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(eq(users.role, "admin"));
  return row?.n ?? 0;
}
