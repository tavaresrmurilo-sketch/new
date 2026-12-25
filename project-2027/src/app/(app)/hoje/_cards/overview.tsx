import { Flag, Gauge, TrendingUp, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { StatTile } from "@/components/charts/stat-tile";
import { Countdown } from "@/components/features/countdown";
import { DailyProgressView } from "@/components/features/daily-progress";
import { MissionsCard } from "@/components/gamification/missions-card";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { AppContext } from "@/lib/context";
import type { DailyProgress } from "@/lib/daily-progress";
import type { DashboardCardId } from "@/lib/dashboard";
import { prepDayInfo } from "@/lib/data/summary";
import type { TodayData } from "@/lib/data/today";
import { addDays, capitalize, formatDateFull, formatDayMonth, weekdayLong, weekdayOf, zonedToUtc } from "@/lib/dates";
import { sleepLabel } from "./routine";

/** Cartões de acompanhamento, abaixo da rotina (no computador, ao lado). `null` = não se aplica hoje. */
export function overviewCard(id: DashboardCardId, ctx: AppContext, data: TodayData, progress: DailyProgress): ReactNode {
  switch (id) {
    case "progresso":
      return (
        <Card>
          <CardHeader label="Progresso de hoje" icon={<Gauge className="size-3.5" />} title={progress.parts.length > 0 ? `${progress.completed} de ${progress.parts.length} metas concluídas` : undefined} />
          <CardBody>
            <DailyProgressView progress={progress} />
          </CardBody>
        </Card>
      );
    case "marco":
      return milestone(ctx);
    case "conquistas":
      return achievementsCard(data);
    case "semana":
      return weekCard(ctx, data);
    default:
      return null;
  }
}

function milestone({ profile, today, tz, nowMs }: AppContext): ReactNode {
  const days = prepDayInfo(profile, today).daysToReturn;
  if (!profile.returnDate || days === null || days < 0) return null;
  return (
    <Card>
      <CardHeader label="Marco pessoal" icon={<Flag className="size-3.5" />} href="/ajustes#marco" hrefLabel="Ajustar" />
      <CardBody className="space-y-4">
        <Countdown targetIso={zonedToUtc(profile.returnDate, profile.returnTime, tz).toISOString()} initialNowIso={new Date(nowMs).toISOString()} />
        <div>
          <p className="text-[15px] font-semibold text-fg">{profile.returnLabel}</p>
          <p className="text-sm text-muted">
            {capitalize(weekdayLong(weekdayOf(profile.returnDate)))}, {formatDateFull(profile.returnDate)} · {profile.returnTime}
          </p>
        </div>
      </CardBody>
    </Card>
  );
}

function achievementsCard({ game, recentAchievements }: TodayData): ReactNode {
  if (!game) return null;
  const unlocked = game.achievements.filter((a) => a.unlocked).length;
  const next = game.achievements.filter((a) => !a.unlocked).sort((a, b) => b.current / b.target - a.current / a.target)[0];
  return (
    <div className="space-y-4">
      <MissionsCard level={game.level} streak={game.streak} missions={game.missions} />
      <Card>
        <CardHeader label="Conquistas" icon={<Trophy className="size-3.5" />} title={`${unlocked} de ${game.achievements.length} desbloqueadas`} href="/evolucao/conquistas" hrefLabel="Ver todas" />
        <CardBody className="pt-3">
          {recentAchievements.length > 0 ? (
            <ul className="space-y-2" aria-label="Desbloqueadas nos últimos 7 dias">
              {recentAchievements.slice(0, 3).map((a) => (
                <li key={a.key} className="flex items-center gap-3 rounded-2xl border border-gold-line bg-gold-soft px-3 py-2.5">
                  <Trophy className="size-4 shrink-0 text-gold" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg">{a.title}</span>
                    <span className="block truncate text-xs text-muted">Nova esta semana · {a.description}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nenhuma conquista nova nos últimos 7 dias.</p>
          )}
          {next && (
            <div className="mt-4">
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="font-semibold text-fg">Próxima: {next.title}</span>
                <span className="num text-muted">
                  {next.current}/{next.target}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gold-soft" role="img" aria-label={`${next.current} de ${next.target}`}>
                <div className="progress-grow h-full rounded-full bg-gold" style={{ width: `${Math.round((next.current / next.target) * 100)}%` }} />
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

const difference = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
const VERSUS = "vs. semana passada";

function weekCard({ sleep }: AppContext, { week, prevWeek, recentSessions, historyStart, weekStart, weekEnd }: TodayData): ReactNode {
  if (!week || !prevWeek) return null;
  const sessions = recentSessions ?? [];
  const bars = Array.from({ length: 6 }, (_, i) => {
    const start = addDays(historyStart, i * 7);
    const end = addDays(start, 6);
    return { start, label: i === 5 ? "Esta" : formatDayMonth(start), count: sessions.filter((s) => s.date >= start && s.date <= end).length };
  });
  const max = Math.max(3, ...bars.map((b) => b.count));
  let streak = 0;
  for (let i = bars.length - 1; i >= 0; i--) {
    if (bars[i]!.count > 0) streak++;
    else if (i === bars.length - 1) continue;
    else break;
  }
  const habits = week.habitsTarget > 0 ? Math.round((week.habitsDone / week.habitsTarget) * 100) : null;
  const habitsBefore = prevWeek.habitsTarget > 0 ? Math.round((prevWeek.habitsDone / prevWeek.habitsTarget) * 100) : null;
  const water = difference(week.hydrationAvgMl, prevWeek.hydrationAvgMl);
  return (
    <Card>
      <CardHeader label="Resumo da semana" icon={<TrendingUp className="size-3.5" />} title={`${formatDayMonth(weekStart)} a ${formatDayMonth(weekEnd)}`} href="/evolucao/relatorio" hrefLabel="Relatório" />
      <CardBody>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <p className="text-[13px] font-semibold text-muted">Treinos por semana</p>
          <p className="text-xs text-dim">{streak > 0 ? `${streak} ${streak === 1 ? "semana ativa" : "semanas ativas seguidas"}` : "Comece a sua sequência esta semana"}</p>
        </div>
        <ol className="flex h-24 items-end gap-2" aria-label="Treinos concluídos nas últimas 6 semanas">
          {bars.map((b, i) => (
            <li key={b.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className="sr-only">{`Semana de ${formatDayMonth(b.start)}: ${b.count} ${b.count === 1 ? "treino" : "treinos"}`}</span>
              <span aria-hidden className="num text-xs font-semibold text-muted">
                {b.count}
              </span>
              <span className={i === bars.length - 1 ? "bar-grow w-full rounded-t-md bg-accent" : "bar-grow w-full rounded-t-md bg-accent/35"} style={{ height: `${Math.max(4, Math.round((b.count / max) * 64))}px` }} />
              <span aria-hidden className="text-[10px] text-dim">
                {b.label}
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <StatTile
            label="Treinos"
            value={week.sessionsDone}
            unit={`de ${week.sessionsPlanned}`}
            delta={week.sessionsDone + prevWeek.sessionsDone > 0 ? { value: week.sessionsDone - prevWeek.sessionsDone, label: VERSUS } : null}
          />
          <StatTile
            label="Hábitos"
            value={habits === null ? "—" : habits}
            unit={habits === null ? undefined : "%"}
            delta={habits !== null && habitsBefore !== null && habits + habitsBefore > 0 ? { value: habits - habitsBefore, label: VERSUS, format: (v) => `${v} p.p.` } : null}
            hint={week.habitsTarget > 0 ? `${week.habitsDone} de ${week.habitsTarget} marcações` : "Sem hábitos ativos"}
          />
          <StatTile
            label="Água por dia"
            value={week.hydrationAvgMl === null ? "—" : (week.hydrationAvgMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
            unit={week.hydrationAvgMl === null ? undefined : "L"}
            delta={water === null ? null : { value: Math.round(water / 100) / 10, label: VERSUS, format: (v) => `${v.toLocaleString("pt-BR")} L` }}
            hint={week.hydrationDaysLogged > 0 ? `Meta batida em ${week.hydrationDaysOnGoal} de ${week.hydrationDaysLogged} dias` : "Sem registros"}
          />
          <StatTile
            label="Sono médio"
            value={sleepLabel(week.sleepAvgMin)}
            delta={week.sleepAvgMin !== null && prevWeek.sleepAvgMin !== null ? { value: Math.round(week.sleepAvgMin - prevWeek.sleepAvgMin), label: VERSUS, format: (v) => `${Math.round(v)} min` } : null}
            hint={week.nightsLogged === 0 ? "Sem registros de sono" : `${week.nightsInRange} de ${week.nightsLogged} noites entre ${sleep.min} e ${sleep.max} h`}
          />
        </div>
        <p className="mt-4 text-xs leading-relaxed text-dim">Comparação com o mesmo período da semana passada, só com os seus registros.</p>
      </CardBody>
    </Card>
  );
}
