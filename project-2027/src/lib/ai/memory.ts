import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import { openRows, sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { aiMemories } from "@/lib/db/schema";

/**
 * Memória individual do assistente: frases curtas que a própria pessoa pediu para lembrar
 * ("prefiro treinar de manhã"). Cada conta só vê e usa as suas; nada é gravado sem confirmação, e
 * tudo pode ser apagado em Ajustes › Assistente.
 */
export const MAX_MEMORIES = 30;
export const MAX_MEMORY_LENGTH = 200;

/** Forma comparável de uma lembrança (sem acentos, pontuação nem caixa), para não repetir. */
export const memoryKey = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function cleanMemory(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_MEMORY_LENGTH);
}

export async function getMemories(userId: string) {
  const rows = await db.select().from(aiMemories).where(eq(aiMemories.userId, userId)).orderBy(asc(aiMemories.createdAt)).limit(MAX_MEMORIES);
  return openRows(userId, rows);
}

/** Guarda uma lembrança (sem repetir). "full" quando já há o máximo. */
export async function addMemory(userId: string, text: string): Promise<"ok" | "duplicate" | "full" | "invalid"> {
  const content = cleanMemory(text);
  if (content.length < 3) return "invalid";
  const existing = await getMemories(userId);
  if (existing.some((m) => memoryKey(m.content) === memoryKey(content))) return "duplicate";
  const [row] = await db.select({ n: count() }).from(aiMemories).where(eq(aiMemories.userId, userId));
  if ((row?.n ?? 0) >= MAX_MEMORIES) return "full";
  await db.insert(aiMemories).values({ userId, content: sealFor(userId)(content) });
  return "ok";
}

/** Troca uma lembrança por outra mais atual; se a antiga já não existe, guarda como nova. */
export async function replaceMemory(userId: string, id: string, text: string): Promise<"ok" | "duplicate" | "full" | "invalid"> {
  const content = cleanMemory(text);
  if (content.length < 3) return "invalid";
  const others = (await getMemories(userId)).filter((m) => m.id !== id);
  if (others.some((m) => memoryKey(m.content) === memoryKey(content))) {
    await deleteMemory(userId, id);
    return "ok";
  }
  const updated = await db
    .update(aiMemories)
    .set({ content: sealFor(userId)(content), createdAt: new Date() })
    .where(and(eq(aiMemories.id, id), eq(aiMemories.userId, userId)))
    .returning({ id: aiMemories.id });
  return updated.length > 0 ? "ok" : addMemory(userId, content);
}

export async function deleteMemory(userId: string, id: string): Promise<boolean> {
  const deleted = await db.delete(aiMemories).where(and(eq(aiMemories.id, id), eq(aiMemories.userId, userId))).returning({ id: aiMemories.id });
  return deleted.length > 0;
}

export async function clearMemories(userId: string): Promise<number> {
  const deleted = await db.delete(aiMemories).where(eq(aiMemories.userId, userId)).returning({ id: aiMemories.id });
  return deleted.length;
}
