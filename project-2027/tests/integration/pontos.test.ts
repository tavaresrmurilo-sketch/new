import { and, asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { changeNickname, enterRanking, exitRanking } from "@/app/(app)/evolucao/ranking/actions";
import { deleteAccount } from "@/app/(app)/ajustes/actions";
import { GET as exportData } from "@/app/api/export/route";
import { addDays, startOfWeek } from "@/lib/dates";
import { getPoints, getRanking, rankingNickname, refreshPoints, refreshRanking } from "@/lib/data/points";
import { db } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { setFlag } from "@/lib/flags";
import { actAs, birthDateForAge, createUser, expectRedirect, form, today, type TestUser } from "./helpers";

const profileOf = async (user: TestUser) => (await db.select().from(t.profiles).where(eq(t.profiles.userId, user.id)))[0]!;
const points = async (user: TestUser, day = today()) => getPoints(user.id, await profileOf(user), day);
const saved = async (user: TestUser) =>
  db.select({ date: t.pointDays.date, points: t.pointDays.points }).from(t.pointDays).where(eq(t.pointDays.userId, user.id)).orderBy(asc(t.pointDays.date));
const parts = (summary: Awaited<ReturnType<typeof points>>) => Object.fromEntries(summary.today.parts.map((p) => [p.key, p.points]));

/** Momento em que um registro foi feito: hoje, há `days` dias. */
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

/** Pontos já somados em dias desta semana e da anterior, sem depender do que a pessoa registrou. */
async function award(user: TestUser, days: Array<[date: string, points: number]>) {
  await db
    .insert(t.pointAccounts)
    .values({ userId: user.id, since: addDays(today(), -30), carried: 0, computedThrough: today() })
    .onConflictDoNothing();
  for (const [date, value] of days) {
    await db
      .insert(t.pointDays)
      .values({ userId: user.id, date, points: value })
      .onConflictDoUpdate({ target: [t.pointDays.userId, t.pointDays.date], set: { points: value } });
  }
}

/** Contas isoladas das que outros arquivos criam no mesmo banco: o ranking começa vazio. */
async function member(options: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser(options);
  expect(await enterRanking()).toMatchObject({ ok: true });
  return user;
}

describe("pontos do dia, calculados no servidor", () => {
  let user: TestUser;
  beforeAll(async () => {
    user = await createUser();
    await db.update(t.profiles).set({ hydrationGoalMl: 2400, gymDays: [0, 1, 2, 3, 4, 5, 6] }).where(eq(t.profiles.userId, user.id));
  });

  it("dia em branco vale zero; cada registro soma a sua parte, com teto", async () => {
    expect((await points(user)).today.points).toBe(0);
    const d = today();
    await db.insert(t.hydrationLogs).values([
      { userId: user.id, date: d, amountMl: 800 },
      { userId: user.id, date: d, amountMl: 800 },
    ]);
    expect(parts(await points(user))).toMatchObject({ agua: 10, rotina: 0 });
    // Beber três vezes a meta vale o mesmo que bater a meta.
    await db.insert(t.hydrationLogs).values({ userId: user.id, date: d, amountMl: 6000 });
    expect(parts(await points(user)).agua).toBe(15);

    // Dois treinos no mesmo dia valem um, e nenhum número do treino entra na conta.
    await db.insert(t.workoutSessions).values([
      { userId: user.id, planName: "Treino A", date: d, status: "concluida" },
      { userId: user.id, planName: "Treino B", date: d, status: "concluida" },
      { userId: user.id, planName: "Treino aberto", date: d, status: "em_andamento" },
    ]);
    await db.insert(t.sleepLogs).values({ userId: user.id, date: d, bedtime: "02:00", wakeTime: "06:00", durationMin: 240 });
    const result = await points(user);
    expect(parts(result)).toEqual({ rotina: 25, agua: 15, refeicoes: 0, habitos: 0, autocuidado: 10, planejamento: 0 });
    expect(result.today.points).toBe(50);
  });

  it("refeição conta por registro, seja no plano ou no diário, sem repetir e sem olhar calorias", async () => {
    const d = today();
    await db.insert(t.meals).values({ userId: user.id, date: d, slot: "almoco", title: "Almoço", status: "feita" });
    await db.insert(t.foodEntries).values([
      { userId: user.id, date: d, slot: "almoco", source: "taco", foodRef: "3", name: "Arroz", quantityG: 100, kcal: 128 },
      { userId: user.id, date: d, slot: "ceia", source: "taco", foodRef: "3", name: "Arroz", quantityG: 900, kcal: 1152 },
    ]);
    expect(parts(await points(user)).refeicoes).toBe(10);
    await db.insert(t.meals).values({ userId: user.id, date: d, slot: "jantar", title: "Jantar", status: "pulada" });
    expect(parts(await points(user)).refeicoes).toBe(10);
  });

  it("ler de novo não soma de novo, e apagar o registro devolve os pontos", async () => {
    const first = await refreshPoints(user.id, await profileOf(user), today());
    const second = await refreshPoints(user.id, await profileOf(user), today());
    expect(second).toEqual(first);
    expect(await saved(user)).toEqual([{ date: today(), points: first.today.points }]);
    await db.delete(t.sleepLogs).where(eq(t.sleepLogs.userId, user.id));
    const after = await refreshPoints(user.id, await profileOf(user), today());
    expect(after.today.points).toBe(first.today.points - 10);
    expect((await saved(user))[0]!.points).toBe(after.today.points);
  });

  it("preencher o passado não dá pontos; registrar ontem até o dia seguinte dá", async () => {
    const late = await createUser();
    await db.update(t.profiles).set({ gymDays: [0, 1, 2, 3, 4, 5, 6] }).where(eq(t.profiles.userId, late.id));
    const d = today();
    // Feitos agora, para dias que já passaram.
    await db.insert(t.sleepLogs).values([
      { userId: late.id, date: addDays(d, -1), bedtime: "23:00", wakeTime: "07:00", durationMin: 480 },
      { userId: late.id, date: addDays(d, -3), bedtime: "23:00", wakeTime: "07:00", durationMin: 480 },
      { userId: late.id, date: addDays(d, -20), bedtime: "23:00", wakeTime: "07:00", durationMin: 480 },
    ]);
    // Feito no próprio dia, há cinco dias.
    await db.insert(t.sleepLogs).values({ userId: late.id, date: addDays(d, -5), bedtime: "23:00", wakeTime: "07:00", durationMin: 480, createdAt: ago(5) });
    await refreshPoints(late.id, await profileOf(late), d);
    expect(await saved(late)).toEqual([
      { date: addDays(d, -5), points: 10 },
      { date: addDays(d, -1), points: 10 },
    ]);
  });

  it("depois de seis dias seguidos de treino, só o descanso pontua", async () => {
    const eager = await createUser();
    await db.update(t.profiles).set({ gymDays: [0, 1, 2, 3, 4, 5, 6] }).where(eq(t.profiles.userId, eager.id));
    const d = today();
    await db.insert(t.workoutSessions).values(
      Array.from({ length: 7 }, (_, i) => ({ userId: eager.id, planName: "Treino", date: addDays(d, -i), status: "concluida" as const, createdAt: ago(i) })),
    );
    expect(parts(await points(eager)).rotina).toBe(0);
    await db.delete(t.workoutSessions).where(and(eq(t.workoutSessions.userId, eager.id), eq(t.workoutSessions.date, d)));
    await db.insert(t.restDays).values({ userId: eager.id, date: d });
    expect(parts(await points(eager)).rotina).toBe(25);
  });

  it("os pontos de uma conta não mudam com o que outra registra", async () => {
    const other = await createUser();
    const before = await points(other);
    await db.insert(t.hydrationLogs).values({ userId: user.id, date: today(), amountMl: 500 });
    expect(await points(other)).toEqual(before);
    expect(await saved(other)).toEqual([]);
  });
});

describe("ranking com privacidade", () => {
  let ana: TestUser;
  let bia: TestUser;
  let caio: TestUser;
  const monday = startOfWeek(today());
  const lastWeek = (n: number) => addDays(monday, -7 + n);

  beforeAll(async () => {
    // Outros arquivos usam o mesmo banco: aqui o ranking começa sem ninguém.
    await db.delete(t.rankingMembers);
    ana = await createUser();
    await award(ana, [0, 1, 2, 3, 4, 5, 6].map((n) => [lastWeek(n), 60]));
  });

  it("ninguém entra sozinho: quem não escolheu participar não aparece", async () => {
    expect(await rankingNickname(ana.id)).toBeNull();
    expect(await getRanking(ana.id, "anterior", today())).toMatchObject({ rows: [], me: null, tooFew: true });
  });

  it("com menos de três pessoas com pontos, fica fechado para não dar para descobrir quem é quem", async () => {
    actAs(ana);
    expect(await enterRanking()).toMatchObject({ ok: true });
    bia = await member();
    await award(bia, [0, 1].map((n) => [lastWeek(n), 100]));
    expect(await getRanking(ana.id, "anterior", today())).toMatchObject({ rows: [], me: null, tooFew: true });
    caio = await member();
    await award(caio, [0, 1, 2].map((n) => [lastWeek(n), 100]));
    const ranking = await getRanking(ana.id, "anterior", today());
    expect(ranking.tooFew).toBe(false);
    // Os cinco melhores dias da semana contam: 5 × 60, e não 7 × 60. Empate divide a posição.
    expect(ranking.rows.map((r) => [r.position, r.points])).toEqual([
      [1, 300],
      [1, 300],
      [3, 200],
    ]);
    expect(ranking.me).toMatchObject({ position: 1, points: 300, me: true });
  });

  it("só sai apelido, posição e total: nada que identifique alguém", async () => {
    const people = await db.select({ id: t.users.id, email: t.users.email, name: t.users.name }).from(t.users);
    const ranking = await getRanking(bia.id, "anterior", today());
    const text = JSON.stringify(ranking);
    for (const row of ranking.rows) expect(Object.keys(row).sort()).toEqual(["me", "nickname", "points", "position"]);
    for (const p of [ana, bia, caio]) {
      const { email } = people.find((x) => x.id === p.id)!;
      expect(text).not.toContain(p.id);
      expect(text).not.toContain(email);
    }
    expect(ranking.rows.filter((r) => r.me)).toHaveLength(1);
    expect(new Set(ranking.rows.map((r) => r.nickname)).size).toBe(3);
  });

  it("entrar de novo mantém o apelido; trocar sorteia outro, até dez vezes por dia", async () => {
    actAs(caio);
    const before = await rankingNickname(caio.id);
    expect(await enterRanking()).toMatchObject({ ok: true, message: expect.stringContaining(before!) });
    expect(await rankingNickname(caio.id)).toBe(before);
    let refused = 0;
    for (let i = 0; i < 12; i++) if (!(await changeNickname()).ok) refused++;
    // A entrada usou o primeiro dos dez sorteios do dia.
    expect(refused).toBe(3);
    expect(await rankingNickname(caio.id)).toBeTruthy();
  });

  it("menor de idade não entra nem com autorização do responsável, e continua com os próprios pontos", async () => {
    const teen = await createUser({ signup: { birthDate: birthDateForAge(16), guardianConsent: "on" } });
    const everything = { allowProfessionals: true, allowGoogleCalendar: true, allowPurchases: true };
    await db.insert(t.teenControls).values({ teenId: teen.id, ...everything }).onConflictDoUpdate({ target: t.teenControls.teenId, set: everything });
    expect(await enterRanking()).toEqual({ ok: false, error: "O ranking é só para maiores de 18 anos." });
    expect(await changeNickname()).toMatchObject({ ok: false });
    expect(await rankingNickname(teen.id)).toBeNull();
    await db.insert(t.sleepLogs).values({ userId: teen.id, date: today(), bedtime: "23:00", wakeTime: "07:00", durationMin: 480 });
    expect(parts(await points(teen)).autocuidado).toBe(10);
    // Mesmo com uma linha posta direto no banco, o ranking não mostra; a tarefa diária ainda apaga.
    await db.insert(t.rankingMembers).values({ userId: teen.id, nickname: "Linha indevida" });
    await award(teen, [[lastWeek(0), 100]]);
    expect(JSON.stringify(await getRanking(ana.id, "anterior", today()))).not.toContain("Linha indevida");
    expect((await refreshRanking()).removed).toBe(1);
    expect(await rankingNickname(teen.id)).toBeNull();
  });

  it("conta suspensa, com exclusão marcada, sem idade confirmada ou do outro grupo (testes) não aparece", async () => {
    const hidden = await member();
    await award(hidden, [[lastWeek(0), 100], [lastWeek(1), 100]]);
    const people = async () => (await getRanking(ana.id, "anterior", today())).rows.length;
    const [original] = await db.select().from(t.users).where(eq(t.users.id, hidden.id));
    expect(await people()).toBe(4);
    for (const patch of [
      { suspendedAt: new Date() },
      { deletionScheduledFor: new Date(Date.now() + 86_400_000) },
      { isTest: !original!.isTest },
      { birthDate: null },
      { birthDate: birthDateForAge(17) },
      { kind: "responsavel" },
    ]) {
      await db.update(t.users).set(patch).where(eq(t.users.id, hidden.id));
      expect(await people(), JSON.stringify(patch)).toBe(3);
      await db.update(t.users).set(original!).where(eq(t.users.id, hidden.id));
    }
    expect(await people()).toBe(4);
    actAs(hidden);
    expect(await exitRanking()).toMatchObject({ ok: true });
    expect(await people()).toBe(3);
  });

  it("ranking desligado pela administração: ninguém entra, mas sair vale sempre", async () => {
    const late = await createUser();
    await setFlag("ranking", false, late.id);
    try {
      expect(await enterRanking()).toMatchObject({ ok: false, error: expect.stringContaining("fechado") });
      actAs(bia);
      expect(await exitRanking()).toMatchObject({ ok: true });
      expect(await rankingNickname(bia.id)).toBeNull();
    } finally {
      await setFlag("ranking", true, late.id);
      await db.delete(t.featureFlags).where(eq(t.featureFlags.key, "ranking"));
    }
    // Fora do ranking, os pontos dela continuam onde estavam.
    expect((await saved(bia)).filter((d) => d.points === 100)).toHaveLength(2);
  });

  it("a tarefa diária atualiza quem participa e não guarda dias a mais", async () => {
    actAs(ana);
    await db.insert(t.sleepLogs).values({ userId: ana.id, date: today(), bedtime: "23:00", wakeTime: "07:00", durationMin: 480 });
    const run = await refreshRanking();
    expect(run.updated).toBeGreaterThanOrEqual(2);
    const now = (await saved(ana)).find((d) => d.date === today());
    expect(now?.points).toBeGreaterThanOrEqual(10);
    await refreshRanking();
    expect((await saved(ana)).find((d) => d.date === today())).toEqual(now);
  });

  it("a cópia dos dados traz os pontos e o apelido; excluir a conta apaga tudo", async () => {
    actAs(caio);
    const nickname = await rankingNickname(caio.id);
    const copy = (await (await exportData()).json()) as { points: { days: unknown[]; ranking: { nickname: string } } };
    expect(copy.points.ranking.nickname).toBe(nickname);
    expect(copy.points.days.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(copy)).not.toContain((await rankingNickname(ana.id))!);
    await expectRedirect(deleteAccount(form({ confirmation: "EXCLUIR", password: caio.password })), "/entrar?conta=excluida");
    for (const table of [t.pointAccounts, t.pointDays, t.rankingMembers]) {
      expect(await db.select().from(table).where(eq(table.userId, caio.id))).toEqual([]);
    }
  });
});
