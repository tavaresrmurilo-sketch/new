import type { ReactNode } from "react";
import { BarSeries } from "@/components/charts/bar-series";
import { ChangeBars } from "@/components/charts/change-bars";
import { LineSeries } from "@/components/charts/line-series";
import { Spark } from "@/components/charts/spark";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Link from "@/components/ui/link";
import { formatDateShort } from "@/lib/dates";
import { changeDetail, EACH, favoriteDays, weeksWith, type BucketSize, type Change, type ExerciseTrend, type TrainingBucket } from "@/lib/training/evolution";
import { formatKg } from "@/lib/training/progress";

/** Os quatro gráficos de treino, iguais no relatório e na tela de evolução: frequência, cargas, repetições e desempenho. */
export type ChartBucket = Omit<TrainingBucket, "sessions"> & { sessions: number | null };

function bars(buckets: ChartBucket[], value: (b: ChartBucket) => number, today: string) {
  const now = (b: ChartBucket) => today >= b.start && today <= b.end;
  return {
    // Um dia ou semana que ainda não chegou fica sem barra (e não com zero).
    data: buckets.map((b) => ({ label: b.label, full: b.full, value: b.sessions === null ? null : value(b), emphasis: now(b) })),
    // Destaque para a semana ou o mês em andamento; num gráfico de dias, todos iguais.
    emphasisMode: buckets.some((b) => now(b) && b.start !== b.end),
  };
}

export function FrequencyCard({
  buckets,
  size,
  today,
  since,
  perWeek,
  weekdays,
  className,
}: {
  buckets: ChartBucket[];
  size: BucketSize;
  today: string;
  /** Primeiro dia da pessoa no app: semanas de antes dele não contam. */
  since: string;
  perWeek: number;
  weekdays: number[];
  className?: string;
}) {
  const days = favoriteDays(weekdays);
  const planned = size === "semana" && perWeek > 0 ? weeksWith(perWeek, buckets, today, since) : null;
  return (
    <Card className={className}>
      <CardHeader label="Frequência" title={`Treinos ${EACH[size]}`} />
      <CardBody>
        <BarSeries
          {...bars(buckets, (b) => b.sessions!, today)}
          unit={["treino", "treinos"]}
          line={size === "semana" && perWeek > 0 ? { y: perWeek, label: `Planejado: ${perWeek} por semana` } : undefined}
          tableCaption={`Treinos concluídos ${EACH[size]}`}
        />
        {planned && planned.of >= 2 && (
          <p className="mt-2 text-xs text-muted">
            {planned.hit} de {planned.of} semanas completas com {perWeek} {perWeek === 1 ? "treino ou mais" : "treinos ou mais"}.
          </p>
        )}
        {days && <p className="mt-1 text-xs text-muted">Dias em que você mais treina: {days}.</p>}
      </CardBody>
    </Card>
  );
}

export function RepsCard({ buckets, size, today, className }: { buckets: ChartBucket[]; size: BucketSize; today: string; className?: string }) {
  const [reps, sets] = buckets.reduce(([r, s], b) => [r + b.reps, s + b.sets], [0, 0]);
  return (
    <Card className={className}>
      <CardHeader label="Repetições" title={`Repetições ${EACH[size]}`} />
      <CardBody>
        {reps === 0 ? (
          <Nothing>Nenhuma repetição registrada neste período.</Nothing>
        ) : (
          <>
            <BarSeries
              {...bars(buckets, (b) => b.reps, today)}
              unit={["repetição", "repetições"]}
              axisFormat="compact"
              tableCaption={`Repetições ${EACH[size]}`}
            />
            <p className="mt-2 text-xs text-muted">
              {reps.toLocaleString("pt-BR")} no período, em {sets.toLocaleString("pt-BR")} {sets === 1 ? "série feita" : "séries feitas"}.
            </p>
          </>
        )}
      </CardBody>
    </Card>
  );
}

export function VolumeCard({ buckets, size, today, note, className }: { buckets: ChartBucket[]; size: BucketSize; today: string; note?: string; className?: string }) {
  if (buckets.every((b) => b.volumeKg === 0)) return null;
  return (
    <Card className={className}>
      <CardHeader label="Volume" title={`Carga × repetições ${EACH[size]}`} />
      <CardBody>
        <BarSeries
          {...bars(buckets, (b) => b.volumeKg, today)}
          unit="kg"
          axisFormat="kgCompact"
          tableCaption={`Volume ${EACH[size]} (kg)`}
        />
        {note && <p className="mt-2 text-xs text-muted">{note}</p>}
      </CardBody>
    </Card>
  );
}

export type LoadRow = {
  exerciseId: string;
  name: string;
  hint: string;
  now: number;
  /** De onde a carga partiu: "era 40 kg" (no período) ou "antes 40 kg" (período anterior). */
  before: string | null;
  points: Array<{ date: string; value: number }>;
};

const effort = (sessions: number | null, sets: number) => [sessions === null ? null : `${sessions} ${sessions === 1 ? "treino" : "treinos"}`, `${sets} ${sets === 1 ? "série" : "séries"}`].filter(Boolean).join(" · ");

/** Do primeiro ao último treino do período, a maior carga de cada exercício. */
export const loadsWithin = (trends: ExerciseTrend[]): LoadRow[] =>
  trends
    .filter((t) => t.loads.length > 0)
    .map((t) => ({
      exerciseId: t.exerciseId,
      name: t.name,
      hint: effort(t.sessions, t.sets),
      now: t.loads.at(-1)!.value,
      before: t.loads.length > 1 ? `era ${formatKg(t.loads[0]!.value)}` : null,
      points: t.loads,
    }));

/** A maior carga de cada exercício neste período e no anterior (períodos curtos demais para uma linha). */
export const loadsAgainst = (exercises: Array<{ exerciseId: string; name: string; sets: number; bestLoad: number | null; prevBestLoad: number | null }>): LoadRow[] =>
  exercises.flatMap((e) =>
    e.bestLoad === null ? [] : [{ exerciseId: e.exerciseId, name: e.name, hint: effort(null, e.sets), now: e.bestLoad, before: e.prevBestLoad === null ? null : `antes ${formatKg(e.prevBestLoad)}`, points: [] }],
  );

/** Cargas dos exercícios mais treinados: a linha do período e, em números, de onde partiu e onde está. */
export function LoadsCard({ rows, minor, limit = 6, hrefOf, children, className }: { rows: LoadRow[]; minor: boolean; limit?: number; hrefOf: (exerciseId: string) => string; children?: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader label="Cargas" title="Maior carga de cada exercício" />
      <CardBody>
        {rows.length === 0 ? (
          <Nothing>Nenhuma série com carga registrada neste período.</Nothing>
        ) : (
          <ul className="-my-1 divide-y divide-line">
            {rows.slice(0, limit).map((r) => (
              <li key={r.exerciseId}>
                <Link prefetch={false} href={hrefOf(r.exerciseId)} className="group flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fg group-hover:underline">{r.name}</span>
                    <span className="mt-0.5 block text-xs text-dim">{r.hint}</span>
                  </span>
                  {r.points.length > 1 && (
                    <span className="block w-20 shrink-0 sm:w-36 lg:w-56">
                      <Spark points={r.points} label={`Maior carga em ${r.points.length} dias, de ${formatDateShort(r.points[0]!.date)} a ${formatDateShort(r.points.at(-1)!.date)}`} />
                    </span>
                  )}
                  <span className="num min-w-16 shrink-0 text-right text-[15px] font-bold leading-tight text-fg">
                    {formatKg(r.now)}
                    {r.before && <span className="block font-sans text-xs font-normal text-dim">{r.before}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {children}
        {minor && rows.length > 0 && <p className="mt-3 text-xs leading-relaxed text-dim">As cargas são só o registro do que você fez. Aumentar peso não é meta: técnica, descanso e a orientação de um profissional vêm primeiro.</p>}
      </CardBody>
    </Card>
  );
}

export function PerformanceCard({
  buckets,
  performance,
  changes,
  from,
  before,
  limit = 6,
  className,
}: {
  buckets: Array<{ label: string; full: string }>;
  performance: Array<number | null>;
  changes: Change[];
  from: "periodo-anterior" | "comeco-do-periodo";
  /** Nome do período anterior ("semana anterior"), quando a comparação é com ele. */
  before: string;
  limit?: number;
  className?: string;
}) {
  const points = buckets.flatMap((b, i) => (performance[i] === null || performance[i] === undefined ? [] : [{ quando: b.label, valor: performance[i]! }]));
  const now = points.at(-1)?.valor ?? 100;
  const line = from === "comeco-do-periodo" && points.length >= 3 && changes.length > 0;
  const diff = Math.round((now - 100) * 10) / 10;
  const moved = changes.filter((c) => c.percent !== 0);
  const same = changes.filter((c) => c.percent === 0).map((c) => c.name);
  return (
    <Card className={className}>
      <CardHeader label="Desempenho" title={from === "periodo-anterior" ? `Em relação à ${before}` : "Ao longo do período"} />
      <CardBody>
        {changes.length === 0 ? (
          <Nothing>
            {from === "periodo-anterior"
              ? "Ainda não há exercícios em comum com a semana anterior para comparar."
              : "Repita um exercício em pelo menos dois treinos para ver como a sua melhor marca muda."}
          </Nothing>
        ) : (
          <>
            <div className={line ? "lg:grid lg:grid-cols-2 lg:gap-8" : undefined}>
              {line && (
                <div className="min-w-0">
                  <p className="mb-3 text-sm text-muted">
                    {diff === 0 ? (
                      <>Em média, as suas melhores marcas estão iguais às do começo do período.</>
                    ) : (
                      <>
                        Em média, as suas melhores marcas estão <span className="font-semibold text-fg">{Math.abs(diff).toLocaleString("pt-BR")}%</span> {diff > 0 ? "acima" : "abaixo"} do começo do período.
                        {diff < 0 && " Oscilar é normal: sono, recuperação e pausas contam."}
                      </>
                    )}
                  </p>
                  <LineSeries
                    data={points}
                    xKey="quando"
                    series={[{ key: "valor", label: "Desempenho médio" }]}
                    height={180}
                    line={{ y: 100, label: "100 = começo do período" }}
                    tableCaption="Desempenho médio dos exercícios (100 = começo do período)"
                  />
                </div>
              )}
              <div className={line ? "mt-5 min-w-0 border-t border-line pt-4 lg:mt-0 lg:border-t-0 lg:pt-0" : undefined}>
                {moved.length > 0 && <ChangeBars items={moved.slice(0, limit).map((c) => ({ key: c.exerciseId, name: c.name, percent: c.percent, detail: changeDetail(c) }))} />}
                {same.length > 0 && (
                  <p className={moved.length > 0 ? "mt-4 text-sm text-muted" : "text-sm text-muted"}>
                    <span className="font-semibold text-fg">Mesma marca</span> em {same.slice(0, limit).join(", ")}
                    {same.length > limit ? ` e mais ${same.length - limit}` : ""}.
                  </p>
                )}
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-dim">
              Cada exercício é comparado só com ele mesmo: pela força estimada (cálculo aproximado a partir da carga e das repetições) ou, sem carga, pelas repetições ou pelo tempo. Não faça testes de carga máxima sem a supervisão de um
              profissional.
            </p>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
