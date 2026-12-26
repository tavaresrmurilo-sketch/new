import "server-only";
import { randomInt } from "node:crypto";
import { cache } from "react";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { addDays, eachDay, endOfMonth, startOfMonth, startOfWeek, weekdayOf, zonedNow } from "@/lib/dates";
import { db } from "@/lib/db";
import { pointAccounts, pointDays, profiles, rankingMembers, type Profile } from "@/lib/db/schema";
import { afterResponse } from "@/lib/after-response";
import { levelFor, xpFrom, type Level } from "@/lib/gamification/engine";
import { ADULT_AGE } from "@/lib/profile-options";
import {
  bestDays,
  COUNTED_DAYS,
  EMPTY_RECORD,
  LATE_DAYS,
  MAX_TRAINING_RUN,
  RANKING_MIN_PEOPLE,
  RANKING_TOP,
  scoreDay,
  type DayRecord,
  type DayScore,
  type RankingPeriod,
} from "@/lib/points/engine";
import { drawNickname } from "@/lib/points/nickname";
import { occursOn, type RecurringLike } from "@/lib/recurrence";
import { getActivityTotals } from "./totals";

/** Janela calculada na primeira vez (e a maior ausência recuperada depois): 8 semanas. */
export const POINT_WINDOW_DAYS = 56;
/** Semanas no gráfico da própria evolução. */
export const POINT_WEEKS = 8;

type PointProfile = Pick<Profile, "timezone" | "gymDays" | "hydrationGoalMl">;

type Appointment = RecurringLike & { createdOn: string };

type DayRow = {
  date: string;
  workout: boolean;
  run: string | number;
  rest: boolean;
  water: string | number;
  meals: string | number;
  habits: string | number;
  tasks: string | number;
  sleep: boolean;
  checkin: boolean;
  planned: boolean;
  /** Compromissos que se repetem: vêm só na primeira linha. */
  recurring: Appointment[] | null;
};

/**
 * O que a pessoa fez em cada dia do período, direto das tabelas de cada área e numa consulta só. Um
 * registro só vale para o dia dele se foi criado até o dia seguinte, no fuso da pessoa: preencher o
 * passado não dá pontos.
 */
async function readDays(userId: string, profile: PointProfile, from: string, to: string): Promise<Map<string, DayRecord>> {
  const tz = profile.timezone;
  const onTime = (alias: string) => sql`(${sql.raw(alias)}.created_at at time zone ${tz})::date <= dias.d + ${LATE_DAYS}::int`;
  const dayBefore = (alias: string) => sql`(${sql.raw(alias)}.created_at at time zone ${tz})::date < dias.d`;
  const result = await db.execute<DayRow>(sql`
    with dias as (select ${from}::date + n as d from generate_series(0, ${to}::date - ${from}::date) n)
    select to_char(dias.d, 'YYYY-MM-DD') as date,
      exists (select 1 from workout_sessions w where w.user_id = ${userId} and w.date = dias.d and w.status = 'concluida') as workout,
      (select coalesce(min(n) - 1, ${MAX_TRAINING_RUN}::int) from generate_series(1, ${MAX_TRAINING_RUN}::int) n
        where not exists (select 1 from workout_sessions w where w.user_id = ${userId} and w.date = dias.d - n and w.status = 'concluida')) as run,
      (exists (select 1 from rest_days r where r.user_id = ${userId} and r.date = dias.d and ${onTime("r")})
        or exists (select 1 from mobility_logs m where m.user_id = ${userId} and m.date = dias.d and ${onTime("m")})) as rest,
      (select coalesce(sum(h.amount_ml), 0) from hydration_logs h where h.user_id = ${userId} and h.date = dias.d and ${onTime("h")}) as water,
      (select count(*) from (
        select m.slot from meals m where m.user_id = ${userId} and m.date = dias.d and m.status = 'feita' and ${onTime("m")}
        union
        select f.slot from food_entries f where f.user_id = ${userId} and f.date = dias.d and ${onTime("f")}
      ) refeicoes) as meals,
      (select count(*) from habit_logs l join habits b on b.id = l.habit_id
        where l.user_id = ${userId} and l.date = dias.d and extract(dow from dias.d)::int = any(b.target_days) and ${onTime("l")}) as habits,
      (select count(*) from tasks t
        where t.user_id = ${userId}
          and t.completed_at >= ${from}::date - 1 and t.completed_at < ${to}::date + 2
          and (t.completed_at at time zone ${tz})::date = dias.d
          and coalesce(t.due_date, dias.d) >= dias.d - 7) as tasks,
      exists (select 1 from sleep_logs s where s.user_id = ${userId} and s.date = dias.d and ${onTime("s")}) as sleep,
      exists (select 1 from wellness_checkins c where c.user_id = ${userId} and c.date = dias.d and ${onTime("c")}) as checkin,
      (exists (select 1 from meals m where m.user_id = ${userId} and m.date = dias.d and ${dayBefore("m")})
        or exists (select 1 from tasks t where t.user_id = ${userId} and t.due_date = dias.d and ${dayBefore("t")})
        or exists (select 1 from events e where e.user_id = ${userId} and e.date = dias.d and e.recurrence = 'none' and ${dayBefore("e")})) as planned,
      case when dias.d = ${from}::date then (
        select json_agg(json_build_object(
          'date', to_char(e.date, 'YYYY-MM-DD'), 'recurrence', e.recurrence, 'recurrenceDays', e.recurrence_days,
          'recurrenceUntil', to_char(e.recurrence_until, 'YYYY-MM-DD'), 'exceptions', e.exceptions,
          'createdOn', to_char(e.created_at at time zone ${tz}, 'YYYY-MM-DD')))
        from events e
        where e.user_id = ${userId} and e.recurrence <> 'none' and e.date <= ${to}::date
          and (e.recurrence_until is null or e.recurrence_until >= ${from}::date)
      ) end as recurring
    from dias
    order by dias.d
  `);

  const appointments = result.rows[0]?.recurring ?? [];
  return new Map(
    result.rows.map((row) => [
      row.date,
      {
        workout: row.workout,
        workoutRun: Number(row.run),
        rest: row.rest,
        trainingDay: profile.gymDays.includes(weekdayOf(row.date)),
        waterMl: Number(row.water),
        waterGoalMl: profile.hydrationGoalMl,
        meals: Number(row.meals),
        habitsDone: Number(row.habits),
        tasksDone: Number(row.tasks),
        sleepLogged: row.sleep,
        checkin: row.checkin,
        plannedAhead: row.planned || appointments.some((e) => e.createdOn < row.date && occursOn(e, row.date)),
      },
    ]),
  );
}

type Stored = { account: { since: string; carried: number; computedThrough: string } | null; older: number; recent: Map<string, number> };

/** O que já está gravado: o ponto de partida, a soma dos dias antigos e os dias recentes, um a um. */
async function readStored(userId: string, recentStart: string): Promise<Stored> {
  const result = await db.execute<{ since: string | null; carried: string | number | null; through: string | null; older: string | number; recent: Record<string, number> | null }>(sql`
    select to_char(a.since, 'YYYY-MM-DD') as since, a.carried, to_char(a.computed_through, 'YYYY-MM-DD') as through,
      (select coalesce(sum(d.points), 0) from point_days d where d.user_id = ${userId} and d.date < ${recentStart}::date) as older,
      (select json_object_agg(to_char(d.date, 'YYYY-MM-DD'), d.points) from point_days d where d.user_id = ${userId} and d.date >= ${recentStart}::date) as recent
    from (select 1) linha left join point_accounts a on a.user_id = ${userId}
  `);
  const row = result.rows[0]!;
  return {
    account: row.since && row.through ? { since: row.since, carried: Number(row.carried), computedThrough: row.through } : null,
    older: Number(row.older),
    recent: new Map(Object.entries(row.recent ?? {})),
  };
}

export type PointsSummary = {
  /** Hoje, parte por parte. */
  today: DayScore;
  /** Semana atual: soma dos melhores dias, como no ranking. */
  week: number;
  /** Tudo o que a pessoa já somou (inclui o que tinha antes de os pontos existirem). */
  total: number;
  level: Level;
  /** Últimas semanas, da mais antiga para a atual. */
  weeks: Array<{ start: string; points: number }>;
};

type Plan = {
  summary: PointsSummary;
  changes: Array<{ date: string; points: number }>;
  account: { since: string; carried: number; computedThrough: string };
  stale: boolean;
};

async function plan(userId: string, profile: PointProfile, today: string): Promise<Plan> {
  const yesterday = addDays(today, -LATE_DAYS);
  const windowStart = addDays(today, -(POINT_WINDOW_DAYS - 1));
  const firstWeek = addDays(startOfWeek(today), -7 * (POINT_WEEKS - 1));
  const recentStart = firstWeek < windowStart ? firstWeek : windowStart;
  const [{ account, older, recent: before }, fresh] = await Promise.all([
    readStored(userId, recentStart),
    // Hoje e ontem são os dias que ainda podem mudar; os anteriores estão fechados.
    readDays(userId, profile, yesterday, today),
  ]);

  // Primeira vez, ou volta depois de dias fora: calcula também o que ficou para trás.
  const since = account?.since ?? windowStart;
  const pendingFrom = account ? [windowStart, since, account.computedThrough].reduce((a, b) => (a > b ? a : b)) : windowStart;
  if (pendingFrom < yesterday) {
    for (const [date, record] of await readDays(userId, profile, pendingFrom, addDays(yesterday, -1))) fresh.set(date, record);
  }

  const now = new Map(before);
  const changes: Plan["changes"] = [];
  for (const [date, record] of fresh) {
    if (date < since) continue;
    const { points } = scoreDay(record);
    now.set(date, points);
    if (points !== (before.get(date) ?? 0)) changes.push({ date, points });
  }
  const counted = older + [...now.values()].reduce((a, b) => a + b, 0);

  let carried = account?.carried ?? 0;
  if (!account) {
    // O que a pessoa já tinha somado antes dos pontos continua valendo: ninguém começa de novo nem perde nível.
    const [untilStart, untilToday] = await Promise.all([
      getActivityTotals(userId, profile.hydrationGoalMl, addDays(since, -1)),
      getActivityTotals(userId, profile.hydrationGoalMl, today),
    ]);
    carried = Math.max(xpFrom(untilStart), xpFrom(untilToday) - counted, 0);
  }

  const pointsOf = (start: string, end: string, best: number) => bestDays(eachDay(start, end).map((d) => now.get(d) ?? 0), best);
  const weeks = Array.from({ length: POINT_WEEKS }, (_, i) => {
    const start = addDays(firstWeek, i * 7);
    return { start, points: pointsOf(start, addDays(start, 6), COUNTED_DAYS.semana) };
  });
  const total = carried + counted;
  const computedThrough = account && account.computedThrough > today ? account.computedThrough : today;
  return {
    summary: { today: scoreDay(fresh.get(today) ?? EMPTY_RECORD), week: weeks[weeks.length - 1]!.points, total, level: levelFor(total), weeks },
    changes,
    account: { since, carried, computedThrough },
    stale: !account || changes.length > 0 || account.computedThrough !== computedThrough,
  };
}

async function save(userId: string, { changes, account }: Plan): Promise<void> {
  await db
    .insert(pointAccounts)
    .values({ userId, ...account })
    // O ponto de partida nunca muda depois de gravado; só avança o último dia calculado.
    .onConflictDoUpdate({
      target: pointAccounts.userId,
      set: { computedThrough: sql`greatest(${pointAccounts.computedThrough}, excluded.computed_through)`, updatedAt: new Date() },
    });
  const worth = changes.filter((c) => c.points > 0);
  const empty = changes.filter((c) => c.points === 0).map((c) => c.date);
  if (worth.length > 0) {
    await db
      .insert(pointDays)
      .values(worth.map((c) => ({ userId, ...c })))
      .onConflictDoUpdate({ target: [pointDays.userId, pointDays.date], set: { points: sql`excluded.points` } });
  }
  if (empty.length > 0) await db.delete(pointDays).where(and(eq(pointDays.userId, userId), inArray(pointDays.date, empty)));
}

/**
 * Pontos da pessoa agora. O que mudou é gravado depois da resposta, sem atrasar a tela. Memorizado na
 * renderização: o botão da tela Hoje e as missões usam a mesma leitura.
 */
export const getPoints = cache(async (userId: string, profile: PointProfile, today: string): Promise<PointsSummary> => {
  const result = await plan(userId, profile, today);
  if (result.stale) afterResponse("pontos", () => save(userId, result));
  return result.summary;
});

/** O mesmo, gravando antes de responder (o ranking lê em seguida o que está no banco). */
export async function refreshPoints(userId: string, profile: PointProfile, today: string): Promise<PointsSummary> {
  const result = await plan(userId, profile, today);
  if (result.stale) await save(userId, result);
  return result.summary;
}

/* ------------------------------------ Ranking ------------------------------------ */

export type RankingRow = { position: number; nickname: string; points: number; me: boolean };

export type Ranking = {
  period: RankingPeriod;
  start: string;
  end: string;
  /** Primeiros lugares. Vazio quando há gente de menos para preservar o anonimato. */
  rows: RankingRow[];
  /** Posição da própria pessoa, mesmo fora dos primeiros lugares. */
  me: RankingRow | null;
  /** Poucos participantes com pontos no período: o ranking fica fechado. */
  tooFew: boolean;
};

export function periodRange(period: RankingPeriod, today: string): { start: string; end: string } {
  if (period === "mes") return { start: startOfMonth(today), end: endOfMonth(today) };
  const start = addDays(startOfWeek(today), period === "anterior" ? -7 : 0);
  return { start, end: addDays(start, 6) };
}

/** Participantes que podem aparecer hoje: maiores de idade, com a conta ativa. Sempre conferido no banco. */
const eligible = (today: string) => sql`
  u.kind = 'pessoa' and u.suspended_at is null and u.deletion_scheduled_for is null
  and u.birth_date is not null and u.birth_date <= (${today}::date - make_interval(years => ${ADULT_AGE}))`;

/**
 * Ranking do período. Sai daqui só apelido, posição e total: nada que identifique alguém nem diga de
 * onde vieram os pontos. Contas de teste só se comparam entre si.
 */
export async function getRanking(userId: string, period: RankingPeriod, today: string): Promise<Ranking> {
  const { start, end } = periodRange(period, today);
  const result = await db.execute<{ position: string | number; nickname: string; points: string | number; me: boolean; people: string | number }>(sql`
    with participantes as (
      select m.user_id, m.nickname
      from ranking_members m
      join users u on u.id = m.user_id
      where ${eligible(today)} and u.is_test = (select v.is_test from users v where v.id = ${userId})
    ),
    dias as (
      select d.user_id, d.points, row_number() over (partition by d.user_id order by d.points desc, d.date) as n
      from point_days d
      join participantes p on p.user_id = d.user_id
      where d.date between ${start}::date and ${end}::date
    ),
    totais as (select user_id, sum(points) as points from dias where n <= ${COUNTED_DAYS[period]} group by user_id),
    colocados as (
      select p.nickname, t.points, t.user_id = ${userId} as me, rank() over (order by t.points desc) as position, count(*) over () as people
      from totais t
      join participantes p on p.user_id = t.user_id
      where t.points > 0
    )
    select nickname, points, me, position, people from colocados
    where position <= ${RANKING_TOP} or me
    order by position, nickname
    limit ${RANKING_TOP * 5}
  `);
  const all = result.rows.map((r) => ({ position: Number(r.position), nickname: r.nickname, points: Number(r.points), me: r.me }));
  const tooFew = Number(result.rows[0]?.people ?? 0) < RANKING_MIN_PEOPLE;
  const me = all.find((r) => r.me) ?? null;
  return { period, start, end, tooFew, me: tooFew ? null : me, rows: tooFew ? [] : all.filter((r) => r.position <= RANKING_TOP) };
}

/** Apelido de quem participa (null = não participa). */
export async function rankingNickname(userId: string): Promise<string | null> {
  const [row] = await db.select({ nickname: rankingMembers.nickname }).from(rankingMembers).where(eq(rankingMembers.userId, userId)).limit(1);
  return row?.nickname ?? null;
}

const isUniqueViolation = (error: unknown) => ((error as { code?: string; cause?: { code?: string } } | null)?.code ?? (error as { cause?: { code?: string } } | null)?.cause?.code) === "23505";

/** Entra no ranking ou troca de apelido: sempre um sorteado, sem repetir o de ninguém. */
export async function joinRanking(userId: string): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const nickname = drawNickname((n) => randomInt(n));
    try {
      await db.insert(rankingMembers).values({ userId, nickname }).onConflictDoUpdate({ target: rankingMembers.userId, set: { nickname } });
      return nickname;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error; // apelido de outra pessoa: sorteia de novo
    }
  }
  throw new Error("Não foi possível sortear um apelido. Tente novamente.");
}

export async function leaveRanking(userId: string): Promise<void> {
  await db.delete(rankingMembers).where(eq(rankingMembers.userId, userId));
}

/**
 * Tarefa diária: atualiza os pontos de quem participa (registros feitos depois da última visita, como a
 * água enviada pela fila offline) e tira do ranking quem não pode mais estar nele.
 */
export async function refreshRanking(now = new Date(), limit = 2000): Promise<{ updated: number; removed: number }> {
  const today = zonedNow("America/Sao_Paulo", now).date;
  const removed = await db.execute(sql`delete from ranking_members m using users u where u.id = m.user_id and not (${eligible(today)})`);
  const members = await db
    .select({ userId: rankingMembers.userId, timezone: profiles.timezone, gymDays: profiles.gymDays, hydrationGoalMl: profiles.hydrationGoalMl })
    .from(rankingMembers)
    .innerJoin(profiles, eq(profiles.userId, rankingMembers.userId))
    .orderBy(asc(rankingMembers.joinedAt))
    .limit(limit);
  let updated = 0;
  for (let i = 0; i < members.length; i += 4) {
    await Promise.all(
      members.slice(i, i + 4).map(async ({ userId, ...profile }) => {
        await refreshPoints(userId, profile, zonedNow(profile.timezone, now).date);
        updated++;
      }),
    );
  }
  return { updated, removed: removed.rowCount ?? 0 };
}

/** Pontos na cópia dos dados da pessoa. */
export async function pointsExport(userId: string) {
  const [[account], days, [member]] = await Promise.all([
    db.select({ since: pointAccounts.since, carried: pointAccounts.carried }).from(pointAccounts).where(eq(pointAccounts.userId, userId)),
    db.select({ date: pointDays.date, points: pointDays.points }).from(pointDays).where(eq(pointDays.userId, userId)).orderBy(asc(pointDays.date)),
    db.select({ nickname: rankingMembers.nickname, joinedAt: rankingMembers.joinedAt }).from(rankingMembers).where(eq(rankingMembers.userId, userId)),
  ]);
  return { account: account ?? null, days, ranking: member ?? null };
}
