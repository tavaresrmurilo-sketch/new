import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarSeries } from "@/components/charts/bar-series";
import { StatTile, type Delta } from "@/components/charts/stat-tile";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getSleepLogs } from "@/lib/data/recovery";
import { getWeeklySummary, type WeeklySummary } from "@/lib/data/summary";
import {
  addDays,
  eachDay,
  formatDateShort,
  formatDuration,
  isValidDate,
  startOfWeek,
  weekdayOf,
  weekdayShort,
} from "@/lib/dates";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import {
  TEEN_SLEEP_MAX_HOURS,
  TEEN_SLEEP_MIN_HOURS,
} from "@/lib/recovery/readiness";
import { formatScore } from "@/lib/sports/dive";
import { EvoNav } from "../_components/evo-nav";

export const metadata: Metadata = { title: "Relatório semanal" };

type Highlight = { tone: "ok" | "warn" | "info"; text: string };

function highlights(w: WeeklySummary, goalMl: number): Highlight[] {
  const out: Highlight[] = [];
  if (w.sessionsPlanned > 0) {
    out.push({
      tone: w.sessionsDone >= w.sessionsPlanned ? "ok" : "info",
      text: `Academia: ${w.sessionsDone} de ${w.sessionsPlanned} ${w.sessionsPlanned === 1 ? "treino planejado" : "treinos planejados"}${w.volumeKg > 0 ? `, ${w.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}.`,
    });
  } else if (w.sessionsDone > 0) {
    out.push({
      tone: "ok",
      text: `${w.sessionsDone} ${w.sessionsDone === 1 ? "treino" : "treinos"} na academia.`,
    });
  }
  if (w.nightsLogged > 0 && w.sleepAvgMin !== null) {
    out.push({
      tone: w.sleepAvgMin >= TEEN_SLEEP_MIN_HOURS * 60 ? "ok" : "warn",
      text: `Sono: média de ${formatDuration(w.sleepAvgMin)} em ${w.nightsLogged} ${w.nightsLogged === 1 ? "noite registrada" : "noites registradas"}; ${w.nightsInRange} na faixa de ${TEEN_SLEEP_MIN_HOURS} a ${TEEN_SLEEP_MAX_HOURS} h.`,
    });
  }
  if (w.hydrationDaysLogged > 0) {
    out.push({
      tone:
        w.hydrationDaysOnGoal >= w.hydrationDaysLogged * 0.7 ? "ok" : "info",
      text: `Hidratação: meta de ${(goalMl / 1000).toLocaleString("pt-BR")} L batida em ${w.hydrationDaysOnGoal} de ${w.hydrationDaysLogged} ${w.hydrationDaysLogged === 1 ? "dia" : "dias"} com registro.`,
    });
  }
  if (w.painDays > 0)
    out.push({
      tone: "warn",
      text: `Dor registrada em ${w.painDays} ${w.painDays === 1 ? "dia" : "dias"}. Converse com o técnico e, se continuar, procure um profissional.`,
    });
  if (w.habitsTarget > 0)
    out.push({
      tone: w.habitsDone / w.habitsTarget >= 0.7 ? "ok" : "info",
      text: `Hábitos: ${Math.round((w.habitsDone / w.habitsTarget) * 100)}% cumpridos (${w.habitsDone} de ${w.habitsTarget}).`,
    });
  if (w.bestDive)
    out.push({
      tone: "ok",
      text: `Melhor salto: ${w.bestDive.code} (${DIVE_EVENT_LABEL[w.bestDive.event] ?? w.bestDive.event}) com ${formatScore(w.bestDive.total)} pontos.`,
    });
  if (w.mobilityMinutes > 0)
    out.push({ tone: "ok", text: `${w.mobilityMinutes} min de mobilidade.` });
  return out;
}

export default async function WeeklyReportPage({
  searchParams,
}: PageProps<"/evolucao/relatorio">) {
  const sp = await searchParams;
  const { user, profile, today } = await getContext();
  const requested =
    typeof sp.semana === "string" &&
    isValidDate(sp.semana) &&
    sp.semana <= today
      ? sp.semana
      : today;
  const weekStart = startOfWeek(requested);
  const current = await getWeeklySummary(user.id, profile, weekStart, today);
  const prevStart = addDays(weekStart, -7);
  // Semana em andamento: compara com os mesmos dias da semana anterior.
  const prevCutoff = current.complete
    ? addDays(prevStart, 6)
    : addDays(prevStart, Math.max(0, current.elapsedDays - 1));
  const [previous, sleeps] = await Promise.all([
    getWeeklySummary(user.id, profile, prevStart, prevCutoff),
    getSleepLogs(user.id, weekStart, addDays(weekStart, 6)),
  ]);
  const vs = current.complete
    ? "vs. semana anterior"
    : "vs. mesmos dias da semana anterior";
  const delta = (
    a: number | null,
    b: number | null,
    opts: Partial<Delta> = {},
  ): Delta | null =>
    a === null || b === null || (a === 0 && b === 0)
      ? null
      : { value: Math.round((a - b) * 10) / 10, label: vs, ...opts };

  const sleepByDate = new Map(sleeps.map((s) => [s.date, s.durationMin]));
  const sleepData = eachDay(weekStart, addDays(weekStart, 6)).map((d) => ({
    label: weekdayShort(weekdayOf(d)),
    value:
      d <= today && sleepByDate.has(d)
        ? Math.round(((sleepByDate.get(d) as number) / 60) * 10) / 10
        : null,
    full: formatDateShort(d),
  }));
  const isCurrentWeek = weekStart === startOfWeek(today);
  const items = highlights(current, profile.hydrationGoalMl);
  const habitPct =
    current.habitsTarget > 0
      ? Math.round((current.habitsDone / current.habitsTarget) * 100)
      : null;
  const prevHabitPct =
    previous.habitsTarget > 0
      ? Math.round((previous.habitsDone / previous.habitsTarget) * 100)
      : null;

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Relatório semanal"
        subtitle="Um resumo honesto da semana, feito só com o que você registrou."
      />
      <EvoNav />

      <div className="mb-5 flex items-center justify-between gap-3">
        <Link
          href={`/evolucao/relatorio?semana=${prevStart}`}
          className={buttonClasses("secondary", "icon")}
          aria-label="Semana anterior"
        >
          <ChevronLeft className="size-4" />
        </Link>
        <div className="text-center">
          <p className="num text-xl font-bold uppercase text-fg">
            {formatDateShort(current.weekStart)} –{" "}
            {formatDateShort(current.weekEnd)}
          </p>
          <p className="text-xs text-muted">
            {current.complete
              ? "Semana completa"
              : `Em andamento · ${current.elapsedDays} de 7 dias`}
          </p>
        </div>
        {isCurrentWeek ? (
          <span className="size-11" aria-hidden />
        ) : (
          <Link
            href={`/evolucao/relatorio?semana=${addDays(weekStart, 7)}`}
            className={buttonClasses("secondary", "icon")}
            aria-label="Próxima semana"
          >
            <ChevronRight className="size-4" />
          </Link>
        )}
      </div>

      <Card className="mb-4">
        <CardHeader
          label="Destaques"
          title={
            items.length === 0
              ? "Sem registros nesta semana"
              : "O que a semana mostrou"
          }
        />
        <CardBody className="pt-2">
          {items.length === 0 ? (
            <p className="text-sm text-muted">
              Registre treinos, sono, água e check-ins durante a semana para o
              relatório ganhar vida.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {items.map((h) => (
                <li
                  key={h.text}
                  className="flex gap-3 text-[15px] leading-relaxed"
                >
                  <span
                    className={
                      h.tone === "ok"
                        ? "mt-2 size-2 shrink-0 rounded-full bg-ok"
                        : h.tone === "warn"
                          ? "mt-2 size-2 shrink-0 rounded-full bg-warn"
                          : "mt-2 size-2 shrink-0 rounded-full bg-accent"
                    }
                  />
                  <span className="text-fg/90">{h.text}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card className="mb-2">
        <CardHeader
          label="Sono"
          title="Horas por noite"
          action={
            <Badge tone="accent">
              Faixa ideal {TEEN_SLEEP_MIN_HOURS}–{TEEN_SLEEP_MAX_HOURS} h
            </Badge>
          }
        />
        <CardBody>
          {sleepData.every((d) => d.value === null) ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-4">
              <p className="text-sm text-muted">
                Nenhuma noite registrada nesta semana.
              </p>
              <Link
                href="/recuperacao/sono"
                className={buttonClasses("secondary", "sm")}
              >
                Registrar sono
              </Link>
            </div>
          ) : (
            <BarSeries
              data={sleepData}
              band={{
                from: TEEN_SLEEP_MIN_HOURS,
                to: TEEN_SLEEP_MAX_HOURS,
                label: `Faixa recomendada para adolescentes (${TEEN_SLEEP_MIN_HOURS} a ${TEEN_SLEEP_MAX_HOURS} h)`,
              }}
              format="hours"
              unit=""
              yDomain={[0, 12]}
              tableCaption="Horas de sono por noite"
            />
          )}
        </CardBody>
      </Card>

      <SectionTitle>Treino</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Treinos"
          value={current.sessionsDone}
          unit={
            current.sessionsPlanned ? `/ ${current.sessionsPlanned}` : undefined
          }
          delta={delta(current.sessionsDone, previous.sessionsDone)}
        />
        <StatTile
          label="Séries"
          value={current.setsDone}
          delta={delta(current.setsDone, previous.setsDone)}
        />
        <StatTile
          label="Volume"
          value={current.volumeKg.toLocaleString("pt-BR")}
          unit="kg"
          delta={delta(current.volumeKg, previous.volumeKg, {
            format: (v) => `${Math.abs(v).toLocaleString("pt-BR")} kg`,
          })}
        />
        <StatTile
          label="Esforço médio"
          value={
            current.avgEffort !== null
              ? current.avgEffort.toLocaleString("pt-BR", {
                  maximumFractionDigits: 1,
                })
              : "—"
          }
          unit={current.avgEffort !== null ? "/10" : undefined}
          hint={
            current.trainingMinutes
              ? `${formatDuration(current.trainingMinutes)} de academia`
              : undefined
          }
        />
      </div>

      <SectionTitle>Recuperação</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Sono médio"
          value={
            current.sleepAvgMin !== null
              ? formatDuration(current.sleepAvgMin)
              : "—"
          }
          delta={delta(current.sleepAvgMin, previous.sleepAvgMin, {
            format: (v) => `${Math.round(Math.abs(v))} min`,
          })}
          hint={`${current.nightsInRange} de ${current.nightsLogged} noites na faixa`}
        />
        <StatTile
          label="Prontidão média"
          value={
            current.readinessAvg !== null
              ? Math.round(current.readinessAvg)
              : "—"
          }
          unit={current.readinessAvg !== null ? "/100" : undefined}
          delta={delta(current.readinessAvg, previous.readinessAvg)}
          hint={`${current.checkins} check-ins`}
        />
        <StatTile
          label="Água (média)"
          value={
            current.hydrationAvgMl !== null
              ? (current.hydrationAvgMl / 1000).toLocaleString("pt-BR", {
                  maximumFractionDigits: 1,
                })
              : "—"
          }
          unit={current.hydrationAvgMl !== null ? "L/dia" : undefined}
          hint={`${current.hydrationDaysOnGoal} dias na meta`}
        />
        <StatTile
          label="Mobilidade"
          value={current.mobilityMinutes}
          unit="min"
          delta={delta(current.mobilityMinutes, previous.mobilityMinutes)}
          hint={
            current.painDays ? `${current.painDays} dia(s) com dor` : undefined
          }
        />
      </div>

      <SectionTitle>Rotina e esporte</SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Hábitos"
          value={habitPct !== null ? habitPct : "—"}
          unit={habitPct !== null ? "%" : undefined}
          delta={delta(habitPct, prevHabitPct, {
            format: (v) => `${Math.abs(v)} p.p.`,
          })}
        />
        <StatTile
          label="Tarefas concluídas"
          value={current.tasksCompleted}
          delta={delta(current.tasksCompleted, previous.tasksCompleted)}
        />
        <StatTile
          label="Saltos registrados"
          value={current.divesLogged}
          delta={delta(current.divesLogged, previous.divesLogged)}
          hint={
            current.bestDive
              ? `Melhor: ${current.bestDive.code} · ${formatScore(current.bestDive.total)}`
              : undefined
          }
        />
        <StatTile
          label="Diário"
          value={current.journalEntries}
          unit={current.journalEntries === 1 ? "registro" : "registros"}
          delta={delta(current.journalEntries, previous.journalEntries)}
        />
      </div>

      <p className="mt-6 text-xs leading-relaxed text-dim">
        Comparações usam{" "}
        {current.complete
          ? "a semana anterior completa"
          : `os mesmos ${current.elapsedDays} primeiros dias da semana anterior`}
        . Nenhum número é estimado: o que não foi registrado aparece como “—”.
      </p>
    </div>
  );
}
