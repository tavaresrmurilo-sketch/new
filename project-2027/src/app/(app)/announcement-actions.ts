"use server";

import { eq } from "drizzle-orm";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { requireActionUser } from "@/lib/action-quota";
import { db } from "@/lib/db";
import { announcementDismissals, announcements } from "@/lib/db/schema";
import { zUuid } from "@/lib/validation";

/** Dispensa um comunicado para a pessoa logada. */
export async function dismissAnnouncement(id: string): Promise<ActionResult> {
  const user = await requireActionUser();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  const [announcement] = await db.select({ id: announcements.id }).from(announcements).where(eq(announcements.id, parsed.data)).limit(1);
  if (!announcement) return fail("Comunicado não encontrado.");
  await db.insert(announcementDismissals).values({ userId: user.id, announcementId: announcement.id }).onConflictDoNothing();
  revalidateApp();
  return done();
}
