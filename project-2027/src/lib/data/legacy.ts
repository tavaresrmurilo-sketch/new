import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { habits, workoutPlans, type Profile } from "@/lib/db/schema";
import { LEGACY_HABITS, LEGACY_PLAN_FOCUS, LEGACY_RETURN_LABELS, type LegacyItem } from "@/lib/legacy-content";

/** Conteúdos de versões antigas ainda presentes na conta (vazio se a pessoa escolheu manter). */
export async function getLegacyItems(userId: string, profile: Pick<Profile, "returnLabel" | "uiPrefs">, ignoreKept = false): Promise<LegacyItem[]> {
  if (!ignoreKept && profile.uiPrefs?.legacyKeptAt) return [];
  const [oldHabits, oldPlans] = await Promise.all([
    db
      .select({ id: habits.id, name: habits.name })
      .from(habits)
      .where(and(eq(habits.userId, userId), isNull(habits.archivedAt), inArray(habits.name, Object.keys(LEGACY_HABITS)))),
    db
      .select({ id: workoutPlans.id, name: workoutPlans.name, focus: workoutPlans.focus })
      .from(workoutPlans)
      .where(and(eq(workoutPlans.userId, userId), inArray(workoutPlans.focus, Object.keys(LEGACY_PLAN_FOCUS)))),
  ]);
  const items: LegacyItem[] = [
    ...oldHabits.map((h) => ({ kind: "habito" as const, id: h.id, from: h.name, to: LEGACY_HABITS[h.name]!.name })),
    ...oldPlans.map((p) => ({ kind: "ficha" as const, id: p.id, from: p.focus, to: LEGACY_PLAN_FOCUS[p.focus]!, planName: p.name })),
  ];
  const label = profile.returnLabel ?? "";
  if (LEGACY_RETURN_LABELS[label]) items.push({ kind: "marco", from: label, to: LEGACY_RETURN_LABELS[label]! });
  return items;
}
