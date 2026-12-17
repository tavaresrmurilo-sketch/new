import "server-only";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { appReleases } from "@/lib/db/schema";

/** Commit em execução (Vercel); fora dela, nenhum. */
export function runningCommit(): string | null {
  return process.env.VERCEL_GIT_COMMIT_SHA?.trim() || null;
}

/** Marca a versão em execução como "no ar" na primeira vez que ela é vista (painel e agendadores). */
export async function markRunningRelease(now = new Date()): Promise<void> {
  const sha = runningCommit();
  if (!sha) return;
  await db
    .update(appReleases)
    .set({ liveAt: now })
    .where(and(eq(appReleases.commitSha, sha), isNull(appReleases.liveAt)));
}

export async function listReleases(limit = 30) {
  return db.select().from(appReleases).orderBy(desc(appReleases.builtAt)).limit(limit);
}

export async function setReleaseNotes(id: string, notes: string | null): Promise<boolean> {
  const rows = await db
    .update(appReleases)
    .set({ notes: notes?.trim() ? notes.trim().slice(0, 1000) : null })
    .where(eq(appReleases.id, id))
    .returning({ id: appReleases.id });
  return rows.length > 0;
}

/** Novidades para as pessoas: só versões de produção que foram ao ar e têm notas escritas pela equipe. */
export async function publicNews(limit = 3) {
  return db
    .select({ version: appReleases.version, notes: appReleases.notes, liveAt: appReleases.liveAt })
    .from(appReleases)
    .where(and(eq(appReleases.environment, "production"), isNotNull(appReleases.notes), isNotNull(appReleases.liveAt)))
    .orderBy(desc(appReleases.liveAt))
    .limit(limit);
}
