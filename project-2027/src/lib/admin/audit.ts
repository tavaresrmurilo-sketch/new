import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { adminAuditLog } from "@/lib/db/schema";
import { logError } from "@/lib/errors";
import type { AdminUser } from "./auth";
import { noticeAdmins } from "./notices";

/**
 * Registra uma ação administrativa (sem dados de saúde; só o necessário para auditoria). As que mudam
 * o acesso ao painel também avisam os administradores por e-mail (ver notices.ts).
 */
export async function logAdminAction(admin: Pick<AdminUser, "id" | "email">, action: string, targetUserId: string | null, details: Record<string, unknown> = {}): Promise<void> {
  await db.insert(adminAuditLog).values({ adminId: admin.id, adminEmail: admin.email, action, targetUserId, details });
  await noticeAdmins(admin.id, action);
}

/** Páginas do painel com dados de outras pessoas: abrir uma delas fica registrado. */
export const ADMIN_VIEWS = ["viu_contas", "viu_conta", "viu_solicitacoes", "viu_solicitacao", "viu_indicacoes", "viu_sistema", "viu_auditoria"] as const;
export type AdminView = (typeof ADMIN_VIEWS)[number];
/** Alguém entrou com uma conta sem permissão e tentou abrir o painel. A conta é a de quem tentou. */
export const REFUSED_ACCESS = "acesso_recusado";

/** O mesmo registro (quem, o quê e em qual conta) entra no máximo uma vez por hora. */
async function logOncePerHour(admin: Pick<AdminUser, "id" | "email"> | null, action: string, targetUserId: string | null): Promise<void> {
  const adminId = admin?.id ?? null;
  await db.execute(sql`
    insert into ${adminAuditLog} (admin_id, admin_email, action, target_user_id)
    select ${adminId}::uuid, ${admin?.email ?? null}::text, ${action}::text, ${targetUserId}::uuid
    where not exists (
      select 1 from ${adminAuditLog}
      where ${adminAuditLog.createdAt} > now() - interval '1 hour' and ${adminAuditLog.action} = ${action}
        and ${adminAuditLog.adminId} is not distinct from ${adminId}::uuid and ${adminAuditLog.targetUserId} is not distinct from ${targetUserId}::uuid
    )`);
}

/**
 * Registra a leitura de uma página do painel com dados de outras pessoas. Vem antes de carregar os
 * dados: se o registro falhar, a página não abre.
 */
export function logAdminView(admin: Pick<AdminUser, "id" | "email">, view: AdminView, targetUserId: string | null = null): Promise<void> {
  return logOncePerHour(admin, view, targetUserId);
}

/** Registra a tentativa recusada. Uma falha aqui não muda a resposta: a pessoa continua recebendo 404. */
export async function logRefusedAccess(userId: string): Promise<void> {
  await logOncePerHour(null, REFUSED_ACCESS, userId).catch((error) => logError("painel", error));
}

/** Eventos de segurança do acesso ao painel, com o texto mostrado à pessoa. */
export const SECURITY_EVENTS = {
  verificou_identidade: "Identidade verificada",
  falhou_verificacao: "Tentativa de verificação recusada",
  cadastrou_passkey: "Aparelho autorizado",
  renomeou_passkey: "Aparelho renomeado",
  revogou_passkey: "Aparelho revogado",
  ativou_2fa: "Aplicativo autenticador configurado",
  renovou_autenticador: "Chave do autenticador renovada",
  invalidou_chave_do_autenticador: "Chave do autenticador invalidada",
  gerou_novos_codigos_2fa: "Novos códigos de recuperação",
  usou_codigo_de_recuperacao_2fa: "Código de recuperação usado",
  usou_token_do_servidor: "Token do servidor usado",
  criou_copia_das_chaves: "Cópia cifrada das chaves criada",
  recusou_copia_das_chaves: "Cópia das chaves recusada (token incorreto)",
  conferiu_copia_das_chaves: "Cópia das chaves conferida",
  criou_copia_do_banco: "Cópia cifrada do banco criada",
  conferiu_copia_do_banco: "Cópia do banco conferida",
} as const;

export type SecurityEvent = keyof typeof SECURITY_EVENTS;

export function logSecurityEvent(admin: Pick<AdminUser, "id" | "email">, event: SecurityEvent, details: Record<string, unknown> = {}): Promise<void> {
  return logAdminAction(admin, event, admin.id, details);
}

/** Últimos eventos de segurança da própria conta (tela de dispositivos). */
export async function recentSecurityEvents(adminId: string, limit = 12) {
  return db
    .select({ id: adminAuditLog.id, action: adminAuditLog.action, details: adminAuditLog.details, createdAt: adminAuditLog.createdAt })
    .from(adminAuditLog)
    .where(and(eq(adminAuditLog.adminId, adminId), inArray(adminAuditLog.action, Object.keys(SECURITY_EVENTS))))
    .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
    .limit(limit);
}
