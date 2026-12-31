"use server";

import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { getActionContext } from "@/lib/context";
import { DASHBOARD_IDS, isDashboardCardId } from "@/lib/dashboard";
import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";

const layoutSchema = z.object({ order: z.array(z.string().max(40)).max(40), hidden: z.array(z.string().max(40)).max(40) });

/** Salva quais cartões aparecem na tela Hoje e em que ordem (só da própria conta). */
export async function saveDashboardLayout(order: string[], hidden: string[]): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(layoutSchema, { order, hidden });
  if (!parsed.ok) return fail(parsed.error);
  const dashboardOrder = [...new Set(parsed.data.order.filter(isDashboardCardId))];
  const dashboardHidden = [...new Set(parsed.data.hidden.filter(isDashboardCardId))];
  if (DASHBOARD_IDS.every((id) => dashboardHidden.includes(id))) return fail("Deixe pelo menos um cartão visível.");
  await db
    .update(profiles)
    .set({ uiPrefs: sql`${profiles.uiPrefs} || ${JSON.stringify({ dashboardOrder, dashboardHidden })}::jsonb`, updatedAt: new Date() })
    .where(eq(profiles.userId, user.id));
  revalidateApp();
  return done("Painel atualizado.");
}

/** Volta ao painel padrão (todos os cartões, na ordem original). */
export async function resetDashboardLayout(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await db
    .update(profiles)
    .set({ uiPrefs: sql`${profiles.uiPrefs} - 'dashboardOrder' - 'dashboardHidden'`, updatedAt: new Date() })
    .where(eq(profiles.userId, user.id));
  revalidateApp();
  return done("Painel restaurado.");
}

/** Tira os primeiros passos da tela Hoje (eles continuam em Ajuda). */
export async function hideFirstSteps(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await db
    .update(profiles)
    .set({ uiPrefs: sql`${profiles.uiPrefs} || ${JSON.stringify({ firstStepsHiddenAt: new Date().toISOString() })}::jsonb`, updatedAt: new Date() })
    .where(eq(profiles.userId, user.id));
  revalidateApp();
  return done("Pronto. Os primeiros passos continuam em Ajuda.");
}

/** Fecha o aviso de que o app mudou de nome, em todos os aparelhos da conta. */
export async function closeRenameNotice(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await db
    .update(profiles)
    .set({ uiPrefs: sql`${profiles.uiPrefs} || ${JSON.stringify({ renameSeenAt: new Date().toISOString() })}::jsonb`, updatedAt: new Date() })
    .where(eq(profiles.userId, user.id));
  revalidateApp();
  return done();
}
