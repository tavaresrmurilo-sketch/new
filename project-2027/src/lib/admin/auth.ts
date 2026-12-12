import "server-only";
import { count, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSession, type SessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

export type AdminUser = SessionUser & { role: "admin" };

/**
 * Exige um administrador. O papel é lido do banco a cada chamada (nunca do cliente nem de
 * cookie), então tirar o papel de alguém vale na hora. Quem não é admin recebe 404: a área
 * administrativa nem aparece como existente.
 */
export async function requireAdmin(): Promise<AdminUser> {
  const session = await getSession();
  if (!session) redirect("/entrar?next=/admin");
  const [row] = await db.select({ role: users.role, suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!row || row.role !== "admin" || row.suspendedAt) notFound();
  return { ...session.user, role: "admin" };
}

export async function isAdmin(userId: string): Promise<boolean> {
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.role === "admin";
}

export async function adminCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(eq(users.role, "admin"));
  return row?.n ?? 0;
}
