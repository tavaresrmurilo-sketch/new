import "server-only";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  competitionResults,
  competitions,
  diveScores,
  goals,
  journalEntries,
  personalRecords,
  qualifyingStandards,
  type Competition,
  type CompetitionResult,
} from "@/lib/db/schema";

export type CompetitionView = Competition & { results: CompetitionResult[] };

export async function getCompetitions(userId: string): Promise<CompetitionView[]> {
  const list = await db.select().from(competitions).where(eq(competitions.userId, userId)).orderBy(desc(competitions.startDate));
  if (list.length === 0) return [];
  const results = await db
    .select()
    .from(competitionResults)
    .where(inArray(competitionResults.competitionId, list.map((c) => c.id)))
    .orderBy(asc(competitionResults.createdAt));
  return list.map((c) => ({ ...c, results: results.filter((r) => r.competitionId === c.id) }));
}

export async function getCompetition(userId: string, id: string): Promise<CompetitionView | null> {
  const [comp] = await db
    .select()
    .from(competitions)
    .where(and(eq(competitions.id, id), eq(competitions.userId, userId)))
    .limit(1);
  if (!comp) return null;
  const results = await db.select().from(competitionResults).where(eq(competitionResults.competitionId, comp.id)).orderBy(asc(competitionResults.createdAt));
  return { ...comp, results };
}

export function medalCounts(list: CompetitionView[]): { ouro: number; prata: number; bronze: number } {
  const counts = { ouro: 0, prata: 0, bronze: 0 };
  for (const c of list) for (const r of c.results) if (r.medal === "ouro" || r.medal === "prata" || r.medal === "bronze") counts[r.medal]++;
  return counts;
}

export async function getDiveScores(userId: string, start?: string, end?: string) {
  return db
    .select()
    .from(diveScores)
    .where(
      and(
        eq(diveScores.userId, userId),
        start ? gte(diveScores.date, start) : undefined,
        end ? lte(diveScores.date, end) : undefined,
      ),
    )
    .orderBy(desc(diveScores.date), desc(diveScores.createdAt));
}

export async function getPersonalRecords(userId: string) {
  return db.select().from(personalRecords).where(eq(personalRecords.userId, userId)).orderBy(asc(personalRecords.name), desc(personalRecords.date));
}

export async function getGoals(userId: string) {
  return db.select().from(goals).where(eq(goals.userId, userId)).orderBy(asc(goals.status), asc(goals.targetDate), desc(goals.createdAt));
}

export async function getStandards(userId: string) {
  return db
    .select()
    .from(qualifyingStandards)
    .where(eq(qualifyingStandards.userId, userId))
    .orderBy(asc(qualifyingStandards.deadline), asc(qualifyingStandards.competition));
}

export async function getJournal(userId: string, limit = 100) {
  return db.select().from(journalEntries).where(eq(journalEntries.userId, userId)).orderBy(desc(journalEntries.date), desc(journalEntries.createdAt)).limit(limit);
}

export async function getJournalBetween(userId: string, start: string, end: string) {
  return db
    .select()
    .from(journalEntries)
    .where(and(eq(journalEntries.userId, userId), gte(journalEntries.date, start), lte(journalEntries.date, end)))
    .orderBy(asc(journalEntries.date));
}

/** Melhor nota total de competição por prova (base para comparar com os índices). */
export function bestCompetitionTotals(list: CompetitionView[]): Map<string, { total: number; competition: string; date: string }> {
  const best = new Map<string, { total: number; competition: string; date: string }>();
  for (const c of list) {
    for (const r of c.results) {
      if (r.totalScore === null) continue;
      const current = best.get(r.event);
      if (!current || r.totalScore > current.total) best.set(r.event, { total: r.totalScore, competition: c.name, date: c.startDate });
    }
  }
  return best;
}
