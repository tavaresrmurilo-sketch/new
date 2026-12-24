import { ArrowRight, BookOpen, CalendarCheck, Dumbbell, Flag, Flame, Target, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BarSeries } from "@/components/charts/bar-series";
import { LineSeries } from "@/components/charts/line-series";
import { Meter, StatTile } from "@/components/charts/stat-tile";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getProgressOverview } from "@/lib/data/progress";
import { getGoals, getJournal, getPersonalRecords } from "@/lib/data/sports";
import { prepDayInfo } from "@/lib/data/summary";
import { getStrengthBests } from "@/lib/data/training";
import { diffDays, formatDateBr, formatDuration } from "@/lib/dates";
import { EvoNav } from "./_components/evo-nav";

export const metadata: Metadata = { title: "Evolução" };

const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function SeeAll({ href, children = "Ver tudo" }: { href: string; children?: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
      {children} <ArrowRight className="size-3.5" />
    </Link>
  );
}

function EmptyLine({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed border-line-strong px-4 py-4">
      <p className="text-sm text-muted">{text}</p>
      <Link href={href} className={buttonClasses("secondary", "sm")}>
        {cta}
      </Link>
    </div>
  );
}

export default async function EvolutionOverviewPage() {
  const { user, profile, today } = await getContext();
  const [progress, goals, records, strength, journal] = await Promise.all([
    getProgressOverview(user.id, profile, today),
    getGoals(user.id),
    getPersonalRecords(user.id),
    getStrengthBests(user.id),
    getJournal(user.id, 2),
  ]);

  const journey = prepDayInfo(profile, today);
  const week = progress.weeks[progress.weeks.length - 1]!;
  const lastWeek = progress.weeks[progress.weeks.length - 2] ?? null;
  const activeGoals = goals.filter((g) => g.status === "ativa");
  const doneGoals = goals.filter((g) => g.status === "concluida").length;
  const hasHabits = progress.weeks.some((w) => w.habitsRate !== null);

  const latestRecords = [...records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const topStrength = [...strength].sort((a, b) => b.e1rm - a.e1rm).slice(0, 3);

  const sessionsData = progress.weeks.map((w, i) => ({
    label: w.label,
    full: `Semana de ${w.label}${i === progress.weeks.length - 1 ? " (atual)" : ""}`,
    value: w.sessionsDone,
    emphasis: i === progress.weeks.length - 1,
  }));
  const consistencyData = progress.weeks.map((w) => ({
    semana: w.label,
    habitos: w.habitsRate,
    agua: w.hydrationRate,
  }));

  return (
    <div>
      <PageHeader eyebrow="Evolução" title="Sua evolução" subtitle="Constância, metas e recordes — comparando você só com você." />
      <EvoNav />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card className="flex flex-col p-5">
          <p className="label-caps flex items-center gap-2 text-muted">
            <Flag className="size-3.5" /> Jornada
          </p>
          {journey.dayNumber !== null ? (
            <p className="num mt-2 text-4xl font-bold leading-none text-fg">Dia {journey.dayNumber}</p>
          ) : (
            <p className="mt-2 text-sm text-muted">
              Começa em {journey.daysToStart} {journey.daysToStart === 1 ? "dia" : "dias"}.
            </p>
          )}
          <p className="mt-2 text-sm text-muted">
            {journey.daysToReturn !== null && profile.returnDate
              ? journey.daysToReturn > 0
                ? `${journey.daysToReturn === 1 ? "Falta 1 dia" : `Faltam ${journey.daysToReturn} dias`} para: ${profile.returnLabel}.`
                : journey.daysToReturn === 0
                  ? `Hoje: ${profile.returnLabel}.`
                  : `${profile.returnLabel} · ${formatDateBr(profile.returnDate)}.`
              : "Desde o início da sua jornada no PROJECT 2027."}
          </p>
          {journey.progress !== null && journey.daysToReturn !== null && journey.daysToReturn >= 0 && (
            <div className="mt-auto pt-4">
              <Meter value={journey.progress} max={1} label="Progresso até o marco" />
            </div>
          )}
          {journey.daysToReturn === null && (
            <div className="mt-auto pt-4">
              <Link href="/ajustes#marco" className={buttonClasses("secondary", "sm")}>
                Definir um marco
              </Link>
            </div>
          )}
        </Card>

        <Card className="flex flex-col p-5">
          <p className="label-caps flex items-center gap-2 text-muted">
            <Flame className="size-3.5" /> Constância
          </p>
          <p className="num mt-2 text-4xl font-bold leading-none text-fg">
            {progress.weekStreak}
            <span className="ml-1.5 text-base font-semibold text-muted">{progress.weekStreak === 1 ? "semana" : "semanas"}</span>
          </p>
          <p className="mt-2 text-sm text-muted">
            {progress.weekStreak > 0 ? "seguidas com pelo menos um treino." : "Conclua um treino para começar a sequência."}
          </p>
          <p className="mt-auto pt-3 text-xs text-dim">
            {progress.activeWeeks} de {progress.weeks.length} semanas ativas · {progress.totals.sessions} {progress.totals.sessions === 1 ? "treino" : "treinos"}
            {progress.totals.minutes > 0 ? ` · ${formatDuration(progress.totals.minutes)}` : ""}
          </p>
        </Card>

        <Card className="flex flex-col p-5">
          <p className="label-caps flex items-center gap-2 text-muted">
            <CalendarCheck className="size-3.5" /> Esta semana
          </p>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <dt className="text-[11px] text-dim">Treinos</dt>
              <dd className="num text-2xl font-bold text-fg">
                {week.sessionsDone}
                {week.sessionsPlanned > 0 && <span className="text-sm font-medium text-muted">/{week.sessionsPlanned}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-dim">Hábitos</dt>
              <dd className="num text-2xl font-bold text-fg">{week.habitsRate !== null ? `${week.habitsRate}%` : "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-dim">Água na meta</dt>
              <dd className="num text-2xl font-bold text-fg">{week.hydrationRate !== null ? `${week.hydrationRate}%` : "—"}</dd>
            </div>
          </dl>
          <p className="mt-auto pt-3 text-xs text-dim">
            {lastWeek
              ? `Semana passada: ${lastWeek.sessionsDone} ${lastWeek.sessionsDone === 1 ? "treino" : "treinos"}${lastWeek.habitsRate !== null ? ` · hábitos ${lastWeek.habitsRate}%` : ""}${lastWeek.sleepAvgMin !== null ? ` · sono ${formatDuration(lastWeek.sleepAvgMin)}` : ""}`
              : "Os dados da semana passada aparecem aqui."}
          </p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader label="Últimas 8 semanas" title="Treinos por semana" icon={<Dumbbell className="size-3.5" />} href="/treino/historico" hrefLabel="Histórico" />
          <CardBody className="pt-2">
            {progress.totals.sessions === 0 ? (
              <p className="py-8 text-center text-sm text-muted">Seus treinos concluídos aparecem aqui, semana a semana.</p>
            ) : (
              <BarSeries data={sessionsData} unit={["treino", "treinos"]} emphasisMode height={190} tableCaption="Treinos concluídos por semana" />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader label="Últimas 8 semanas" title="Hábitos e hidratação" icon={<Target className="size-3.5" />} href="/hoje" hrefLabel="Hoje" />
          <CardBody className="pt-2">
            {!hasHabits && progress.weeks.every((w) => !w.hydrationRate) ? (
              <p className="py-8 text-center text-sm text-muted">Marque hábitos e registre a água no painel para ver a sua constância aqui.</p>
            ) : (
              <LineSeries
                data={consistencyData}
                xKey="semana"
                series={[
                  { key: "habitos", label: "Hábitos cumpridos" },
                  { key: "agua", label: "Dias na meta de água" },
                ]}
                format="percent"
                yDomain={[0, 100]}
                height={190}
                tableCaption="Percentual semanal de hábitos cumpridos e de dias na meta de água"
              />
            )}
          </CardBody>
        </Card>
      </div>

      <SectionTitle action={<SeeAll href="/evolucao/metas">Metas</SeeAll>}>
        <span className="inline-flex items-center gap-2">
          <Target className="size-4 text-accent-bright" /> Metas
        </span>
      </SectionTitle>
      {activeGoals.length === 0 ? (
        <EmptyLine
          text={doneGoals > 0 ? `${doneGoals} ${doneGoals === 1 ? "meta conquistada" : "metas conquistadas"}. Defina as próximas.` : "Nenhuma meta ativa ainda. Metas com prazo e medida ajudam a manter o foco."}
          href="/evolucao/metas"
          cta="Definir metas"
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {activeGoals.slice(0, 3).map((g) => {
            const measurable = g.targetValue !== null && g.targetValue !== 0;
            const ratio = measurable && g.currentValue !== null ? g.currentValue / (g.targetValue as number) : null;
            const daysLeft = g.targetDate ? diffDays(today, g.targetDate) : null;
            return (
              <li key={g.id}>
                <Link href="/evolucao/metas" className="flex h-full flex-col rounded-card border border-line bg-surface p-4 transition-colors hover:border-line-strong">
                  <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-fg">{g.title}</p>
                  {daysLeft !== null && (
                    <p className={daysLeft < 0 ? "mt-1 text-xs font-semibold text-warn" : "mt-1 text-xs text-dim"}>
                      {daysLeft === 1 ? "Falta 1 dia" : daysLeft > 0 ? `Faltam ${daysLeft} dias` : daysLeft === 0 ? "Prazo hoje" : "Prazo vencido"}
                    </p>
                  )}
                  {ratio !== null ? (
                    <div className="mt-auto pt-3">
                      <div className="mb-1.5 flex items-baseline justify-between text-xs">
                        <span className="num text-base font-bold text-fg">
                          {fmt(g.currentValue as number)}{" "}
                          <span className="font-medium text-muted">
                            / {fmt(g.targetValue as number)} {g.unit ?? ""}
                          </span>
                        </span>
                        <span className="font-semibold tabular-nums text-muted">{Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%</span>
                      </div>
                      <Meter value={Math.max(0, ratio)} max={1} tone={ratio >= 1 ? "ok" : "accent"} label={`Progresso de ${g.title}`} />
                    </div>
                  ) : (
                    <p className="mt-auto pt-3 text-xs text-dim">{measurable ? "Atualize o valor atual para ver o progresso." : "Meta sem medida numérica."}</p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <SectionTitle action={<SeeAll href="/evolucao/recordes">Recordes</SeeAll>}>
        <span className="inline-flex items-center gap-2">
          <Trophy className="size-4 text-accent-bright" /> Recordes
        </span>
      </SectionTitle>
      {latestRecords.length === 0 && topStrength.length === 0 ? (
        <EmptyLine text="Registre marcas pessoais (tempo de corrida, prancha, cargas) ou conclua treinos com carga para ver seus recordes." href="/evolucao/recordes" cta="Registrar marca" />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {topStrength.map((s) => (
            <StatTile key={s.exerciseId} label={s.name} value={fmt(s.e1rm)} unit="kg" hint="1RM estimado" />
          ))}
          {latestRecords.map((r) => (
            <StatTile key={r.id} label={r.name} value={fmt(r.value)} unit={r.unit} hint={formatDateBr(r.date)} />
          ))}
        </div>
      )}

      <div className="mt-8 grid gap-3 md:grid-cols-2">
        <Link href="/evolucao/relatorio" className="flex flex-col rounded-card border border-line bg-surface p-5 transition-colors hover:border-line-strong">
          <p className="label-caps text-muted">Relatório da semana</p>
          <p className="mt-2 text-sm text-muted">Treinos, sono, hidratação, hábitos e bem-estar, comparados com a semana anterior.</p>
          <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold text-accent-bright">
            Abrir relatório <ArrowRight className="size-3.5" />
          </span>
        </Link>

        <Card className="flex flex-col p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="label-caps flex items-center gap-2 text-muted">
              <BookOpen className="size-3.5" /> Diário
            </p>
            <SeeAll href="/evolucao/diario">Diário</SeeAll>
          </div>
          {journal.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-muted">Anote como se sentiu, o que funcionou e o que quer ajustar. Esses registros mostram o seu caminho.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {journal.map((j) => (
                <li key={j.id}>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">{formatDateBr(j.date)}</p>
                  {j.title && <p className="text-sm font-semibold text-fg">{j.title}</p>}
                  <p className="line-clamp-2 text-sm leading-relaxed text-muted">{j.content}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
