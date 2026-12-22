import "server-only";
import { sql } from "drizzle-orm";
import { utcDay } from "@/lib/activity";
import { db } from "@/lib/db";
import { landingDaily } from "@/lib/db/schema";
import { safeErrorMessage } from "@/lib/safe-log";

export type LandingEvent = "visita" | "cta";

/** Soma uma visita (ou um clique em "Criar conta") no dia (UTC) e na origem. Nunca lança erro. */
export async function recordLandingEvent(event: LandingEvent, source: string, now = new Date()): Promise<void> {
  try {
    await db
      .insert(landingDaily)
      .values({ day: utcDay(now), source, views: event === "visita" ? 1 : 0, ctaClicks: event === "cta" ? 1 : 0 })
      .onConflictDoUpdate({
        target: [landingDaily.day, landingDaily.source],
        set: { views: sql`${landingDaily.views} + excluded.views`, ctaClicks: sql`${landingDaily.ctaClicks} + excluded.cta_clicks` },
      });
  } catch (error) {
    console.error("[landing] falha ao registrar", safeErrorMessage(error));
  }
}
