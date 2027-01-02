import "server-only";
import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { weekdayOf, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { batchedByRange, batchedPerUser } from "./batch";
import { habitLogs, habits, type Habit } from "@/lib/db/schema";

export type HabitWithLogs = Habit & { doneDates: string[] };

// Várias seções da tela pedem hábitos ao mesmo tempo: uma consulta por ciclo (ver ./batch).
const activeHabits = batchedPerUser((userId: string) =>
  db
    .select()
    .from(habits)
    .where(and(eq(habits.userId, userId), isNull(habits.archivedAt)))
    .orderBy(asc(habits.sortOrder), asc(habits.createdAt)),
);

// Uma linha por hábito, com os dias juntos: uma linha por dia cumprido eram 14 KB a cada abertura da tela Hoje.
const habitLogsByRange = batchedByRange(
  async (userId: string, start: string, end: string) => {
    const rows = await db
      .select({ habitId: habitLogs.habitId, dates: sql<string>`string_agg(to_char(${habitLogs.date}, 'YYYY-MM-DD'), ',' order by ${habitLogs.date})` })
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, userId), gte(habitLogs.date, start), lte(habitLogs.date, end)))
      .groupBy(habitLogs.habitId);
    return rows.flatMap(({ habitId, dates }) => dates.split(",").map((date) => ({ habitId, date })));
  },
  (row) => row.date,
);

export async function getHabitsWithLogs(userId: string, start: string, end: string): Promise<HabitWithLogs[]> {
  const [list, logs] = await Promise.all([activeHabits(userId), habitLogsByRange(userId, start, end)]);
  return list.map((h) => ({ ...h, doneDates: logs.filter((l) => l.habitId === h.id).map((l) => l.date) }));
}

/** Hábitos cumpridos e previstos nos dias-alvo do intervalo. Cada um conta do dia em que foi criado em diante. */
export function habitCompletion(list: HabitWithLogs[], days: string[], timezone: string): { done: number; target: number } {
  let done = 0;
  let target = 0;
  for (const h of list) {
    const since = zonedNow(timezone, h.createdAt).date;
    for (const d of days) {
      if (d < since || !h.targetDays.includes(weekdayOf(d))) continue;
      target++;
      if (h.doneDates.includes(d)) done++;
    }
  }
  return { done, target };
}
