import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { exercises, workoutPlanExercises, workoutPlans } from "@/lib/db/schema";
import { PLAN_TEMPLATES } from "./templates";

/**
 * Cria as fichas sugeridas (A, B e C) para o atleta, distribuídas nos dias de academia.
 * As cargas ficam em branco: devem ser definidas com o instrutor.
 */
export async function importTemplates(userId: string, gymDays: number[], keys?: string[]): Promise<number> {
  const templates = PLAN_TEMPLATES.filter((t) => !keys || keys.includes(t.key));
  const slugs = [...new Set(templates.flatMap((t) => t.items.map((i) => i.slug)))];
  const rows = await db
    .select({ id: exercises.id, slug: exercises.slug })
    .from(exercises)
    .where(and(inArray(exercises.slug, slugs), isNull(exercises.userId)));
  const bySlug = new Map(rows.map((r) => [r.slug, r.id]));
  const existing = await db.select({ sortOrder: workoutPlans.sortOrder }).from(workoutPlans).where(eq(workoutPlans.userId, userId));
  let order = existing.reduce((max, p) => Math.max(max, p.sortOrder), -1) + 1;
  const days = [...gymDays].sort((a, b) => a - b);

  let created = 0;
  for (const [index, template] of templates.entries()) {
    const weekday = days[index] ?? template.weekday;
    const [plan] = await db
      .insert(workoutPlans)
      .values({
        userId,
        name: template.name,
        focus: template.focus,
        notes: template.notes,
        weekdays: [weekday],
        color: template.color,
        isActive: true,
        sortOrder: order++,
      })
      .returning({ id: workoutPlans.id });
    const items = template.items
      .map((item, position) => ({ item, position, exerciseId: bySlug.get(item.slug) }))
      .filter((x): x is typeof x & { exerciseId: string } => Boolean(x.exerciseId))
      .map(({ item, position, exerciseId }) => ({
        planId: plan.id,
        exerciseId,
        position,
        sets: item.sets,
        reps: item.reps,
        restSeconds: item.restSeconds,
        notes: item.notes ?? "",
      }));
    if (items.length > 0) await db.insert(workoutPlanExercises).values(items);
    created++;
  }
  return created;
}
