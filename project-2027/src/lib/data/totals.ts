import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import type { Totals } from "@/lib/gamification/engine";

type Row = { until: string } & Record<keyof Totals, string | number | null>;

/** Totais da pessoa até cada uma das datas (inclusive), numa única consulta. */
async function loadTotals(userId: string, waterGoalMl: number, dates: string[]): Promise<Map<string, Totals>> {
  const result = await db.execute<Row>(sql`
    select
      to_char(ate.dia, 'YYYY-MM-DD') as "until",
      (select count(distinct date) from workout_sessions where user_id = ${userId} and status = 'concluida' and date <= ate.dia) as "workoutDays",
      (select count(distinct date) from mobility_logs where user_id = ${userId} and date <= ate.dia) as "mobilityDays",
      (select count(*) from rest_days where user_id = ${userId} and date <= ate.dia) as "restDays",
      (select count(*) from (select date from hydration_logs where user_id = ${userId} and date <= ate.dia group by date having sum(amount_ml) >= ${waterGoalMl}) t) as "waterDays",
      (select count(*) from habit_logs where user_id = ${userId} and date <= ate.dia) as "habitChecks",
      (select count(*) from wellness_checkins where user_id = ${userId} and date <= ate.dia) as "checkins",
      (select count(*) from sleep_logs where user_id = ${userId} and date <= ate.dia) as "sleepLogs",
      (select count(distinct date) from food_entries where user_id = ${userId} and date <= ate.dia) as "diaryDays",
      (select coalesce(sum(jsonb_array_length(records)), 0) from workout_sessions where user_id = ${userId} and status = 'concluida' and date <= ate.dia) as "records",
      (select count(*) from referrals where referrer_id = ${userId} and status = 'valida' and decided_at < ate.dia + 1) as "validReferrals"
    from (values ${sql.join(dates.map((d) => sql`(${d}::date)`), sql`, `)}) ate(dia)
  `);
  return new Map(
    result.rows.map((row) => {
      const n = (k: keyof Totals) => Number(row[k] ?? 0);
      return [
        row.until,
        {
          workoutDays: n("workoutDays"),
          mobilityDays: n("mobilityDays"),
          restDays: n("restDays"),
          waterDays: n("waterDays"),
          habitChecks: n("habitChecks"),
          checkins: n("checkins"),
          sleepLogs: n("sleepLogs"),
          diaryDays: n("diaryDays"),
          records: n("records"),
          validReferrals: n("validReferrals"),
        },
      ];
    }),
  );
}

type Batch = { dates: Set<string>; rows: Promise<Map<string, Totals>> };
const waiting = new Map<string, Batch>();

/**
 * Totais da pessoa até a data informada (inclusive): base das conquistas. Pedidos do mesmo instante (hoje
 * e uma semana atrás) saem numa consulta só, como em ./batch: por pessoa, e nada fica guardado depois.
 */
export async function getActivityTotals(userId: string, waterGoalMl: number, until: string): Promise<Totals> {
  const key = `${userId}:${waterGoalMl}`;
  let batch = waiting.get(key);
  if (!batch) {
    const dates = new Set<string>();
    batch = {
      dates,
      rows: new Promise((resolve, reject) => {
        setImmediate(() => {
          waiting.delete(key);
          loadTotals(userId, waterGoalMl, [...dates]).then(resolve, reject);
        });
      }),
    };
    waiting.set(key, batch);
  }
  batch.dates.add(until);
  return (await batch.rows).get(until)!;
}
