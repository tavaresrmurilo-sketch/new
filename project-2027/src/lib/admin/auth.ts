import "server-only";
import { count, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSession, type SessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { adminSecurity, type AdminSecurity } from "./mfa";

export type AdminUser = SessionUser & { role: "admin" };

export type AdminSession = AdminUser & { sessionId: string; security: AdminSecurity };

type AdminOptions = {
  /**
   * - "exigida" (padrão): sessão verificada e com uma forma de verificação ativa;
   * - "verificada": sessão verificada, mesmo sem nenhuma forma ativa (telas de cadastro);
   * - "pendente": só o papel de administrador (a própria tela de verificação).
   */
  mfa?: "exigida" | "verificada" | "pendente";
  /** Exige verificação feita há poucos minutos (mudar aparelhos, chaves e códigos). */
  recente?: boolean;
  /** Tela para onde voltar depois de se verificar. */
  voltar?: string;
};

const verifyUrl = (voltar: string | undefined, confirmar: boolean) => {
  const params = new URLSearchParams({ ...(confirmar ? { confirmar: "1" } : {}), ...(voltar ? { next: voltar } : {}) }).toString();
  return params ? `/admin/verificar?${params}` : "/admin/verificar";
};

/**
 * Exige um administrador. O papel é lido do banco a cada chamada (nunca do cliente nem de
 * cookie), então tirar o papel de alguém vale na hora. Quem não é admin recebe 404: a área
 * administrativa nem aparece como existente.
 *
 * Também exige a verificação em duas etapas nesta sessão (passkey, aplicativo autenticador ou código
 * de recuperação), renovada a cada MFA_SESSION_HOURS. Ver src/lib/admin/mfa.ts.
 *
 * Chame em TODA página, ação e rota do painel (não só no layout): no Next.js, o layout pode não
 * ser executado de novo numa navegação, e a checagem precisa estar junto dos dados.
 */
export async function requireAdmin(options: AdminOptions = {}): Promise<AdminSession> {
  const session = await getSession();
  if (!session) redirect("/entrar?next=/admin");
  const [row] = await db.select({ role: users.role, suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!row || row.role !== "admin" || row.suspendedAt) notFound();
  const security = await adminSecurity(session.user.id, session.sessionId);
  const { mfa = "exigida", recente = false, voltar } = options;
  if (mfa !== "pendente") {
    if (!security.verified) redirect(verifyUrl(voltar, false));
    if (mfa === "exigida" && security.gate === "configurar") redirect("/admin/seguranca");
    if (recente && !security.recent) redirect(verifyUrl(voltar, true));
  }
  return { ...session.user, role: "admin", sessionId: session.sessionId, security };
}

export async function isAdmin(userId: string): Promise<boolean> {
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.role === "admin";
}

export async function adminCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(eq(users.role, "admin"));
  return row?.n ?? 0;
}
