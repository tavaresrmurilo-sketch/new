import { asc, eq, sql } from "drizzle-orm";
import { sealFor } from "@/lib/data-crypto";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { hashShareToken, newShareToken } from "@/lib/share-links";
import { today, type TestUser } from "./helpers";

/** Textos que só a dona da conta de `seed()` pode ver. */
export const PRIVATE_TEXTS = [
  "Tarefa privada",
  "Consulta médica",
  "Exercício próprio",
  "Receita secreta",
  "Anotação íntima",
  "Conversa privada",
  "Pergunta pessoal",
  "Assunto reservado",
  "Mensagem reservada",
  "Memória reservada",
  "Aviso reservado",
];

/** Cria dados em todas as áreas para a conta (direto no banco). */
export async function seed(user: Pick<TestUser, "id">, out: Record<string, string>): Promise<string> {
  const d = today();
  const uid = user.id;
  const [libExercise] = await db.select().from(t.exercises).where(eq(t.exercises.slug, "agachamento-goblet"));
  out.libExercise = libExercise!.id;
  out.libExercise2 = (await db.select().from(t.exercises).where(eq(t.exercises.slug, "agachamento-peso-corporal")))[0]!.id;
  out.task = (await db.insert(t.tasks).values({ userId: uid, title: "Tarefa privada", dueDate: d }).returning())[0]!.id;
  out.event = (await db.insert(t.events).values({ userId: uid, title: "Consulta médica", date: d, startTime: "10:00" }).returning())[0]!.id;
  const [habit] = await db.select().from(t.habits).where(eq(t.habits.userId, uid)).limit(1);
  out.habit = habit!.id;
  await db.insert(t.habitLogs).values({ habitId: habit!.id, userId: uid, date: d });
  out.exercise = (await db.insert(t.exercises).values({ userId: uid, name: "Exercício próprio", muscleGroup: "pernas", category: "forca" }).returning())[0]!.id;
  const [plan] = await db.select().from(t.workoutPlans).where(eq(t.workoutPlans.userId, uid)).orderBy(asc(t.workoutPlans.sortOrder)).limit(1);
  out.plan = plan!.id;
  const items = await db.select().from(t.workoutPlanExercises).where(eq(t.workoutPlanExercises.planId, plan!.id)).orderBy(asc(t.workoutPlanExercises.position));
  out.planItem = items[0]!.id;
  out.session = (await db.insert(t.workoutSessions).values({ userId: uid, planName: "Treino livre", date: d }).returning())[0]!.id;
  out.set = (await db.insert(t.workoutSets).values({ sessionId: out.session, exerciseId: libExercise!.id, setNumber: 1, targetReps: "10" }).returning())[0]!.id;
  out.recipe = (
    await db
      .insert(t.recipes)
      .values({ userId: uid, title: "Receita secreta da família", slots: ["almoco"], ingredients: [{ key: "arroz", name: "arroz", quantity: "1 xícara" }], steps: ["Cozinhe."], substitutions: [], source: "usuario" })
      .returning()
  )[0]!.id;
  await db.insert(t.recipeFavorites).values({ userId: uid, recipeId: out.recipe });
  out.pantry = (await db.insert(t.pantryItems).values({ userId: uid, name: "Iogurte", normalized: "iogurte" }).returning())[0]!.id;
  out.shopping = (await db.insert(t.shoppingItems).values({ userId: uid, name: "Aveia", normalized: "aveia" }).returning())[0]!.id;
  out.meal = (await db.insert(t.meals).values({ userId: uid, date: d, slot: "almoco", title: "Receita secreta da família", recipeId: out.recipe }).returning())[0]!.id;
  out.record = (await db.insert(t.personalRecords).values({ userId: uid, name: "Supino", value: 40, date: d }).returning())[0]!.id;
  out.goal = (await db.insert(t.goals).values({ userId: uid, title: "Correr 5 km", targetValue: 5, currentValue: 2, unit: "km" }).returning())[0]!.id;
  out.journal = (await db.insert(t.journalEntries).values({ userId: uid, date: d, content: sealFor(uid)("Anotação íntima") }).returning())[0]!.id;
  out.sleep = (await db.insert(t.sleepLogs).values({ userId: uid, date: d, bedtime: "23:00", wakeTime: "07:00", durationMin: 480 }).returning())[0]!.id;
  out.water = (await db.insert(t.hydrationLogs).values({ userId: uid, date: d, amountMl: 300 }).returning())[0]!.id;
  out.foodEntry = (await db.insert(t.foodEntries).values({ userId: uid, date: d, slot: "almoco", source: "taco", foodRef: "3", name: "Arroz, tipo 1, cozido", quantityG: 100, kcal: 128 }).returning())[0]!.id;
  out.rest = (await db.insert(t.restDays).values({ userId: uid, date: addDays(d, 1) }).returning())[0]!.id;
  out.mobility = (await db.insert(t.mobilityLogs).values({ userId: uid, date: d, routineSlug: "pescoco-e-ombros", durationMin: 8 }).returning())[0]!.id;
  out.conversation = (await db.insert(t.aiConversations).values({ userId: uid, title: sealFor(uid)("Conversa privada") }).returning())[0]!.id;
  await db.insert(t.aiMessages).values({ conversationId: out.conversation, userId: uid, role: "user", content: sealFor(uid)("Pergunta pessoal") });
  out.pending = (
    await db
      .insert(t.aiPendingActions)
      .values({ userId: uid, conversationId: out.conversation, type: "criar_tarefa", payload: sealFor(uid)({ title: "x" }), summary: sealFor(uid)("Criar tarefa") })
      .returning()
  )[0]!.id;
  out.ticket = (await db.insert(t.supportTickets).values({ userId: uid, kind: "duvida", subject: sealFor(uid)("Assunto reservado") }).returning())[0]!.id;
  await db.insert(t.supportMessages).values({ ticketId: out.ticket, author: "pessoa", authorId: uid, body: sealFor(uid)("Mensagem reservada") });
  out.memory = (await db.insert(t.aiMemories).values({ userId: uid, content: sealFor(uid)("Memória reservada") }).returning())[0]!.id;
  out.notification = (await db.insert(t.notifications).values({ userId: uid, category: "sistema", title: "Aviso reservado", body: "Só de quem recebeu", url: "/evolucao", dedupeKey: `aviso-${uid}` }).returning())[0]!.id;
  const token = newShareToken();
  out.link = (await db.insert(t.shareLinks).values({ userId: uid, tokenHash: hashShareToken(token), label: "Personal", expiresAt: new Date(Date.now() + 86_400_000) }).returning())[0]!.id;
  const [session] = await db.select().from(t.sessions).where(eq(t.sessions.userId, uid)).limit(1);
  out.authSession = session!.id;
  return token;
}

type Row = Record<string, unknown>;
type Link = { child: string; column: string; parent: string; parentColumn: string };

let links: Link[] | null = null;
/** Ligações entre tabelas, lidas do próprio banco. */
async function foreignKeys(): Promise<Link[]> {
  links ??= (
    await db.execute<Link>(sql`
      select c.conrelid::regclass::text as child, a.attname as column, c.confrelid::regclass::text as parent, p.attname as "parentColumn"
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute p on p.attrelid = c.confrelid and p.attnum = c.confkey[1]
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace`)
  ).rows;
  return links;
}

/**
 * Tudo o que pertence a uma conta, em qualquer tabela: as linhas ligadas a ela e as filhas dessas, como
 * estão no banco. As ligações vêm do próprio banco, então uma tabela nova entra sozinha na conferência.
 */
export async function everythingOf(userId: string): Promise<Record<string, Row[]>> {
  const found = new Map<string, Map<string, Row>>();
  const rowsOf = async (table: string, column: string, ids: unknown[]): Promise<Row[]> =>
    (await db.execute<{ row: Row }>(sql`select to_jsonb(x) as row from ${sql.identifier(table)} x where ${sql.identifier(column)}::text in ${ids.map(String)}`)).rows.map((r) => r.row);
  const visit = async (parent: string, rows: Row[]): Promise<void> => {
    for (const link of (await foreignKeys()).filter((l) => l.parent === parent)) {
      const ids = rows.map((r) => r[link.parentColumn]).filter(Boolean);
      if (!ids.length) continue;
      const known = found.get(link.child) ?? new Map<string, Row>();
      found.set(link.child, known);
      const fresh = (await rowsOf(link.child, link.column, ids)).filter((r) => !known.has(JSON.stringify(r)));
      for (const row of fresh) known.set(JSON.stringify(row), row);
      if (fresh.length) await visit(link.child, fresh);
    }
  };
  found.set("users", new Map((await rowsOf("users", "id", [userId])).map((r) => [JSON.stringify(r), r])));
  await visit("users", [{ id: userId }]);
  return Object.fromEntries([...found].map(([table, rows]) => [table, [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row)]));
}
