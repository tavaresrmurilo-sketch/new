import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { adminAuditLog } from "@/lib/db/schema";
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
