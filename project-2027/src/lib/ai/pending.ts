import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import { aiPendingActions, events, exercises, profiles, restDays, tasks, type AssistantActionView, type MealSlot, type Profile } from "@/lib/db/schema";
import { DEFAULT_NOTIFICATION_PREFS } from "@/lib/profile-defaults";
import { PLANS_FULL } from "@/lib/limits";
import { addPlanItemFor, createPlanFor, planItemFrom, planSchema, roomForPlans } from "@/lib/training/plan-mutations";
import { importTemplateSet } from "@/lib/training/service";
import { findTemplateSet } from "@/lib/training/templates";
import { addMemory, deleteMemory, memoryKey, replaceMemory } from "./memory";
import { ALLERGEN_LABEL, DIET_LABEL, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { addToPantry, addToShopping, planMealFor } from "@/lib/nutrition/service";
import { followWorkout } from "@/lib/nutrition/slots";

/**
 * Ações propostas pelo assistente. Nada é gravado nas tabelas da pessoa até ela confirmar.
 * O payload é validado de novo na execução (pode ter passado tempo desde a proposta).
 */

export const ACTION_TTL_MS = 24 * 60 * 60 * 1000;
/** Mesmo limite das listas em Ajustes › Alimentação. */
const MAX_FOODS = 40;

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
    repeat: z.enum(["none", "daily", "weekly", "monthly"]).default("none"),
  }),
  compromisso: z.object({
    title: z.string().min(2).max(120),
    date: zDate,
    startTime: zTime.nullable(),
    endTime: zTime.nullable(),
    category: z.string().max(30),
    location: z.string().max(160).nullable(),
    notes: z.string().max(2000).nullable(),
    repeat: z.enum(["none", "daily", "weekly", "monthly"]).default("none"),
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
  memoria: z.object({ content: z.string().min(3).max(200), replaces: z.string().uuid().nullish() }),
  esquecer: z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }),
  gostos: z.object({
    likes: z.array(z.string().min(2).max(60)).max(10),
    dislikes: z.array(z.string().min(2).max(60)).max(10),
    allergies: z.array(z.enum(Object.keys(ALLERGEN_LABEL) as [Allergen, ...Allergen[]])).max(12),
    diet: z.enum(Object.keys(DIET_LABEL) as [DietaryPattern, ...DietaryPattern[]]).nullable(),
  }),
  ficha: z.object({
    templateSet: z.string().max(60).nullable(),
    plan: z
      .object({
        name: z.string().min(1).max(80),
        focus: z.string().max(160),
        weekdays: z.array(z.number().int().min(0).max(6)).max(7),
        items: z.array(z.object({ slug: z.string().min(1).max(80), sets: z.number().int().min(1).max(12), reps: z.string().min(1).max(20), restSeconds: z.number().int().min(0).max(600) })).min(1).max(15),
      })
      .nullable(),
  }),
  lembretes: z.object({
    changes: z
      .object({
        hydration: z.boolean(),
        hydrationIntervalMin: z.number().int().min(60).max(240),
        stretch: z.boolean(),
        stretchTime: zTime,
        habits: z.boolean(),
        habitsTime: zTime,
        sleep: z.boolean(),
        sleepMinutesBefore: z.number().int().min(0).max(120),
        meals: z.boolean(),
        gym: z.boolean(),
        gymMinutesBefore: z.number().int().min(0).max(180),
        movement: z.boolean(),
        movementTime: zTime,
        quietHours: z.boolean(),
        quietStart: zTime,
        quietEnd: zTime,
        maxPerDay: z.number().int().min(0).max(20),
      })
      .partial()
      .refine((c) => Object.keys(c).length > 0),
  }),
  rotina_treino: z.object({ gymDays: z.array(z.number().int().min(0).max(6)).min(1).max(7), gymTime: zTime, gymDurationMin: z.number().int().min(10).max(240).nullable() }),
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
  const seal = sealFor(userId);
  const [row] = await db
    .insert(aiPendingActions)
    .values({ userId, conversationId, type, payload: seal(payload as Record<string, unknown>), summary: seal(summary.slice(0, 300)) })
    .returning({ id: aiPendingActions.id });
  return { id: row.id, type, summary, status: "pendente", ...(items?.length ? { items: items.slice(0, 30) } : {}) };
}

async function execute(userId: string, profile: Profile, type: string, payload: unknown): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  switch (type) {
    case "tarefa": {
      const p = PAYLOADS.tarefa.parse(payload);
      await db.insert(tasks).values({ userId, title: p.title, dueDate: p.dueDate, dueTime: p.dueDate ? p.dueTime : null, priority: p.priority, category: p.category, notes: p.notes, repeat: p.dueDate ? p.repeat : "none", createdBy: "assistente" });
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
        recurrence: p.repeat,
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
        .values({ userId, date: p.date, type: p.type, notes: sealFor(userId)(p.notes) })
        .onConflictDoUpdate({ target: [restDays.userId, restDays.date], set: { type: p.type, notes: sealFor(userId)(p.notes) } });
      return { ok: true, message: "Dia de descanso marcado." };
    }
    case "memoria": {
      const p = PAYLOADS.memoria.parse(payload);
      const result = p.replaces ? await replaceMemory(userId, p.replaces, p.content) : await addMemory(userId, p.content);
      if (result === "full") return { ok: false, error: "A memória do assistente está cheia. Apague lembranças antigas em Ajustes › Assistente." };
      if (result === "invalid") return { ok: false, error: "Lembrança vazia." };
      return { ok: true, message: result === "duplicate" ? "Essa lembrança já estava guardada." : p.replaces ? "Lembrança atualizada." : "Lembrança guardada. Você pode apagar em Ajustes › Assistente." };
    }
    case "esquecer": {
      const p = PAYLOADS.esquecer.parse(payload);
      let removed = 0;
      for (const id of p.ids) if (await deleteMemory(userId, id)) removed++;
      return { ok: true, message: removed === 0 ? "Isso já não estava mais guardado." : removed === 1 ? "Lembrança apagada." : `${removed} lembranças apagadas.` };
    }
    case "gostos": {
      const p = PAYLOADS.gostos.parse(payload);
      const same = (a: string) => (b: string) => memoryKey(a) === memoryKey(b);
      // Um alimento só fica em uma das listas; as alergias só aumentam por aqui (nunca diminuem).
      const merge = (current: string[], added: string[], opposite: string[]) =>
        [...current.filter((c) => !opposite.some(same(c))), ...added.filter((a) => !current.some(same(a)))].slice(-MAX_FOODS);
      await db
        .update(profiles)
        .set({
          likes: merge(profile.likes, p.likes, p.dislikes),
          dislikes: merge(profile.dislikes, p.dislikes, p.likes),
          allergies: [...new Set([...profile.allergies, ...p.allergies])],
          ...(p.diet ? { dietaryPattern: p.diet } : {}),
          updatedAt: new Date(),
        })
        .where(eq(profiles.userId, userId));
      return { ok: true, message: "Alimentação atualizada. As próximas sugestões já respeitam isso." };
    }
    case "ficha": {
      const p = PAYLOADS.ficha.parse(payload);
      if (!(await roomForPlans(userId))) return { ok: false, error: PLANS_FULL };
      if (p.templateSet) {
        const set = findTemplateSet(p.templateSet);
        if (!set) return { ok: false, error: "Plano pronto não encontrado." };
        const count = await importTemplateSet(userId, set, profile.gymDays);
        return { ok: true, message: `${count} ${count === 1 ? "ficha criada" : "fichas criadas"} (${set.name}).` };
      }
      if (!p.plan) return { ok: false, error: "Ficha vazia." };
      const library = await db
        .select({ id: exercises.id, slug: exercises.slug })
        .from(exercises)
        .where(and(isNull(exercises.userId), isNull(exercises.archivedAt), inArray(exercises.slug, p.plan.items.map((i) => i.slug))));
      const bySlug = new Map(library.map((e) => [e.slug, e.id]));
      const items = p.plan.items.filter((i) => bySlug.has(i.slug));
      if (items.length === 0) return { ok: false, error: "Nenhum exercício da ficha foi encontrado na biblioteca." };
      const actor = { kind: "atleta" as const, name: null };
      const plan = planSchema.parse({ name: p.plan.name, focus: p.plan.focus, notes: "Criada com o assistente. Ajuste cargas e volumes ao seu ritmo.", weekdays: p.plan.weekdays });
      const planId = await createPlanFor(userId, actor, plan);
      let added = 0;
      for (const item of items) {
        const data = planItemFrom({ sets: item.sets, reps: item.reps, restSeconds: item.restSeconds });
        if (data.ok && (await addPlanItemFor(userId, actor, planId, bySlug.get(item.slug)!, data.data)) === "ok") added++;
      }
      return { ok: true, message: `Ficha “${plan.name}” criada com ${added} ${added === 1 ? "exercício" : "exercícios"}.` };
    }
    case "lembretes": {
      const p = PAYLOADS.lembretes.parse(payload);
      const [row] = await db.select({ prefs: profiles.notificationPrefs }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
      const next = { ...DEFAULT_NOTIFICATION_PREFS, ...(row?.prefs ?? {}), ...p.changes };
      if (next.quietHours && next.quietStart === next.quietEnd) return { ok: false, error: "O horário silencioso precisa ter início e fim diferentes." };
      await db.update(profiles).set({ notificationPrefs: next, updatedAt: new Date() }).where(eq(profiles.userId, userId));
      return { ok: true, message: "Lembretes atualizados." };
    }
    case "rotina_treino": {
      const p = PAYLOADS.rotina_treino.parse(payload);
      const [now] = await db.select({ mealTimes: profiles.mealTimes, gymTime: profiles.gymTime, gymDurationMin: profiles.gymDurationMin }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
      if (!now) return { ok: false, error: "Conclua primeiro a configuração inicial." };
      const gymDurationMin = p.gymDurationMin ?? now.gymDurationMin;
      await db
        .update(profiles)
        .set({ gymDays: [...new Set(p.gymDays)].sort((a, b) => a - b), gymTime: p.gymTime, gymDurationMin, mealTimes: followWorkout(now.mealTimes, now, { gymTime: p.gymTime, gymDurationMin }), updatedAt: new Date() })
        .where(eq(profiles.userId, userId));
      return { ok: true, message: "Dias e horário de treino atualizados." };
    }
    default:
      return { ok: false, error: "Tipo de ação desconhecido." };
  }
}

export async function confirmPendingAction(userId: string, profile: Profile, id: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const own = and(eq(aiPendingActions.id, id), eq(aiPendingActions.userId, userId));
  const [action] = await db.select().from(aiPendingActions).where(own).limit(1);
  if (!action) return { ok: false, error: "Ação não encontrada." };
  if (action.status !== "pendente") return { ok: false, error: action.status === "confirmada" ? "Essa ação já foi confirmada." : "Essa ação não está mais disponível." };
  if (Date.now() - action.createdAt.getTime() > ACTION_TTL_MS) {
    await db.update(aiPendingActions).set({ status: "expirada", resolvedAt: new Date() }).where(own);
    return { ok: false, error: "A proposta expirou. Peça de novo ao assistente." };
  }
  // Abre antes de marcar: se o conteúdo não abrir, a proposta continua como estava.
  const payload = action.payload.open(userId);
  const seal = sealFor(userId);
  // Marca antes de executar para evitar execução dupla (dois toques rápidos).
  const claimed = await db
    .update(aiPendingActions)
    .set({ status: "executando" })
    .where(and(own, eq(aiPendingActions.status, "pendente")))
    .returning({ id: aiPendingActions.id });
  if (claimed.length === 0) return { ok: false, error: "Essa ação já está sendo processada." };
  try {
    const result = await execute(userId, profile, action.type, payload);
    await db
      .update(aiPendingActions)
      .set({ status: result.ok ? "confirmada" : "falhou", result: seal(result.ok ? result.message : result.error), resolvedAt: new Date() })
      .where(own);
    return result;
  } catch {
    await db.update(aiPendingActions).set({ status: "falhou", result: seal("Dados inválidos."), resolvedAt: new Date() }).where(own);
    return { ok: false, error: "Não foi possível executar essa ação." };
  }
}

/** Conteúdo de uma proposta ainda aberta (para refazer com outro dia ou horário); null se já resolvida. */
export async function openPendingAction(userId: string, id: string): Promise<{ type: ActionType; payload: unknown; summary: string } | null> {
  const [action] = await db
    .select()
    .from(aiPendingActions)
    .where(and(eq(aiPendingActions.id, id), eq(aiPendingActions.userId, userId), eq(aiPendingActions.status, "pendente")))
    .limit(1);
  if (!action || !(action.type in PAYLOADS) || Date.now() - action.createdAt.getTime() > ACTION_TTL_MS) return null;
  return { type: action.type as ActionType, payload: action.payload.open(userId), summary: action.summary.open(userId) };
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
    map.set(r.id, { status, result: r.result?.open(userId) ?? null });
  }
  return map;
}
