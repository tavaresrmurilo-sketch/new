import type { Metadata } from "next";
import { Suspense } from "react";
import { BarSeries } from "@/components/charts/bar-series";
import { LineSeries } from "@/components/charts/line-series";
import { StatTile } from "@/components/charts/stat-tile";
import { AskAssistant } from "@/components/features/ask-assistant";
import { ParamSelect } from "@/components/features/param-select";
import { FrequencyCard, LoadsCard, loadsWithin, PerformanceCard, RepsCard, VolumeCard } from "@/components/features/training-charts";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentNav } from "@/components/ui/segment-nav";
import { DumbbellIcon } from "@/components/ui/symbols";
import { getContext } from "@/lib/context";
import { getExerciseDays } from "@/lib/data/evolution";
import { getDoneSessions, getLoggedExercises, getStrengthBests } from "@/lib/data/training";
import { addDays, diffDays, formatDateBr, formatDateShort, startOfWeek } from "@/lib/dates";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { bucketIndex, byWeekday, changesWithin, performanceIndex, RANGES, rangeOf, trainingByBucket, trendsOf, type Bucket, type BucketSize, type ExerciseDay, type ExerciseTrend } from "@/lib/training/evolution";
import { MUSCLE_GROUP_LABEL } from "@/lib/training/exercise-library";
import { formatRecord, parseStoredRecords, RECORD_LABEL } from "@/lib/training/records";
import { TreinoNav } from "../_components/treino-nav";

export const metadata: Metadata = { title: "Evolução de força" };

const PATH = "/treino/evolucao";
const kg = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const sum = (rows: ExerciseDay[]) => Math.round(rows.reduce((a, r) => a + r.volumeKg, 0));

export default async function StrengthProgressPage({ searchParams }: PageProps<"/treino/evolucao">) {
  const sp = await searchParams;
  const { user, profile, today, age } = await getContext();
  const range = RANGES.find((r) => r.key === sp.periodo) ?? RANGES[0];
  // Os indicadores do alto comparam esta semana com a passada, qualquer que seja o período escolhido.
  const week = startOfWeek(today);
  const lastWeek = addDays(week, -7);
  const [logged, everySession, bests] = await Promise.all([getLoggedExercises(user.id), getDoneSessions(user.id), getStrengthBests(user.id)]);
  const { start, size, buckets } = rangeOf(range.key, today, everySession[0]?.date ?? null);
  const everyRow = await getExerciseDays(user.id, start < lastWeek ? start : lastWeek, today);

  const rows = everyRow.filter((r) => r.date >= start);
  const sessions = everySession.filter((s) => s.date >= start && s.date <= today);
  const training = trainingByBucket(rows, sessions, buckets);
  const trends = trendsOf(rows);

  const between = <T extends { date: string }>(list: T[], from: string, to: string) => list.filter((x) => x.date >= from && x.date <= to);
  const sameDay = addDays(lastWeek, diffDays(week, today));
  const [sessionsNow, sessionsThen] = [between(everySession, week, today), between(everySession, lastWeek, sameDay)];
  const [volumeNow, volumeThen] = [sum(between(everyRow, week, today)), sum(between(everyRow, lastWeek, sameDay))];
  const [lastCount, lastVolume] = [between(everySession, lastWeek, addDays(week, -1)).length, sum(between(everyRow, lastWeek, addDays(week, -1)))];
  const vs = "vs. mesmo período da semana passada";

  // O exercício escolhido ou, na falta, o mais treinado do período.
  const selected = logged.find((l) => l.id === sp.e) ?? logged.find((l) => l.id === trends[0]?.exerciseId) ?? logged[0];
  const trend = trends.find((t) => t.exerciseId === selected?.id);
  const hrefWith = (params: { e?: string; periodo: string }) => `${PATH}?${new URLSearchParams({ ...(params.e ? { e: params.e } : {}), ...(params.periodo === RANGES[0].key ? {} : { periodo: params.periodo }) })}`;
  // Recordes guardados em cada treino concluído (mais recentes primeiro).
  const recentRecords = [...sessions].reverse().flatMap((s) => parseStoredRecords(s.records).map((r) => ({ ...r, date: s.date, sessionId: s.id })));

  return (
    <div>
      <PageHeader eyebrow="Treino" title="Evolução de força" subtitle="Carga, volume e frequência a partir dos seus registros. Progrida aos poucos e com supervisão." />
      <TreinoNav />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Treinos nesta semana" value={sessionsNow.length} unit={`/ ${profile.gymDays.length}`} delta={{ value: sessionsNow.length - sessionsThen.length, label: vs }} />
        <StatTile
          label="Volume nesta semana"
          value={volumeNow.toLocaleString("pt-BR")}
          unit="kg"
          delta={sessionsThen.length || volumeNow ? { value: volumeNow - volumeThen, label: vs, neutral: true, format: (v) => `${kg(Math.abs(v))} kg` } : null}
        />
        <StatTile label="Semana passada" value={lastCount} unit={lastCount === 1 ? "treino" : "treinos"} hint={lastVolume > 0 ? `${lastVolume.toLocaleString("pt-BR")} kg de volume` : undefined} />
        <StatTile label={range.title} value={sessions.length} unit={sessions.length === 1 ? "treino" : "treinos"} />
      </div>

      {logged.length === 0 ? (
        <Card>
          <EmptyState
            icon={<DumbbellIcon />}
            title="Ainda sem dados de força"
            description="Conclua treinos marcando as séries com carga e repetições. Os gráficos aparecem a partir do primeiro registro."
            action={<LinkButton href="/treino">Ir para o treino de hoje</LinkButton>}
          />
        </Card>
      ) : (
        <>
          <SegmentNav label="Período dos gráficos" className="mb-4" items={RANGES.map((r) => ({ href: hrefWith({ e: typeof sp.e === "string" ? selected?.id : undefined, periodo: r.key }), label: r.label, active: r.key === range.key }))} />

          <Card id="exercicio" className="mb-4 scroll-mt-4">
            <CardHeader label="Progresso por exercício" title={selected?.name} />
            <CardBody>
              <Suspense>
                <ParamSelect
                  param="e"
                  value={selected?.id ?? ""}
                  label="Escolha o exercício"
                  options={logged.map((l) => ({ value: l.id, label: `${l.name} · ${MUSCLE_GROUP_LABEL[l.muscleGroup as keyof typeof MUSCLE_GROUP_LABEL] ?? l.muscleGroup} (${l.sessions})` }))}
                  className="mb-5 max-w-md"
                />
              </Suspense>
              {trend && trend.marks.length > 0 ? (
                <ExerciseCharts trend={trend} days={rows.filter((r) => r.exerciseId === trend.exerciseId && r.sets > 0)} buckets={buckets} size={size} />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-4">
                  <p className="text-sm text-muted">{trend ? "As séries deste exercício foram marcadas sem carga, repetições ou tempo." : "Nenhuma série deste exercício neste período."}</p>
                  {!trend && range.key !== "tudo" && (
                    <LinkButton href={hrefWith({ e: selected?.id, periodo: "tudo" })} variant="secondary" size="sm" scroll={false}>
                      Ver desde o começo
                    </LinkButton>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}

      {logged.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <PerformanceCard className="min-w-0 lg:col-span-2" buckets={buckets} performance={performanceIndex(trends, buckets)} changes={changesWithin(trends)} from="comeco-do-periodo" before="" />
          <LoadsCard className="min-w-0 lg:col-span-2" rows={loadsWithin(trends)} minor={isMinorOrUnknown(age)} hrefOf={(id) => `${hrefWith({ e: id, periodo: range.key })}#exercicio`} />
          <FrequencyCard className="min-w-0" buckets={training} size={size} today={today} since={everySession[0]?.date ?? today} perWeek={profile.gymDays.length} weekdays={byWeekday(sessions)} />
          <RepsCard className="min-w-0" buckets={training} size={size} today={today} />
          <VolumeCard className="min-w-0 lg:col-span-2" buckets={training} size={size} today={today} note={`${size === "semana" ? "Semana atual" : "Mês atual"} em destaque. Aumentos graduais de volume reduzem o risco de lesão.`} />
        </div>
      )}

      {logged.length > 0 && <AskAssistant className="mt-6" questions={[...(selected ? [`Minha evolução: ${selected.name}`] : []), "Onde eu mais evoluí?", "Onde estou parado?", "O que estou deixando de treinar?"]} />}

      {recentRecords.length > 0 && (
        <Card className="mt-4">
          <CardHeader label="Recordes pessoais" title={`Batidos ${WHEN[range.key]}`} />
          <CardBody className="pt-2">
            <ul className="divide-y divide-line">
              {recentRecords.slice(0, 12).map((r) => (
                <li key={`${r.sessionId}-${r.exerciseId}-${r.kind}`} className="flex items-baseline justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] text-fg">{r.name}</p>
                    <p className="mt-0.5 text-xs text-dim">
                      {RECORD_LABEL[r.kind]} · {formatDateShort(r.date)}
                    </p>
                  </div>
                  <p className="num shrink-0 text-right text-[15px] font-semibold tabular-nums text-fg">{formatRecord(r)}</p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      {bests.length > 0 && (
        <Card className="mt-4">
          <CardHeader label="Recordes de força" title="Melhor série por exercício" />
          <CardBody className="pt-2">
            <ul className="divide-y divide-line">
              {bests.map((b) => (
                <li key={b.exerciseId} className="flex items-baseline justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] text-fg">{b.name}</p>
                    <p className="mt-0.5 text-xs text-dim">
                      1RM est. {kg(b.e1rm)} kg · {formatDateShort(b.date)}
                    </p>
                  </div>
                  <p className="num shrink-0 text-lg font-bold tabular-nums text-fg">
                    {kg(b.bestLoad)} kg <span className="text-muted">× {b.reps}</span>
                  </p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

const WHEN = { "12s": "nas últimas 12 semanas", "6m": "nos últimos 6 meses", "1a": "no último ano", tudo: "desde o começo" } as const;

/** A história de um exercício: carga e força estimada ou, sem carga, repetições ou tempo da melhor série; e as repetições por semana. */
function ExerciseCharts({ trend, days, buckets, size }: { trend: ExerciseTrend; days: ExerciseDay[]; buckets: Bucket[]; size: BucketSize }) {
  const [first, last] = [trend.marks[0]!, trend.marks.at(-1)!];
  const change = first.date === last.date ? null : Math.round((last.value - first.value) * 10) / 10;
  // Exercícios longos (esteira, bicicleta) em minutos; pranchas e isometrias em segundos.
  const inMinutes = trend.kind === "tempo" && Math.max(...trend.marks.map((m) => m.value)) >= 300;
  const reps = buckets.map((b) => days.filter((d) => d.date >= b.start && d.date <= b.end).reduce((a, d) => a + d.reps, 0));
  const lastUsed = bucketIndex(buckets, last.date);
  return (
    <>
      {trend.kind === "forca" && change !== null && (
        <p className="mb-4 text-sm text-muted">
          {change > 0 ? (
            <>
              1RM estimado subiu <span className="font-semibold text-ok">+{kg(change)} kg</span> desde {formatDateBr(first.date)}.
            </>
          ) : change < 0 ? (
            <>
              1RM estimado está <span className="font-semibold text-fg">{kg(Math.abs(change))} kg</span> abaixo do registro de {formatDateBr(first.date)}. Oscilações são normais: sono, recuperação e técnica contam.
            </>
          ) : (
            <>1RM estimado estável desde {formatDateBr(first.date)}.</>
          )}
        </p>
      )}
      {trend.kind === "forca" ? (
        <LineSeries
          data={days.map((d) => ({ date: d.date, bestLoad: d.bestLoad, e1rm: d.e1rm }))}
          xKey="date"
          xFormat="dateShort"
          series={[
            { key: "bestLoad", label: "Maior carga do treino" },
            { key: "e1rm", label: "1RM estimado (referência)" },
          ]}
          format="kg"
          unit="kg"
          height={240}
          tableCaption={`Cargas por treino: ${trend.name}`}
        />
      ) : (
        <>
          <p className="mb-3 text-sm font-semibold text-fg">{trend.kind === "tempo" ? "Tempo da melhor série" : "Repetições da melhor série"}</p>
          <LineSeries
            data={trend.marks.map((m) => ({ date: m.date, melhor: inMinutes ? m.value / 60 : m.value }))}
            xKey="date"
            xFormat="dateShort"
            series={[{ key: "melhor", label: "Melhor série" }]}
            format={inMinutes ? "decimal" : "int"}
            unit={trend.kind === "tempo" ? (inMinutes ? "min" : "s") : ["repetição", "repetições"]}
            tableCaption={`Melhor série por treino: ${trend.name}`}
          />
        </>
      )}
      {reps.some((r) => r > 0) && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="mb-3 text-sm font-semibold text-fg">Repetições {size === "semana" ? "por semana" : "por mês"}</p>
          <BarSeries
            data={buckets.map((b, i) => ({ label: b.label, full: b.full, value: i > lastUsed ? null : reps[i]!, emphasis: i === buckets.length - 1 }))}
            emphasisMode
            height={160}
            unit={["repetição", "repetições"]}
            axisFormat="compact"
            tableCaption={`Repetições: ${trend.name}`}
          />
        </div>
      )}
      {trend.kind === "forca" && (
        <p className="mt-4 text-xs leading-relaxed text-dim">
          O 1RM estimado (fórmula de Epley) é só uma referência de progresso calculada das suas séries. Não faça testes de carga máxima sem a supervisão de um profissional.
        </p>
      )}
    </>
  );
}
