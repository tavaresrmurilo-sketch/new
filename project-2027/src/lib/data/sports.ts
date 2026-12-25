import "server-only";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { openRows } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { batchedByRange } from "./batch";
import { goals, journalEntries, personalRecords } from "@/lib/db/schema";

/*
 * Evolução pessoal: marcas, metas e diário. (As tabelas de competições, notas e índices de
 * versões anteriores continuam no banco e na exportação, mas não são mais exibidas.)
 */

export async function getPersonalRecords(userId: string) {
  return db.select().from(personalRecords).where(eq(personalRecords.userId, userId)).orderBy(asc(personalRecords.name), desc(personalRecords.date));
}

export async function getGoals(userId: string) {
  return db.select().from(goals).where(eq(goals.userId, userId)).orderBy(asc(goals.status), asc(goals.targetDate), desc(goals.createdAt));
}

export async function getJournal(userId: string, limit = 100) {
  const rows = await db.select().from(journalEntries).where(eq(journalEntries.userId, userId)).orderBy(desc(journalEntries.date), desc(journalEntries.createdAt)).limit(limit);
  return openRows(userId, rows);
}

const journalByRange = batchedByRange(
  async (userId: string, start: string, end: string) =>
    openRows(
      userId,
      await db
        .select()
        .from(journalEntries)
        .where(and(eq(journalEntries.userId, userId), gte(journalEntries.date, start), lte(journalEntries.date, end)))
        .orderBy(asc(journalEntries.date)),
    ),
  (row) => row.date,
);

export async function getJournalBetween(userId: string, start: string, end: string) {
  return journalByRange(userId, start, end);
}
