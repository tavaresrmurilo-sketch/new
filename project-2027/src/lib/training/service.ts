import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { exercises, workoutPlanExercises, workoutPlans } from "@/lib/db/schema";
import { assignWeekdays, TEMPLATE_BY_KEY, type TemplateSet } from "./templates";

/**
 * Cria os planos de um conjunto pronto (ver templates.ts) para a pessoa: os planos da rotação
 * ficam nos dias de treino, os extras (aeróbico, alongamento) ficam sem dia fixo.
 * As cargas ficam em branco: cada pessoa ajusta ao próprio nível.
 */
export async function importTemplateSet(userId: string, set: TemplateSet, trainingDays: number[]): Promise<number> {
  const plan = assignWeekdays(set, trainingDays);
  const templates = plan.map((p) => ({ template: TEMPLATE_BY_KEY.get(p.key), weekdays: p.weekdays })).filter((p) => p.template);
  const slugs = [...new Set(templates.flatMap((t) => t.template!.items.map((i) => i.slug)))];
  const rows = slugs.length
    ? await db
        .select({ id: exercises.id, slug: exercises.slug })
        .from(exercises)
        .where(and(inArray(exercises.slug, slugs), isNull(exercises.userId)))
    : [];
  const bySlug = new Map(rows.map((r) => [r.slug, r.id]));
  const existing = await db.select({ sortOrder: workoutPlans.sortOrder }).from(workoutPlans).where(eq(workoutPlans.userId, userId));
  let order = existing.reduce((max, p) => Math.max(max, p.sortOrder), -1) + 1;

  let created = 0;
  for (const { template, weekdays } of templates) {
    const t = template!;
    const [row] = await db
      .insert(workoutPlans)
      .values({
        userId,
        name: t.name,
        focus: t.focus,
        notes: t.notes,
        weekdays,
        color: t.color,
        isActive: true,
        sortOrder: order++,
      })
      .returning({ id: workoutPlans.id });
    const items = t.items
      .map((item, position) => ({ item, position, exerciseId: bySlug.get(item.slug) }))
      .filter((x): x is typeof x & { exerciseId: string } => Boolean(x.exerciseId))
      .map(({ item, position, exerciseId }) => ({
        planId: row.id,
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
