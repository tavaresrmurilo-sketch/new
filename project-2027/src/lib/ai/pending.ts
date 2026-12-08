import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { aiPendingActions, events, restDays, tasks, type AssistantActionView, type MealSlot, type Profile } from "@/lib/db/schema";
import { addToPantry, addToShopping, planMealFor } from "@/lib/nutrition/service";

/**
 * Ações propostas pelo assistente. Nada é gravado nas tabelas do atleta até ele confirmar.
 * O payload é validado de novo na execução (pode ter passado tempo desde a proposta).
 */

export const ACTION_TTL_MS = 24 * 60 * 60 * 1000;

const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const PAYLOADS = {
  tarefa: z.object({
    title: z.string().min(2).max(160),
    dueDate: zDate.nullable(),
    dueTime: zTime.nullable(),
    priority: z.number().int().min(1).max(3),
    category: z.string().max(30),
    notes: z.string().max(2000).nullable(),
  }),
  compromisso: z.object({
    title: z.string().min(2).max(120),
    date: zDate,
    startTime: zTime.nullable(),
    endTime: zTime.nullable(),
    category: z.string().max(30),
    location: z.string().max(160).nullable(),
    notes: z.string().max(2000).nullable(),
  }),
  refeicao: z.object({
    date: zDate,
    slot: z.string(),
    recipeId: z.string().uuid().nullable(),
    title: z.string().max(120).nullable(),
    notes: z.string().max(500).nullable(),
  }),
  compras: z.object({ items: z.array(z.object({ name: z.string().min(1).max(60), quantity: z.string().max(40).nullable() })).min(1).max(30) }),
  geladeira: z.object({ items: z.array(z.string().min(1).max(60)).min(1).max(30) }),
  descanso: z.object({ date: zDate, type: z.enum(["total", "ativo"]), notes: z.string().max(300).nullable() }),
} as const;

export type ActionType = keyof typeof PAYLOADS;
export type ActionPayload<T extends ActionType> = z.infer<(typeof PAYLOADS)[T]>;

export async function createPendingAction<T extends ActionType>(
  userId: string,
  conversationId: string | null,
  type: T,
  payload: ActionPayload<T>,
  summary: string,
  items?: string[],
): Promise<AssistantActionView> {
  const [row] = await db
    .insert(aiPendingActions)
    .values({ userId, conversationId, type, payload: payload as Record<string, unknown>, summary: summary.slice(0, 300) })
    .returning({ id: aiPendingActions.id });
  return { id: row.id, type, summary, status: "pendente", ...(items?.length ? { items: items.slice(0, 30) } : {}) };
}

async function execute(userId: string, profile: Profile, type: string, payload: unknown): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  switch (type) {
    case "tarefa": {
      const p = PAYLOADS.tarefa.parse(payload);
      await db.insert(tasks).values({ userId, title: p.title, dueDate: p.dueDate, dueTime: p.dueDate ? p.dueTime : null, priority: p.priority, category: p.category, notes: p.notes, createdBy: "assistente" });
      return { ok: true, message: `Tarefa “${p.title}” criada.` };
    }
    case "compromisso": {
      const p = PAYLOADS.compromisso.parse(payload);
      await db.insert(events).values({
        userId,
        title: p.title,
        date: p.date,
        startTime: p.startTime,
        endTime: p.startTime ? p.endTime : null,
        allDay: !p.startTime,
        category: p.category,
        location: p.location,
        notes: p.notes,
        createdBy: "assistente",
      });
      return { ok: true, message: `Compromisso “${p.title}” adicionado à agenda.` };
    }
    case "refeicao": {
      const p = PAYLOADS.refeicao.parse(payload);
      const result = await planMealFor(userId, profile, { date: p.date, slot: p.slot as MealSlot, recipeId: p.recipeId, title: p.title, notes: p.notes, createdBy: "assistente" });
      return result.ok ? { ok: true, message: `“${result.title}” planejado.` } : { ok: false, error: result.error };
    }
    case "compras": {
      const p = PAYLOADS.compras.parse(payload);
      const added = await addToShopping(userId, p.items.map((i) => ({ name: i.name, quantity: i.quantity, sourceLabel: "Assistente" })));
      return { ok: true, message: added > 0 ? `${added} ${added === 1 ? "item adicionado" : "itens adicionados"} à lista de compras.` : "Os itens já estavam na lista." };
    }
    case "geladeira": {
      const p = PAYLOADS.geladeira.parse(payload);
      const added = await addToPantry(userId, p.items);
      return { ok: true, message: added > 0 ? `${added} ${added === 1 ? "item adicionado" : "itens adicionados"} à geladeira/armário.` : "Os itens já estavam cadastrados." };
    }
    case "descanso": {
      const p = PAYLOADS.descanso.parse(payload);
      await db
        .insert(restDays)
        .values({ userId, date: p.date, type: p.type, notes: p.notes })
        .onConflictDoUpdate({ target: [restDays.userId, restDays.date], set: { type: p.type, notes: p.notes } });
      return { ok: true, message: "Dia de descanso marcado." };
    }
    default:
      return { ok: false, error: "Tipo de ação desconhecido." };
  }
}

export async function confirmPendingAction(userId: string, profile: Profile, id: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const [action] = await db
    .select()
    .from(aiPendingActions)
    .where(and(eq(aiPendingActions.id, id), eq(aiPendingActions.userId, userId)))
    .limit(1);
  if (!action) return { ok: false, error: "Ação não encontrada." };
  if (action.status !== "pendente") return { ok: false, error: action.status === "confirmada" ? "Essa ação já foi confirmada." : "Essa ação não está mais disponível." };
  if (Date.now() - action.createdAt.getTime() > ACTION_TTL_MS) {
    await db.update(aiPendingActions).set({ status: "expirada", resolvedAt: new Date() }).where(eq(aiPendingActions.id, id));
    return { ok: false, error: "A proposta expirou. Peça de novo ao assistente." };
  }
  // Marca antes de executar para evitar execução dupla (dois toques rápidos).
  const claimed = await db
    .update(aiPendingActions)
    .set({ status: "executando" })
    .where(and(eq(aiPendingActions.id, id), eq(aiPendingActions.status, "pendente")))
    .returning({ id: aiPendingActions.id });
  if (claimed.length === 0) return { ok: false, error: "Essa ação já está sendo processada." };
  try {
    const result = await execute(userId, profile, action.type, action.payload);
    await db
      .update(aiPendingActions)
      .set({ status: result.ok ? "confirmada" : "falhou", result: result.ok ? result.message : result.error, resolvedAt: new Date() })
      .where(eq(aiPendingActions.id, id));
    return result;
  } catch {
    await db.update(aiPendingActions).set({ status: "falhou", result: "Dados inválidos.", resolvedAt: new Date() }).where(eq(aiPendingActions.id, id));
    return { ok: false, error: "Não foi possível executar essa ação." };
  }
}

export async function cancelPendingAction(userId: string, id: string): Promise<boolean> {
  const updated = await db
    .update(aiPendingActions)
    .set({ status: "cancelada", resolvedAt: new Date() })
    .where(and(eq(aiPendingActions.id, id), eq(aiPendingActions.userId, userId), eq(aiPendingActions.status, "pendente")))
    .returning({ id: aiPendingActions.id });
  return updated.length > 0;
}

/** Situação atual das ações (para exibir o histórico com o status certo). */
export async function getActionStatuses(userId: string, ids: string[]): Promise<Map<string, { status: AssistantActionView["status"]; result: string | null }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: aiPendingActions.id, status: aiPendingActions.status, result: aiPendingActions.result, createdAt: aiPendingActions.createdAt })
    .from(aiPendingActions)
    .where(and(eq(aiPendingActions.userId, userId), inArray(aiPendingActions.id, ids)));
  const map = new Map<string, { status: AssistantActionView["status"]; result: string | null }>();
  for (const r of rows) {
    let status = (r.status === "executando" ? "pendente" : r.status) as AssistantActionView["status"];
    if (status === "pendente" && Date.now() - r.createdAt.getTime() > ACTION_TTL_MS) status = "expirada";
    map.set(r.id, { status, result: r.result });
  }
  return map;
}
