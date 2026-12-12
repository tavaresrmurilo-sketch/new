import "server-only";
import { and, desc, eq, gt, inArray, isNull, lte, notExists, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { announcementDismissals, announcements } from "@/lib/db/schema";

export const AUDIENCE_LABEL: Record<string, string> = { todos: "Todas as pessoas", free: "Plano Free", premium: "Plano Premium" };

/** Comunicados ativos para a pessoa (público certo, dentro do período e não dispensados). */
export async function activeAnnouncementsFor(userId: string, plan: string, now = new Date()) {
  return db
    .select({ id: announcements.id, title: announcements.title, body: announcements.body, level: announcements.level })
    .from(announcements)
    .where(
      and(
        lte(announcements.startsAt, now),
        or(isNull(announcements.endsAt), gt(announcements.endsAt, now)),
        inArray(announcements.audience, ["todos", plan]),
        notExists(
          db
            .select({ one: announcementDismissals.userId })
            .from(announcementDismissals)
            .where(and(eq(announcementDismissals.announcementId, announcements.id), eq(announcementDismissals.userId, userId))),
        ),
      ),
    )
    .orderBy(desc(announcements.startsAt))
    .limit(3);
}
