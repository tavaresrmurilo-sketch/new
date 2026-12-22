"use server";

import { and, eq } from "drizzle-orm";
import { done, fail, parse, revalidateApp, type ActionResult } from "@/lib/actions";
import { clearMemories, deleteMemory } from "@/lib/ai/memory";
import { cancelPendingAction, confirmPendingAction } from "@/lib/ai/pending";
import { getActionContext } from "@/lib/context";
import { db } from "@/lib/db";
import { aiConversations } from "@/lib/db/schema";
import { zUuid } from "@/lib/validation";

export async function confirmAssistantAction(id: string): Promise<ActionResult<{ status: string; result?: string }>> {
  const { user, profile } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  const result = await confirmPendingAction(user.id, profile, parsed.data);
  if (!result.ok) return fail(result.error);
  revalidateApp();
  return done(result.message, { status: "confirmada", result: result.message });
}

export async function cancelAssistantAction(id: string): Promise<ActionResult<{ status: string }>> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  const ok = await cancelPendingAction(user.id, parsed.data);
  if (!ok) return fail("Esta proposta já foi resolvida ou expirou.");
  return done("Proposta cancelada.", { status: "cancelada" });
}

export async function deleteConversation(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  await db.delete(aiConversations).where(and(eq(aiConversations.id, parsed.data), eq(aiConversations.userId, user.id)));
  revalidateApp();
  return done("Conversa excluída.");
}

export async function clearAssistantHistory(): Promise<ActionResult> {
  const { user } = await getActionContext();
  await db.delete(aiConversations).where(eq(aiConversations.userId, user.id));
  revalidateApp();
  return done("Histórico do assistente apagado.");
}

export async function deleteAssistantMemory(id: string): Promise<ActionResult> {
  const { user } = await getActionContext();
  const parsed = parse(zUuid, id);
  if (!parsed.ok) return fail(parsed.error);
  if (!(await deleteMemory(user.id, parsed.data))) return fail("Lembrança não encontrada.");
  revalidateApp();
  return done("Lembrança apagada.");
}

export async function clearAssistantMemories(): Promise<ActionResult> {
  const { user } = await getActionContext();
  const removed = await clearMemories(user.id);
  revalidateApp();
  return done(removed > 0 ? "Memória do assistente apagada." : "Não havia lembranças guardadas.");
}
