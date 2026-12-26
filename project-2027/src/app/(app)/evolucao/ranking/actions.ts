"use server";

import { trackFeature } from "@/lib/activity";
import { done, fail, revalidateApp, type ActionResult } from "@/lib/actions";
import { takeSlot } from "@/lib/auth/rate-limit";
import { getActionContext, type AppContext } from "@/lib/context";
import { joinRanking, leaveRanking, rankingNickname, refreshPoints } from "@/lib/data/points";
import { familyGate } from "@/lib/family/service";
import { isEnabled } from "@/lib/flags";

/** Sorteios de apelido por dia: dá para trocar, mas não para ficar sorteando sem parar. */
const DRAWS_PER_DAY = 10;

/** Quem pode participar é conferido aqui, a cada pedido: a tela só mostra o resultado. */
async function gate(ctx: AppContext): Promise<{ ok: true } | { ok: false; error: string }> {
  const allowed = await familyGate(ctx.user.id, "ranking");
  if (!allowed.ok) return allowed;
  if (!(await isEnabled("ranking"))) return fail("O ranking está fechado no momento. Os seus pontos continuam contando.");
  if (!(await takeSlot(`apelido:${ctx.user.id}`, DRAWS_PER_DAY, 24 * 60))) return fail("Você já sorteou muitos apelidos hoje. Tente de novo amanhã.");
  return { ok: true };
}

export async function enterRanking(): Promise<ActionResult> {
  const ctx = await getActionContext();
  const current = await rankingNickname(ctx.user.id);
  if (current) return done(`Você já participa como ${current}.`);
  const allowed = await gate(ctx);
  if (!allowed.ok) return allowed;
  await refreshPoints(ctx.user.id, ctx.profile, ctx.today);
  const nickname = await joinRanking(ctx.user.id);
  await trackFeature(ctx.user.id, "ranking");
  revalidateApp();
  return done(`Pronto! No ranking você é ${nickname}.`);
}

export async function changeNickname(): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!(await rankingNickname(ctx.user.id))) return fail("Você não está no ranking.");
  const allowed = await gate(ctx);
  if (!allowed.ok) return allowed;
  const nickname = await joinRanking(ctx.user.id);
  revalidateApp();
  return done(`Apelido novo: ${nickname}.`);
}

/** Sair vale sempre, na hora, mesmo com o ranking fechado. */
export async function exitRanking(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await leaveRanking(user.id);
  revalidateApp();
  return done("Você saiu do ranking. Os seus pontos continuam aqui, só para você.");
}
