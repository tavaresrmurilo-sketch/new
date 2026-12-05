import "server-only";
import { and, asc, eq, gte, isNull, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import { habitLogs, habits, type Habit } from "@/lib/db/schema";

export type HabitWithLogs = Habit & { doneDates: string[] };

export async function getHabitsWithLogs(userId: string, start: string, end: string): Promise<HabitWithLogs[]> {
  const [list, logs] = await Promise.all([
    db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), isNull(habits.archivedAt)))
      .orderBy(asc(habits.sortOrder), asc(habits.createdAt)),
    db
      .select({ habitId: habitLogs.habitId, date: habitLogs.date })
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, userId), gte(habitLogs.date, start), lte(habitLogs.date, end))),
  ]);
  return list.map((h) => ({ ...h, doneDates: logs.filter((l) => l.habitId === h.id).map((l) => l.date) }));
}

/** Percentual de hábitos cumpridos nos dias-alvo do intervalo (null se não havia nenhum alvo). */
export function habitCompletion(list: HabitWithLogs[], days: string[], weekdayOf: (d: string) => number): { done: number; target: number } {
  let done = 0;
  let target = 0;
  for (const h of list) {
    for (const d of days) {
      if (!h.targetDays.includes(weekdayOf(d))) continue;
      target++;
      if (h.doneDates.includes(d)) done++;
    }
  }
  return { done, target };
}
