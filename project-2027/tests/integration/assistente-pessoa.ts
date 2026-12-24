import { and, eq, inArray, isNull } from "drizzle-orm";
import { expect } from "vitest";
import { POST as assistantPost } from "@/app/api/assistant/route";
import { addMemory } from "@/lib/ai/memory";
import { addDays, weekdayOf } from "@/lib/dates";
import { sealFor } from "@/lib/data-crypto";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { bodyColumns } from "@/lib/health-numbers";
import { addToPantry, addToShopping } from "@/lib/nutrition/service";
import type { AssistantActionView } from "@/lib/db/schema";
import type { Conversa, Fala } from "./assistente-conversas";
import { actAs, birthDateForAge, createUser, today, type TestUser } from "./helpers";

/** Uma conta em uso, com os dados que as conversas de referência citam. */
export async function pessoaComDados(tipo: "adulta" | "adolescente" = "adulta"): Promise<TestUser> {
  const hoje = today();
  const dias = [0, 2, 4].map((n) => String((weekdayOf(hoje) + n) % 7));
  const user = await createUser({
    signup: tipo === "adolescente" ? { birthDate: birthDateForAge(15), guardianConsent: "on" } : {},
    onboarding: { gymDays: dias, ...(tipo === "adolescente" ? { goals: ["energia", "sono"] } : { allergies: ["amendoim"] }) },
  });
  const seal = sealFor(user.id);
  await db.update(t.profiles).set(bodyColumns(user.id, { weightKg: 72.5, heightCm: 170 })).where(eq(t.profiles.userId, user.id));
  const amanha = addDays(hoje, 1);
  const ontem = addDays(hoje, -1);

  await db.insert(t.tasks).values([
    { userId: user.id, title: "Comprar tênis", dueDate: ontem, priority: 2 },
    { userId: user.id, title: "Pagar a academia", dueDate: amanha, priority: 1 },
    { userId: user.id, title: "Enviar documento", priority: 3 },
  ]);
  await db.insert(t.events).values([
    { userId: user.id, title: "Dentista", date: amanha, startTime: "14:00", endTime: "15:00", allDay: false, category: "saude" },
    { userId: user.id, title: "Aniversário da Ana", date: addDays(hoje, 5), startTime: "19:00", endTime: "22:00", allDay: false, category: "familia" },
  ]);
  await addToPantry(user.id, ["Ovo", "Tomate", "Pão", "Banana", "Arroz", "Frango", "Batata"]);
  await db.update(t.pantryItems).set({ expiresOn: amanha }).where(and(eq(t.pantryItems.userId, user.id), eq(t.pantryItems.name, "Frango")));
  await addToShopping(user.id, [{ name: "Café" }, { name: "Aveia" }]);
  await db.insert(t.sleepLogs).values([0, 1, 2].map((n) => ({ userId: user.id, date: addDays(hoje, -n), bedtime: "23:30", wakeTime: "07:00", durationMin: 450, quality: 4 })));
  await db.insert(t.hydrationLogs).values({ userId: user.id, date: hoje, amountMl: 750 });
  await db.insert(t.foodEntries).values([
    { userId: user.id, date: ontem, slot: "almoco", source: "taco", name: "Arroz branco", portionLabel: "4 colheres", kcal: 150, proteinG: 3, carbsG: 32, fatG: 0.3 },
    { userId: user.id, date: ontem, slot: "almoco", source: "taco", name: "Feijão carioca", portionLabel: "1 concha", kcal: 76, proteinG: 4.8, carbsG: 13.6, fatG: 0.5 },
  ]);

  // Um treino concluído na semana passada, com 40 kg no supino.
  const [supino] = await db.select({ id: t.exercises.id }).from(t.exercises).where(and(isNull(t.exercises.userId), eq(t.exercises.slug, "supino-reto-barra"))).limit(1);
  expect(supino, "o supino precisa existir na biblioteca").toBeTruthy();
  const passado = addDays(hoje, -7);
  const inicio = new Date(`${passado}T21:00:00Z`);
  const [sessao] = await db
    .insert(t.workoutSessions)
    .values({ userId: user.id, planName: "Peito e braços", date: passado, status: "concluida", startedAt: inicio, finishedAt: new Date(inicio.getTime() + 3_000_000), durationSec: 3000, perceivedEffort: 7 })
    .returning({ id: t.workoutSessions.id });
  await db.insert(t.workoutSets).values([1, 2, 3].map((n) => ({ sessionId: sessao!.id, exerciseId: supino!.id, position: 1, setNumber: n, reps: 10, loadKg: 40, completed: true, completedAt: inicio })));

  for (const texto of ["Prefiro treinar de manhã", "Trabalho de casa às quintas", "Meu joelho direito dói quando corro"]) await addMemory(user.id, texto);

  // Uma conversa de ontem.
  const quando = new Date(Date.now() - 24 * 3_600_000);
  const [antiga] = await db.insert(t.aiConversations).values({ userId: user.id, title: seal("Treinar durante a viagem"), createdAt: quando, updatedAt: quando }).returning({ id: t.aiConversations.id });
  await db.insert(t.aiMessages).values([
    { conversationId: antiga!.id, userId: user.id, role: "user", content: seal("Vou viajar para Santos na semana que vem. Como mantenho a rotina?"), createdAt: quando },
    { conversationId: antiga!.id, userId: user.id, role: "assistant", content: seal("Em Santos, caminhe na praia e faça exercícios com o peso do corpo."), engine: "local", createdAt: new Date(quando.getTime() + 1000) },
  ]);
  return user;
}

export type Resposta = { texto: string; acoes: AssistantActionView[]; conversa: string; mudancas: Array<{ id: string; status: string }>; sugestoes: string[] };

export async function dizer(mensagem: string, conversa?: string, extra: Record<string, unknown> = {}): Promise<Resposta> {
  const res = await assistantPost(new Request("http://localhost/api/assistant", { method: "POST", body: JSON.stringify({ message: mensagem, conversationId: conversa, ...extra }), headers: { "content-type": "application/json" } }));
  const bruto = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${bruto}`);
  const out: Resposta = { texto: "", acoes: [], conversa: conversa ?? "", mudancas: [], sugestoes: [] };
  for (const bloco of bruto.split("\n\n")) {
    const evento = /^event: (.+)$/m.exec(bloco)?.[1];
    const dados = /^data: (.+)$/m.exec(bloco)?.[1];
    if (!evento || !dados) continue;
    const valor = JSON.parse(dados);
    if (evento === "conversation") out.conversa = valor.id;
    if (evento === "text") out.texto += valor.delta;
    if (evento === "action") out.acoes.push(valor);
    if (evento === "action_status") out.mudancas.push(valor);
    if (evento === "done") out.sugestoes = valor.suggestions;
    if (evento === "error") throw new Error(valor.message);
  }
  return out;
}

const lista = (r: RegExp | RegExp[] | undefined) => (r === undefined ? [] : Array.isArray(r) ? r : [r]);

/** O que não bateu em uma fala (vazio = resposta certa). */
async function problemas(fala: Fala, r: Resposta, anteriores: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const re of lista(fala.tem)) if (!re.test(r.texto)) out.push(`faltou ${re}`);
  for (const re of lista(fala.nao)) if (re.test(r.texto)) out.push(`não podia ter ${re}`);
  if (fala.acao === null && r.acoes.length) out.push(`propôs ${r.acoes[0]!.type} sem pedido`);
  if (fala.acao && r.acoes[0]?.type !== fala.acao) out.push(`proposta: ${r.acoes[0]?.type ?? "nenhuma"} em vez de ${fala.acao}`);
  if (fala.resumo && !fala.resumo.test(r.acoes[0]?.summary ?? "")) out.push(`resumo: ${r.acoes[0]?.summary ?? "—"}`);
  if (fala.anteriorCancelada) {
    const antes = anteriores.length ? await db.select({ status: t.aiPendingActions.status }).from(t.aiPendingActions).where(inArray(t.aiPendingActions.id, anteriores)) : [];
    if (!antes.length || antes.some((a) => a.status === "pendente")) out.push("a proposta anterior continuou aberta");
  }
  return out;
}

/** Fala com o assistente como a pessoa faria e devolve, por fala avaliada, o que não bateu. */
export async function conversar(user: TestUser, conversa: Conversa): Promise<Array<{ diz: string; problemas: string[]; texto: string }>> {
  actAs(user);
  await db.delete(t.authAttempts);
  await db.delete(t.actionQuota);
  const out: Array<{ diz: string; problemas: string[]; texto: string }> = [];
  const propostas: string[] = [];
  let id: string | undefined;
  for (const fala of conversa.falas) {
    const r = await dizer(fala.diz, id);
    id = r.conversa;
    const { diz, ...espera } = fala;
    if (Object.keys(espera).length) out.push({ diz, problemas: await problemas(fala, r, propostas), texto: r.texto });
    propostas.push(...r.acoes.map((a) => a.id));
  }
  return out;
}
