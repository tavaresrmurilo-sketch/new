"use server";

import { and, eq, sql } from "drizzle-orm";
import { done, revalidateApp, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { getLegacyItems } from "@/lib/data/legacy";
import { db } from "@/lib/db";
import { habits, profiles, workoutPlans } from "@/lib/db/schema";
import { LEGACY_HABITS } from "@/lib/legacy-content";

/** Troca os conteúdos antigos pelos equivalentes universais. Os registros (histórico) ficam. */
export async function applyLegacyUpdates(): Promise<ActionResult> {
  const { user, profile } = await getActionContext();
  const items = await getLegacyItems(user.id, profile, true);
  for (const item of items) {
    if (item.kind === "habito") {
      await db
        .update(habits)
        .set({ name: item.to, icon: LEGACY_HABITS[item.from]?.icon ?? "check" })
        .where(and(eq(habits.id, item.id), eq(habits.userId, user.id)));
    } else if (item.kind === "ficha") {
      await db.update(workoutPlans).set({ focus: item.to, updatedAt: new Date() }).where(and(eq(workoutPlans.id, item.id), eq(workoutPlans.userId, user.id)));
    } else {
      await db.update(profiles).set({ returnLabel: item.to, updatedAt: new Date() }).where(eq(profiles.userId, user.id));
    }
  }
  revalidateApp();
  return done(items.length === 1 ? "Item atualizado. O histórico foi mantido." : `${items.length} itens atualizados. O histórico foi mantido.`);
}

/** Mantém tudo como está e não mostra mais a sugestão. */
export async function keepLegacyContent(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await db
    .update(profiles)
    .set({ uiPrefs: sql`${profiles.uiPrefs} || ${JSON.stringify({ legacyKeptAt: new Date().toISOString() })}::jsonb` })
    .where(eq(profiles.userId, user.id));
  revalidateApp();
  return done("Tudo mantido como está.");
}
