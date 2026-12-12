"use server";

import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { announcementDismissals } from "@/lib/db/schema";
import { zUuid } from "@/lib/validation";

/** Dispensa um comunicado para a pessoa logada. */
export async function dismissAnnouncement(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.insert(announcementDismissals).values({ userId: user.id, announcementId: parsed.data }).onConflictDoNothing();
  revalidateApp();
  return done();
}
