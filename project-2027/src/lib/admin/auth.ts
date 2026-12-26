import "server-only";
import { count, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { getSession, type SessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { logRefusedAccess } from "./audit";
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

export type AdminCheck = { ok: true; admin: AdminSession } | { ok: false; reason: "sem_sessao" | "sem_permissao" | "verificar" | "configurar" | "confirmar" };

/** A mesma checagem de `requireAdmin`, sem redirecionar: para rotas que respondem com um status. */
export async function checkAdmin(options: Pick<AdminOptions, "mfa" | "recente"> = {}): Promise<AdminCheck> {
  const session = await getSession();
  if (!session) return { ok: false, reason: "sem_sessao" };
  const [row] = await db.select({ role: users.role, suspendedAt: users.suspendedAt }).from(users).where(eq(users.id, session.user.id)).limit(1);
  if (!row || row.role !== "admin" || row.suspendedAt) {
    await logRefusedAccess(session.user.id);
    return { ok: false, reason: "sem_permissao" };
  }
  const security = await adminSecurity(session.user.id, session.sessionId);
  const { mfa = "exigida", recente = false } = options;
  if (mfa !== "pendente") {
    if (!security.verified) return { ok: false, reason: "verificar" };
    if (mfa === "exigida" && security.gate === "configurar") return { ok: false, reason: "configurar" };
    if (recente && !security.recent) return { ok: false, reason: "confirmar" };
  }
  return { ok: true, admin: { ...session.user, role: "admin", sessionId: session.sessionId, security } };
}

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
  const check = await checkAdmin(options);
  if (check.ok) return check.admin;
  if (check.reason === "sem_sessao") redirect("/entrar?next=/admin");
  if (check.reason === "sem_permissao") notFound();
  if (check.reason === "configurar") redirect("/admin/seguranca");
  redirect(verifyUrl(options.voltar, check.reason === "confirmar"));
}

/**
 * A mesma exigência de `requireAdmin` com `recente`, para telas em que sair no meio faria a pessoa
 * perder o que digitou: quando esta sessão já foi verificada e só falta confirmar de novo que é a
 * pessoa, devolve null, e a própria tela pede a confirmação. Nada é liberado antes disso; sessão sem
 * verificação, conta comum e quem não entrou têm a resposta de sempre.
 */
export async function adminOrConfirm(voltar: string): Promise<AdminSession | null> {
  const check = await checkAdmin({ recente: true });
  if (check.ok) return check.admin;
  return check.reason === "confirmar" ? null : requireAdmin({ recente: true, voltar });
}

export async function isAdmin(userId: string): Promise<boolean> {
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.role === "admin";
}

export async function adminCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(eq(users.role, "admin"));
  return row?.n ?? 0;
}
