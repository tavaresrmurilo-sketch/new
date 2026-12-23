import "server-only";
import { sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { apiUsage } from "@/lib/db/schema";
import { safeErrorMessage } from "@/lib/safe-log";

export type UsageService = "ia" | "email" | "push" | "google" | "openfoodfacts" | "banco";

/** Soma consumo de um serviço externo no dia (requisições, tokens, envios). Nunca lança erro. */
export async function recordApiUsage(service: UsageService, metric: string, value = 1, now = new Date()): Promise<void> {
  if (!Number.isFinite(value) || value <= 0) return;
  try {
    await db
      .insert(apiUsage)
      .values({ date: utcDay(now), service, metric, value: Math.round(value) })
      .onConflictDoUpdate({ target: [apiUsage.date, apiUsage.service, apiUsage.metric], set: { value: sql`${apiUsage.value} + ${Math.round(value)}` } });
  } catch (error) {
    console.error("[consumo] falha ao registrar", safeErrorMessage(error));
  }
}
