import { ArrowRight, ChevronLeft, ChevronRight, Download, Lightbulb, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarSeries } from "@/components/charts/bar-series";
import { StatTile, type Delta } from "@/components/charts/stat-tile";
import { FrequencyCard, LoadsCard, loadsAgainst, loadsWithin, PerformanceCard, RepsCard } from "@/components/features/training-charts";
import { WeekStrip } from "@/components/features/week-strip";
import { ShareButton } from "@/components/gamification/share-button";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SegmentNav } from "@/components/ui/segment-nav";
import { trackFeature } from "@/lib/activity";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getPeriodReport, type PeriodReport } from "@/lib/data/reports";
import { formatDateShort, formatDuration, weekdayOf, weekdayShort } from "@/lib/dates";
import { plural } from "@/lib/plural";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { PERIOD, periodFrom, reportHighlights, type PeriodKind } from "@/lib/reports";
import { formatKg } from "@/lib/training/progress";
import { formatRecord } from "@/lib/training/records";
import { EvoNav } from "../_components/evo-nav";

export const metadata: Metadata = { title: "Relatórios" };

const PATH = "/evolucao/relatorio";
const KINDS = Object.keys(PERIOD) as PeriodKind[];

export default async function ReportPage({ searchParams }: PageProps<"/evolucao/relatorio">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const { user, profile, today, sleep, age } = await getContext();
  const period = periodFrom({ periodo: one(sp.periodo), semana: one(sp.semana), mes: one(sp.mes), fim: one(sp.fim) }, today);
  const [report] = await Promise.all([getPeriodReport(user.id, profile, period, sleep), trackFeature(user.id, "relatorio")]);
  const { current, previous } = report;
  const words = PERIOD[period.kind];
  const minor = isMinorOrUnknown(age);
  const isWeek = period.kind === "semana";

  // Sem o período anterior no app (conta nova), não há com o que comparar.
  const vs = current.complete ? `vs. ${words.before}` : `vs. mesmos dias ${words.ofBefore}`;
  const delta = (a: number | null, b: number | null, opts: Partial<Delta> = {}): Delta | null =>
    !report.comparable || a === null || b === null || (a === 0 && b === 0) ? null : { value: Math.round((a - b) * 10) / 10, label: vs, ...opts };
  const count = (v: number) => v.toLocaleString("pt-BR");

  const items = reportHighlights(current, profile.hydrationGoalMl, sleep);
  const habitPct = current.habitsTarget > 0 ? Math.round((current.habitsDone / current.habitsTarget) * 100) : null;
  const prevHabitPct = previous.habitsTarget > 0 ? Math.round((previous.habitsDone / previous.habitsTarget) * 100) : null;
  const perWeek = Math.round((current.sessionsDone / Math.max(1, report.daysUsed / 7)) * 10) / 10;

  return (
    <div>
      <PageHeader eyebrow="Evolução" title={words.title} subtitle="Um resumo honesto do período, feito só com o que você registrou." />
      <EvoNav />

      <SegmentNav
        label="Período do relatório"
        className="mb-4"
        items={KINDS.map((kind) => ({ href: kind === "semana" ? PATH : `${PATH}?periodo=${kind}`, label: PERIOD[kind].tab, active: kind === period.kind }))}
      />

      <div className="mb-4 flex items-center justify-between gap-3">
        <Link href={`${PATH}?${period.previousQuery}`} scroll={false} className={buttonClasses("secondary", "icon")} aria-label={words.previous}>
          <ChevronLeft className="size-4" />
        </Link>
        <div className="text-center">
          <p className="num text-xl font-bold uppercase text-fg">{period.label}</p>
          <p className="text-xs text-muted">{period.complete ? words.done : `Em andamento · ${period.elapsedDays} de ${period.totalDays} dias`}</p>
        </div>
        {period.nextQuery ? (
          <Link href={`${PATH}?${period.nextQuery}`} scroll={false} className={buttonClasses("secondary", "icon")} aria-label={words.next}>
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className="size-11" aria-hidden />
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <a href={`/api/relatorios/pdf?${period.query}`} download className={buttonClasses("primary", "sm")}>
          <Download className="size-4" /> Baixar PDF
        </a>
        <ShareButton text={report.shareText} />
        <p className="w-full text-xs text-dim">Compartilhar é opcional e envia só este texto: “{report.shareText}”</p>
      </div>

      <Card className="mb-4">
        <CardHeader label="Destaques" title={items.length === 0 ? "Sem registros neste período" : "O que o período mostrou"} />
        <CardBody className="pt-2">
          {items.length === 0 ? (
            <p className="text-sm text-muted">Registre treinos, sono, água e check-ins para o relatório ganhar vida.</p>
          ) : (
            <ul className="space-y-2.5">
              {items.map((h) => (
                <li key={h.text} className="flex gap-3 text-[15px] leading-relaxed">
                  <span className={cn("mt-2 size-2 shrink-0 rounded-full", h.tone === "ok" ? "bg-ok" : h.tone === "warn" ? "bg-warn" : "bg-accent")} />
                  <span className="text-fg/90">{h.text}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <SectionTitle>Treino</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile label="Treinos" value={current.sessionsDone} unit={current.sessionsPlanned ? `/ ${current.sessionsPlanned}` : undefined} delta={delta(current.sessionsDone, previous.sessionsDone)} />
        <StatTile label="Frequência" value={perWeek.toLocaleString("pt-BR")} unit="por semana" hint={current.trainingMinutes ? `${formatDuration(current.trainingMinutes)} de treino` : undefined} />
        <StatTile label="Séries" value={count(current.setsDone)} delta={delta(current.setsDone, previous.setsDone)} hint={report.completion !== null ? `${report.completion}% das séries dos treinos feitos` : undefined} />
        <StatTile label="Repetições" value={count(report.repsDone)} delta={delta(report.repsDone, report.prevRepsDone)} />
        <StatTile label="Volume" value={count(current.volumeKg)} unit="kg" delta={delta(current.volumeKg, previous.volumeKg, { neutral: true, format: (v) => `${count(Math.abs(v))} kg` })} />
        <StatTile
          label="Esforço médio"
          value={current.avgEffort !== null ? current.avgEffort.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}
          unit={current.avgEffort !== null ? "/10" : undefined}
          hint={current.avgEffort === null ? "Informado ao concluir o treino" : undefined}
        />
      </div>

      {/* No celular, um embaixo do outro; em telas largas, dois a dois. */}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        {isWeek ? (
          <Card className="min-w-0">
            <CardHeader label="Frequência" title="Treinos da semana" />
            <CardBody>
              <WeekStrip days={report.days.map((d) => ({ date: d.date, gymPlanned: d.planned, workoutDone: d.done, rest: d.rest, habits: null }))} today={today} />
            </CardBody>
          </Card>
        ) : (
          <FrequencyCard className="min-w-0" buckets={report.training} size={period.bucket} today={today} since={report.since} perWeek={profile.gymDays.length} weekdays={report.weekdays} />
        )}
        <RepsCard className="min-w-0" buckets={report.training} size={period.bucket} today={today} />
        <LoadsCard className="min-w-0 lg:col-span-2" rows={isWeek ? loadsAgainst(report.exercises) : loadsWithin(report.trends)} minor={minor} hrefOf={(id) => `/treino/evolucao?e=${id}${LONGER[period.kind]}`}>
          {report.exercises.length > 0 && <ExerciseTable exercises={report.exercises} />}
        </LoadsCard>
        <PerformanceCard className="min-w-0 lg:col-span-2" buckets={report.training} performance={report.performance} changes={report.changes} from={report.changesFrom} before={words.before} />
      </div>

      <Card className="mt-3">
        <CardHeader label="Conquistas" title="O que você conquistou" icon={<Trophy className="size-3.5" />} />
        <CardBody>
          <div className={cn("grid gap-3", minor ? "grid-cols-2" : "grid-cols-3")}>
            <StatTile label="Dias ativos" value={report.activeDays} unit={`/ ${report.daysUsed}`} delta={delta(report.activeDays, report.prevActiveDays)} />
            <StatTile label="Recordes" value={report.records.length} />
            {/* O programa de convites é só para adultos. */}
            {!minor && <StatTile label="Convites" value={report.invitesValidated} unit={report.invitesValidated === 1 ? "validado" : "validados"} />}
          </div>
          {report.records.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {report.records.slice(-10).reverse().map((r, i) => (
                <li key={`${r.exerciseId}-${r.kind}-${i}`} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <Badge tone="gold">{formatDateShort(r.date)}</Badge>
                  <span className="font-medium text-fg">{r.name}</span>
                  <span className="text-muted">{formatRecord(r)}</span>
                </li>
              ))}
            </ul>
          )}
          {report.records.length > 10 && <p className="mt-3 text-xs text-dim">Os 10 mais recentes, de {count(report.records.length)} no período.</p>}
          <Link href="/evolucao/conquistas" className="-mb-2 mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-accent-bright hover:underline">
            Ver nível, medalhas e desafios
          </Link>
        </CardBody>
      </Card>

      {isWeek && (
        <Card className="mt-3">
          <CardHeader
            label="Sono"
            title="Horas por noite"
            action={
              <Badge tone="accent">
                Faixa ideal {sleep.min}–{sleep.max} h
              </Badge>
            }
          />
          <CardBody>
            {report.sleepByDay.every((d) => d.hours === null) ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-4">
                <p className="text-sm text-muted">Nenhuma noite registrada nesta semana.</p>
                <Link href="/recuperacao/sono" className={buttonClasses("secondary", "sm")}>
                  Registrar sono
                </Link>
              </div>
            ) : (
              <BarSeries
                data={report.sleepByDay.map((d) => ({ label: weekdayShort(weekdayOf(d.date)), value: d.hours, full: formatDateShort(d.date) }))}
                band={{ from: sleep.min, to: sleep.max, label: `Faixa recomendada: ${sleep.text}` }}
                format="hours"
                unit=""
                yDomain={[0, 12]}
                tableCaption="Horas de sono por noite"
              />
            )}
          </CardBody>
        </Card>
      )}

      <SectionTitle>Recuperação</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Sono médio"
          value={current.sleepAvgMin !== null ? formatDuration(current.sleepAvgMin) : "—"}
          delta={delta(current.sleepAvgMin, previous.sleepAvgMin, { format: (v) => `${Math.round(Math.abs(v))} min` })}
          hint={`${current.nightsInRange} de ${current.nightsLogged} noites na faixa`}
        />
        <StatTile
          label="Prontidão média"
          value={current.readinessAvg !== null ? Math.round(current.readinessAvg) : "—"}
          unit={current.readinessAvg !== null ? "/100" : undefined}
          delta={delta(current.readinessAvg, previous.readinessAvg)}
          hint={plural(current.checkins, "check-in", "check-ins")}
        />
        <StatTile
          label="Água (média)"
          value={current.hydrationAvgMl !== null ? (current.hydrationAvgMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}
          unit={current.hydrationAvgMl !== null ? "L/dia" : undefined}
          hint={`${plural(current.hydrationDaysOnGoal, "dia", "dias")} na meta`}
        />
        <StatTile label="Mobilidade" value={count(current.mobilityMinutes)} unit="min" delta={delta(current.mobilityMinutes, previous.mobilityMinutes)} hint={current.painDays ? `${plural(current.painDays, "dia", "dias")} com dor` : undefined} />
      </div>

      <SectionTitle>Rotina e hábitos</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Hábitos" value={habitPct !== null ? habitPct : "—"} unit={habitPct !== null ? "%" : undefined} delta={delta(habitPct, prevHabitPct, { format: (v) => `${Math.abs(v)} p.p.` })} />
        <StatTile label="Tarefas concluídas" value={current.tasksCompleted} delta={delta(current.tasksCompleted, previous.tasksCompleted)} />
        <StatTile label="Dias de descanso" value={current.restDays} hint="Descanso também faz parte da evolução" />
        <StatTile label="Diário" value={current.journalEntries} unit={current.journalEntries === 1 ? "registro" : "registros"} delta={delta(current.journalEntries, previous.journalEntries)} />
      </div>

      <Card className="mt-6">
        <CardHeader label="Sugestões" title="Para o próximo período" icon={<Lightbulb className="size-3.5" />} />
        <CardBody>
          <ul className="space-y-3">
            {report.suggestions.map((s) => (
              <li key={s.text} className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-60 flex-1 text-[15px] leading-relaxed text-fg/90">{s.text}</p>
                <Link href={s.href} className={buttonClasses("ghost", "sm", "shrink-0")}>
                  {s.cta} <ArrowRight className="size-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <p className="mt-6 text-xs leading-relaxed text-dim">
        {report.comparable
          ? `Comparações usam ${current.complete ? `os mesmos números ${words.ofBefore}` : `os mesmos ${period.elapsedDays} primeiros dias ${words.ofBefore}`}.`
          : "As comparações com o período anterior começam quando houver um período anterior no app."}{" "}
        Nenhum número é estimado, a não ser a força estimada: o que não foi registrado aparece como “—”.
      </p>
    </div>
  );
}

/** Ao abrir um exercício, a tela de evolução começa num recorte do mesmo tamanho. */
const LONGER: Record<PeriodKind, string> = { semana: "", mes: "", trimestre: "", ano: "&periodo=1a" };

/** A mesma informação das cargas em tabela, com a força estimada e o período anterior. */
function ExerciseTable({ exercises }: { exercises: PeriodReport["exercises"] }) {
  const right = "px-1 py-2 text-right";
  return (
    <details className="group mt-3">
      <summary className="inline-flex min-h-8 cursor-pointer items-center text-xs font-semibold text-muted hover:text-fg">Ver exercícios do período em tabela</summary>
      <div className="relative -mx-1 mt-1 overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <caption className="sr-only">Melhor carga e força estimada de cada exercício, comparadas ao período anterior</caption>
          <thead>
            <tr className="text-left text-xs text-dim">
              <th scope="col" className="px-1 py-2 font-semibold">
                Exercício
              </th>
              {["Séries", "Repetições", "Maior carga", "Força estimada", "Antes"].map((h) => (
                <th key={h} scope="col" className={`${right} font-semibold`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {exercises.map((e) => {
              const up = e.bestLoad !== null && e.prevBestLoad !== null && e.bestLoad > e.prevBestLoad;
              return (
                <tr key={e.exerciseId}>
                  <th scope="row" className="px-1 py-2 text-left font-medium text-fg">
                    {e.name}
                  </th>
                  <td className={`${right} tabular-nums text-muted`}>{e.sets}</td>
                  <td className={`${right} tabular-nums text-muted`}>{e.reps > 0 ? e.reps.toLocaleString("pt-BR") : "—"}</td>
                  <td className={`${right} tabular-nums text-fg`}>
                    {e.bestLoad !== null ? formatKg(e.bestLoad) : "—"}
                    {up && (
                      <span className="ml-1 text-xs font-semibold text-ok">
                        ↑<span className="sr-only"> maior que antes</span>
                      </span>
                    )}
                  </td>
                  <td className={`${right} tabular-nums text-muted`}>{e.bestE1rm !== null ? formatKg(e.bestE1rm) : "—"}</td>
                  <td className={`${right} tabular-nums text-dim`}>{e.prevBestLoad !== null ? formatKg(e.prevBestLoad) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-dim">Força estimada: cálculo aproximado da carga para 1 repetição, só para comparar a sua própria evolução.</p>
    </details>
  );
}
