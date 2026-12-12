import "server-only";
import { db } from "@/lib/db";
import { adminAuditLog } from "@/lib/db/schema";
import type { AdminUser } from "./auth";

/** Registra uma ação administrativa (sem dados de saúde; só o necessário para auditoria). */
export async function logAdminAction(admin: Pick<AdminUser, "id" | "email">, action: string, targetUserId: string | null, details: Record<string, unknown> = {}): Promise<void> {
  await db.insert(adminAuditLog).values({ adminId: admin.id, adminEmail: admin.email, action, targetUserId, details });
}
