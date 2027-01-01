import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runTool } from "@/lib/ai/tools";
import type { ToolContext } from "@/lib/ai/types";
import { addDays, addMonths, formatDateBr, startOfMonth, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { actionQuota, authAttempts, exercises, profiles, workoutSessions, workoutSets } from "@/lib/db/schema";
import { estimatedOneRepMax } from "@/lib/training/progress";
import type { WorkoutRecord } from "@/lib/training/records";
import { dizer } from "./assistente-pessoa";
import { actAs, birthDateForAge, createUser, TZ, type TestUser } from "./helpers";

/** O assistente responde sobre os treinos feitos com os números registrados pela própria pessoa. */
type SetInput = { exerciseId: string; reps?: number; loadKg?: number; durationSec?: number; completed?: boolean };

const today = zonedNow(TZ).date;
const day = (n: number) => addDays(today, -n);
/** Como o app escreve a data: com o ano quando não é o de hoje. */
const br = (date: string) => formatDateBr(date).slice(0, date.slice(0, 4) === today.slice(0, 4) ? 5 : 10);
const kg = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
let ana: TestUser;
let bia: TestUser;
let teo: TestUser;
let nova: TestUser;
let ids: Record<"supino" | "agachamento" | "remada", string>;

async function trained(user: TestUser, date: string, planName: string, sets: SetInput[], options: { status?: "concluida" | "em_andamento"; records?: WorkoutRecord[] } = {}) {
  const startedAt = new Date(`${date}T18:10:00-03:00`);
  const status = options.status ?? "concluida";
  const [s] = await db
    .insert(workoutSessions)
    .values({ userId: user.id, date, status, planName, startedAt, finishedAt: status === "concluida" ? new Date(startedAt.getTime() + 50 * 60_000) : null, durationSec: status === "concluida" ? 3000 : null, records: options.records ?? [] })
    .returning({ id: workoutSessions.id });
  await db.insert(workoutSets).values(sets.map((x, i) => ({ sessionId: s!.id, position: 1, setNumber: i + 1, completed: true, ...x })));
}

const three = (exerciseId: string, loadKg: number, reps = 10): SetInput[] => [1, 2, 3].map(() => ({ exerciseId, loadKg, reps }));

async function contextOf(user: TestUser, age: number): Promise<ToolContext> {
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  return { userId: user.id, userName: "Pessoa Teste", profile: profile!, age, now: zonedNow(TZ), today, conversationId: "00000000-0000-4000-8000-000000000000", memories: [] };
}

beforeAll(async () => {
  [ana, bia, nova] = [await createUser(), await createUser(), await createUser()];
  teo = await createUser({ signup: { birthDate: birthDateForAge(15), guardianConsent: "on" }, onboarding: { goals: ["energia", "sono"] } });
  const bySlug = async (slug: string) => (await db.select({ id: exercises.id }).from(exercises).where(and(isNull(exercises.userId), eq(exercises.slug, slug))))[0]!.id;
  ids = { supino: await bySlug("supino-reto-barra"), agachamento: await bySlug("agachamento-livre-barra"), remada: await bySlug("remada-baixa") };
  for (const user of [ana, teo]) {
    await trained(user, day(60), "Treino A", [...three(ids.supino, 40), ...three(ids.remada, 30)]);
    await trained(user, day(45), "Treino A", [...three(ids.supino, 45), ...three(ids.remada, 35)]);
    await trained(user, day(20), "Treino B", three(ids.agachamento, 60));
    await trained(user, day(16), "Treino A", [...three(ids.supino, 45, 9), ...three(ids.remada, 35, 9)]);
    await trained(user, day(9), "Treino A", [...three(ids.supino, 45, 9), ...three(ids.remada, 35, 9)]);
    await trained(user, day(2), "Treino A", [...three(ids.supino, 50), ...three(ids.remada, 35, 9), { exerciseId: ids.supino, loadKg: 90, reps: 10, completed: false }], {
      records: [{ exerciseId: ids.supino, name: "Supino reto com barra", kind: "carga", value: 50, previous: 45 }],
    });
  }
  // Treino em andamento e outra pessoa com cargas bem maiores: nada disso pode entrar na conta.
  await trained(ana, day(1), "Treino A", three(ids.supino, 95), { status: "em_andamento" });
  await trained(bia, day(3), "Treino da Bia", three(ids.supino, 111));
  await trained(bia, day(1), "Treino da Bia", three(ids.supino, 122));
});

beforeEach(async () => {
  await db.delete(authAttempts);
  await db.delete(actionQuota);
});

async function said(user: TestUser, ...phrases: string[]): Promise<string[]> {
  actAs(user);
  const out: string[] = [];
  let conversation: string | undefined;
  for (const phrase of phrases) {
    const r = await dizer(phrase, conversation);
    conversation = r.conversa;
    out.push(r.texto);
  }
  return out;
}

describe("um exercício", () => {
  it("mostra a mudança do primeiro ao último treino, a carga e a última vez, e aceita trocar o período", async () => {
    const [from, to] = [estimatedOneRepMax(40, 10), estimatedOneRepMax(50, 10)];
    const [first, month, other] = (await said(ana, "evoluí no supino?", "e nos últimos 30 dias?", "e na remada?")) as [string, string, string];
    expect(first).toContain(`**Supino reto com barra** · desde ${br(day(60))}`);
    expect(first).toContain(`Você evoluiu **${kg(Math.round((to / from - 1) * 1000) / 10)}%**. Força estimada: ${kg(from)} kg → ${kg(to)} kg.`);
    expect(first).toContain(`- **Carga:** 40 kg em ${br(day(60))} → 50 kg em ${br(day(2))}`);
    expect(first).toContain("- **Treinos com ele:** 5 (15 séries)");
    expect(first).toContain(`${br(day(2))}: 50 kg × 10, 10, 10`);
    expect(first).toContain(`/treino/evolucao?e=${ids.supino}`);
    expect(month).toContain("**Supino reto com barra** · nos últimos 30 dias");
    expect(month).toContain("- **Treinos com ele:** 3 (9 séries)");
    expect(other).toContain("**Remada baixa na polia** · nos últimos 30 dias");
    // Série não feita, treino em andamento e a conta de outra pessoa ficam de fora.
    for (const text of [first, month, other]) expect(text).not.toMatch(/\b(?:90|95|111|122) kg/);
  });

  it("diz quando parou, com a data da melhor marca", async () => {
    const [list, one] = (await said(ana, "onde estou parado?", "e na remada?")) as [string, string];
    expect(list).toContain("**Um exercício continua na mesma marca:**");
    expect(list).toContain(`1. **Remada baixa na polia** · melhor marca em ${br(day(45))}, com 3 treinos depois dela`);
    expect(one).toContain(`A melhor marca é de ${br(day(45))}: nos 3 treinos depois dela, ainda não passou disso.`);
  });

  it("exercício criado pela pessoa vale só para ela; nome desconhecido não vira invenção", async () => {
    const [mine] = await db.insert(exercises).values({ userId: bia.id, name: "Pulley triângulo", category: "forca", muscleGroup: "costas" }).returning({ id: exercises.id });
    await trained(bia, day(12), "Treino da Bia", three(mine!.id, 30));
    await trained(bia, day(5), "Treino da Bia", three(mine!.id, 33));
    expect((await said(bia, "evoluí no pulley triângulo?"))[0]).toContain("**Pulley triângulo** · desde");
    const [hers] = (await said(ana, "evoluí no pulley triângulo?")) as [string];
    expect(hers).toContain("Não encontrei “pulley triangulo” entre os exercícios que você registrou.");
    expect(hers).not.toMatch(/33 kg|30 kg/);
  });
});

describe("totais, músculos e treinos", () => {
  it("conta treinos, séries, volume e tempo do período, e compara só quando já havia treino antes", async () => {
    const [trainings, volume, time] = (await said(ana, "quantos treinos fiz nos últimos 30 dias?", "quanto peso levantei nos últimos 30 dias?", "quantas horas treinei nos últimos 30 dias?")) as [string, string, string];
    expect(trainings).toContain("Nos últimos 30 dias, você fez **4 treinos**");
    expect(trainings).toContain("Foram 21 séries, 195 repetições e 3 h 20 de treino.");
    expect(trainings).toContain("Nos 30 dias anteriores, foi 1.");
    // Três meses antes ainda não havia começado: comparar seria injusto.
    const [quarter] = (await said(ana, "quantos treinos fiz nos últimos 3 meses?")) as [string];
    expect(quarter).toContain("você fez **6 treinos**");
    expect(quarter).not.toMatch(/meses anteriores/);
    const kilos = 3 * 10 * 60 + 2 * 3 * 9 * 45 + 3 * 3 * 9 * 35 + 3 * 10 * 50;
    expect(volume).toContain(`você somou **${kilos.toLocaleString("pt-BR")} kg**`);
    expect(time).toContain("foram **3 h 20** de treino, em 4 treinos: cerca de **50 min** cada um.");
  });

  it("músculos, última vez, lista, comparação, recordes e horários", async () => {
    const [less] = (await said(ana, "o que estou deixando de treinar?")) as [string];
    expect(less).toMatch(/- \*\*Ombros:\*\* nenhuma série registrada até hoje/);
    const [legs, chest] = (await said(ana, "há quanto tempo não treino perna?", "e peito?")) as [string, string];
    expect(legs).toContain(`foi **há 2 semanas** (${br(day(20))}), no treino **Treino B**: Agachamento com barra.`);
    expect(chest).toContain(`foi **há 2 dias** (${br(day(2))}), no treino **Treino A**: Supino reto com barra.`);
    const [list] = (await said(ana, "mostra meus últimos 3 treinos")) as [string];
    expect(list.match(/^- \*\*Treino/gm)).toHaveLength(3);
    const [compare] = (await said(ana, "compara meu último treino com o anterior")) as [string];
    expect(compare).toContain(`- **Supino reto com barra:** 50 kg × 10, 10, 10 · antes (${br(day(9))}): 45 kg × 9, 9, 9 · **+5 kg**`);
    const [records] = (await said(ana, "bati algum recorde nos últimos 30 dias?")) as [string];
    expect(records).toContain("você bateu 1 recorde:");
    expect(records).toContain(`- **Supino reto com barra** · maior carga: 50 kg`);
    const [hour] = (await said(ana, "que horas eu costumo treinar?")) as [string];
    expect(hour).toContain("entre 18 h e 19 h (6 de 6)");
  });

  it("sem treinos, diz que ainda não há o que mostrar", async () => {
    for (const phrase of ["onde eu mais evoluí?", "quantos treinos fiz esse ano?", "quais são meus recordes?", "qual músculo eu mais treino?", "compara meu último treino com o anterior"]) {
      expect((await said(nova, phrase))[0], phrase).toContain("Ainda não há treinos concluídos.");
    }
    expect((await said(nova, "evoluí no supino?"))[0]).toContain("Ainda não há séries registradas de **Supino reto com barra**.");
  });
});

describe("o resumo de um período", () => {
  it("responde o mês pedido, e não o de hoje, e só compara com o que a pessoa já registrava", async () => {
    const lastMonth = addMonths(startOfMonth(today), -1);
    const [past, year, week] = await said(ana, "resumo do mês passado", "como foi meu ano?", "como foi a semana retrasada?");
    expect(past).toMatch(new RegExp(`^\\*\\*No mês passado\\*\\* \\(01/${lastMonth.slice(5, 7)} a `));
    expect(past).toContain(`(/evolucao/relatorio?periodo=mes&mes=${lastMonth.slice(0, 7)})`);
    expect(year).toMatch(/^\*\*Neste ano\*\* \(01\/01 a /);
    expect(year).not.toMatch(/a mais|a menos/);
    expect(week).toMatch(/^\*\*Semana de /);
  });

  it("de um mês ao outro, soma o período inteiro do exercício", async () => {
    const months = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    const name = (date: string) => months[Number(date.slice(5, 7)) - 1]!;
    // Do mês do primeiro treino ao de hoje.
    const [text] = await said(ana, `compare meu supino de ${name(day(60))} com o de ${name(today)}`);
    expect(text).toContain("**Treinos com ele:** 5");
    expect(text).toContain(`**Carga:** 40 kg em ${br(day(60))} → 50 kg em ${br(day(2))}`);
  });

  it("“posso aumentar a carga?” traz a ficha e a regra, sem inventar um número", async () => {
    const [named, following] = await said(ana, "quero aumentar a carga do supino, quanto coloco?", "e quando devo aumentar a carga?");
    const [open] = await said(ana, "quando devo aumentar a carga?");
    expect(following).toBe(named);
    expect(named).toMatch(/Aumente a carga só quando completar todas as repetições com boa técnica/);
    expect(open).toContain("**Leve demais:**");
  });
});

describe("menores de 18 anos", () => {
  it("quem pergunta se já pode aumentar a carga é levado ao professor", async () => {
    for (const text of await said(teo, "quando devo aumentar a carga?", "meu treino está muito leve", "quero aumentar a carga do supino, quanto coloco?")) {
      expect(text).toMatch(/[Aa]umentar peso não é meta/);
      expect(text).not.toMatch(/suba um pouco|aumente a carga|suba (?:a carga|o peso)/i);
    }
  });

  it("veem os próprios números, sem elogio por aumentar carga nem incentivo a subir o peso", async () => {
    const texts = await said(teo, "evoluí no supino?", "onde eu mais evoluí?", "minhas cargas estão subindo?", "onde estou parado?", "quanto peguei no supino?", "quais são meus recordes?");
    for (const text of texts) {
      expect(text).toMatch(/Aumentar peso não é meta/);
      expect(text).not.toMatch(/Você evoluiu|aumente a carga|suba (?:a carga|o peso)|tente (?:mais|subir)|próxima meta/i);
    }
    expect(texts[0]).toContain("40 kg em");
  });
});

describe("ferramentas da IA externa", () => {
  it("devolvem os mesmos números, em formato compacto e só da própria conta", async () => {
    const ctx = await contextOf(ana, 30);
    const history = await runTool(ctx, "ver_historico_de_treinos", { inicio: day(29), fim: today });
    expect(history.isError).toBeFalsy();
    const h = JSON.parse(history.content);
    expect(h).toMatchObject({ periodo: { inicio: day(29), fim: today }, primeiroTreino: day(60), total: { treinos: 4, series: 21, repeticoes: 195, minutos: 200 }, periodoAnterior: { inicio: day(59), fim: day(30), treinos: 1, series: 6 } });
    expect(h.seriesPorGrupo).toMatchObject({ Peito: 9, Costas: 9, Pernas: 3 });
    expect(h.recordes).toEqual([expect.objectContaining({ exercicio: "Supino reto com barra", valor: 50, antes: 45, data: day(2) })]);
    expect(h.idade).toBeUndefined();
    const all = JSON.parse((await runTool(ctx, "ver_historico_de_treinos", {})).content);
    expect(all.marcasQueSubiram[0]).toMatchObject({ exercicio: "Supino reto com barra" });
    expect(all.parados).toEqual([{ exercicio: "Remada baixa na polia", melhorMarcaEm: day(45), treinosDepois: 3 }]);

    const e = JSON.parse((await runTool(ctx, "ver_evolucao_do_exercicio", { exercicio: "supino" })).content);
    expect(e).toMatchObject({ encontrado: true, nome: "Supino reto com barra", treinos: 5, maiorCargaKg: 50, primeiroRegistro: day(60) });
    expect(e.ultimosTreinos[0]).toEqual({ data: day(2), series: "50 kg × 10, 10, 10" });
    for (const out of [h, all, e]) {
      const text = JSON.stringify(out);
      expect(text).not.toMatch(/Bia|\b(?:95|111|122)\b/);
      // Nada que identifique a pessoa ou os registros dela.
      expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
      expect(text.length).toBeLessThan(3000);
    }
  });

  it("recusam períodos invertidos, limitam o tamanho e lembram a regra de idade", async () => {
    const ctx = await contextOf(ana, 30);
    expect((await runTool(ctx, "ver_historico_de_treinos", { inicio: today, fim: day(5) })).isError).toBe(true);
    const wide = JSON.parse((await runTool(ctx, "ver_historico_de_treinos", { inicio: "2001-01-01" })).content);
    expect(wide.periodo.inicio).toBe(addDays(today, -730));
    expect(JSON.parse((await runTool(ctx, "ver_evolucao_do_exercicio", { exercicio: "elefante voador" })).content)).toMatchObject({ encontrado: false });
    const minor = await contextOf(teo, 15);
    for (const [name, input] of [["ver_historico_de_treinos", {}], ["ver_evolucao_do_exercicio", { exercicio: "supino" }]] as const) {
      expect(JSON.parse((await runTool(minor, name, input)).content).idade).toMatch(/Menor de 18 anos: não sugira aumentar carga/);
    }
    expect(JSON.parse((await runTool(await contextOf(nova, 30), "ver_historico_de_treinos", {})).content)).toEqual({ primeiroTreino: null, observacao: "Ainda não há treinos concluídos." });
  });
});
