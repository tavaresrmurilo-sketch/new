import { ArrowRight, ChevronLeft, ChevronRight, Download, Lightbulb, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarSeries } from "@/components/charts/lazy";
import { StatTile, type Delta } from "@/components/charts/stat-tile";
import { ShareButton } from "@/components/gamification/share-button";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { trackFeature } from "@/lib/activity";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getPeriodReport } from "@/lib/data/reports";
import { addDays, addMonths, formatDateShort, formatDuration, weekdayOf, weekdayShort } from "@/lib/dates";
import { monthPeriod, reportHighlights, weekPeriod } from "@/lib/reports";
import { formatKg } from "@/lib/training/progress";
import { EvoNav } from "../_components/evo-nav";

export const metadata: Metadata = { title: "Relatórios" };

export default async function ReportPage({ searchParams }: PageProps<"/evolucao/relatorio">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const { user, profile, today, sleep } = await getContext();
  const isMonth = one(sp.periodo) === "mes";
  const period = isMonth ? monthPeriod(one(sp.mes), today) : weekPeriod(one(sp.semana) ?? today, today);
  const [report] = await Promise.all([getPeriodReport(user.id, profile, period, sleep), trackFeature(user.id, "relatorio")]);
  const { current, previous } = report;

  const vs = current.complete ? (isMonth ? "vs. mês anterior" : "vs. semana anterior") : isMonth ? "vs. mesmos dias do mês anterior" : "vs. mesmos dias da semana anterior";
  const delta = (a: number | null, b: number | null, opts: Partial<Delta> = {}): Delta | null =>
    a === null || b === null || (a === 0 && b === 0) ? null : { value: Math.round((a - b) * 10) / 10, label: vs, ...opts };

  const prevHref = isMonth ? `/evolucao/relatorio?periodo=mes&mes=${addMonths(period.start, -1).slice(0, 7)}` : `/evolucao/relatorio?semana=${addDays(period.start, -7)}`;
  const nextHref = isMonth ? `/evolucao/relatorio?periodo=mes&mes=${addMonths(period.start, 1).slice(0, 7)}` : `/evolucao/relatorio?semana=${addDays(period.start, 7)}`;
  const items = reportHighlights(current, profile.hydrationGoalMl, sleep);
  const habitPct = current.habitsTarget > 0 ? Math.round((current.habitsDone / current.habitsTarget) * 100) : null;
  const prevHabitPct = previous.habitsTarget > 0 ? Math.round((previous.habitsDone / previous.habitsTarget) * 100) : null;
  const perWeek = Math.round((current.sessionsDone / Math.max(1, period.elapsedDays / 7)) * 10) / 10;

  return (
    <div>
      <PageHeader eyebrow="Evolução" title={isMonth ? "Relatório mensal" : "Relatório semanal"} subtitle="Um resumo honesto do período, feito só com o que você registrou." />
      <EvoNav />

      <nav aria-label="Período do relatório" className="mb-4 flex w-max gap-1 rounded-2xl border border-line bg-surface p-1">
        {[
          { href: "/evolucao/relatorio", label: "Semana", active: !isMonth },
          { href: "/evolucao/relatorio?periodo=mes", label: "Mês", active: isMonth },
        ].map((t) => (
          <Link key={t.label} href={t.href} aria-current={t.active ? "page" : undefined} className={cn("rounded-xl px-4 py-2 text-sm font-semibold", t.active ? "bg-surface-3 text-fg" : "text-muted hover:text-fg")}>
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="mb-4 flex items-center justify-between gap-3">
        <Link href={prevHref} className={buttonClasses("secondary", "icon")} aria-label={isMonth ? "Mês anterior" : "Semana anterior"}>
          <ChevronLeft className="size-4" />
        </Link>
        <div className="text-center">
          <p className="num text-xl font-bold uppercase text-fg">{period.label}</p>
          <p className="text-xs text-muted">{period.complete ? (isMonth ? "Mês completo" : "Semana completa") : `Em andamento · ${period.elapsedDays} de ${period.totalDays} dias`}</p>
        </div>
        {period.complete ? (
          <Link href={nextHref} className={buttonClasses("secondary", "icon")} aria-label={isMonth ? "Próximo mês" : "Próxima semana"}>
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
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Treinos" value={current.sessionsDone} unit={current.sessionsPlanned ? `/ ${current.sessionsPlanned}` : undefined} delta={delta(current.sessionsDone, previous.sessionsDone)} />
        <StatTile label="Frequência" value={perWeek.toLocaleString("pt-BR")} unit="por semana" hint={current.trainingMinutes ? `${formatDuration(current.trainingMinutes)} de treino` : undefined} />
        <StatTile label="Séries" value={current.setsDone} delta={delta(current.setsDone, previous.setsDone)} />
        <StatTile
          label="Volume"
          value={current.volumeKg.toLocaleString("pt-BR")}
          unit="kg"
          delta={delta(current.volumeKg, previous.volumeKg, { format: (v) => `${Math.abs(v).toLocaleString("pt-BR")} kg` })}
          hint={current.avgEffort !== null ? `Esforço médio ${current.avgEffort.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/10` : undefined}
        />
      </div>

      {isMonth && report.weekly.length > 0 && (
        <Card className="mt-3">
          <CardHeader label="Frequência" title="Treinos por semana" />
          <CardBody>
            <BarSeries data={report.weekly.map((w) => ({ label: formatDateShort(w.weekStart), value: w.sessions, full: `Semana de ${formatDateShort(w.weekStart)}` }))} format="int" unit="" yDomain={[0, "auto"]} tableCaption="Treinos concluídos por semana" />
          </CardBody>
        </Card>
      )}

      <Card className="mt-3">
        <CardHeader label="Evolução" title="Exercícios do período" />
        <CardBody>
          {report.exercises.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma série com carga registrada neste período.</p>
          ) : (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <caption className="sr-only">Melhor carga e força estimada de cada exercício, comparadas ao período anterior</caption>
                <thead>
                  <tr className="text-left text-xs text-dim">
                    <th scope="col" className="px-1 py-2 font-semibold">
                      Exercício
                    </th>
                    <th scope="col" className="px-1 py-2 text-right font-semibold">
                      Séries
                    </th>
                    <th scope="col" className="px-1 py-2 text-right font-semibold">
                      Maior carga
                    </th>
                    <th scope="col" className="px-1 py-2 text-right font-semibold">
                      Força estimada
                    </th>
                    <th scope="col" className="px-1 py-2 text-right font-semibold">
                      Antes
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {report.exercises.map((e) => {
                    const up = e.bestLoad !== null && e.prevBestLoad !== null && e.bestLoad > e.prevBestLoad;
                    return (
                      <tr key={e.exerciseId}>
                        <th scope="row" className="px-1 py-2 text-left font-medium text-fg">
                          {e.name}
                        </th>
                        <td className="px-1 py-2 text-right tabular-nums text-muted">{e.sets}</td>
                        <td className="px-1 py-2 text-right tabular-nums text-fg">
                          {e.bestLoad !== null ? formatKg(e.bestLoad) : "—"}
                          {up && (
                            <span className="ml-1 text-xs font-semibold text-ok">
                              ↑<span className="sr-only"> maior que antes</span>
                            </span>
                          )}
                        </td>
                        <td className="px-1 py-2 text-right tabular-nums text-muted">{e.bestE1rm !== null ? formatKg(e.bestE1rm) : "—"}</td>
                        <td className="px-1 py-2 text-right tabular-nums text-dim">{e.prevBestLoad !== null ? formatKg(e.prevBestLoad) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-dim">Força estimada: cálculo aproximado da carga para 1 repetição, só para comparar a sua própria evolução.</p>
        </CardBody>
      </Card>

      <Card className="mt-3">
        <CardHeader label="Conquistas" title="O que você conquistou" icon={<Trophy className="size-3.5" />} />
        <CardBody>
          <div className="grid grid-cols-3 gap-3">
            <StatTile label="Dias ativos" value={report.activeDays} unit={`/ ${period.elapsedDays}`} delta={delta(report.activeDays, report.prevActiveDays)} />
            <StatTile label="Recordes" value={report.records.length} />
            <StatTile label="Convites" value={report.invitesValidated} unit="validados" />
          </div>
          {report.records.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {report.records.slice(0, 10).map((r, i) => (
                <li key={`${r.exerciseId}-${r.kind}-${i}`} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <Badge tone="gold">{formatDateShort(r.date)}</Badge>
                  <span className="font-medium text-fg">{r.name}</span>
                  <span className="text-muted">{r.kind === "carga" ? `${formatKg(r.value)} (antes ${formatKg(r.previous)})` : r.kind === "tempo" ? `${r.value} s (antes ${r.previous} s)` : `${r.value} repetições (antes ${r.previous})`}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/evolucao/conquistas" className="mt-3 inline-block text-sm font-semibold text-accent-bright hover:underline">
            Ver nível, medalhas e desafios
          </Link>
        </CardBody>
      </Card>

      {!isMonth && (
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
          hint={`${current.checkins} check-ins`}
        />
        <StatTile
          label="Água (média)"
          value={current.hydrationAvgMl !== null ? (current.hydrationAvgMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}
          unit={current.hydrationAvgMl !== null ? "L/dia" : undefined}
          hint={`${current.hydrationDaysOnGoal} dias na meta`}
        />
        <StatTile label="Mobilidade" value={current.mobilityMinutes} unit="min" delta={delta(current.mobilityMinutes, previous.mobilityMinutes)} hint={current.painDays ? `${current.painDays} dia(s) com dor` : undefined} />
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
                <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-fg/90">{s.text}</p>
                <Link href={s.href} className={buttonClasses("ghost", "sm", "shrink-0")}>
                  {s.cta} <ArrowRight className="size-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <p className="mt-6 text-xs leading-relaxed text-dim">
        Comparações usam {current.complete ? (isMonth ? "o mês anterior completo" : "a semana anterior completa") : `os mesmos ${period.elapsedDays} primeiros dias do período anterior`}. Nenhum número é
        estimado, a não ser a força estimada: o que não foi registrado aparece como “—”.
      </p>
    </div>
  );
}
