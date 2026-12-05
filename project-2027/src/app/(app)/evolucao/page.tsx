import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Flag,
  MapPin,
  Target,
  Trophy,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Meter, StatTile } from "@/components/charts/stat-tile";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import {
  bestCompetitionTotals,
  getCompetitions,
  getDiveScores,
  getGoals,
  getJournal,
  getStandards,
  medalCounts,
} from "@/lib/data/sports";
import { getWeeklySummary, prepDayInfo } from "@/lib/data/summary";
import {
  addDays,
  diffDays,
  formatDateBr,
  formatDayMonth,
  formatDuration,
} from "@/lib/dates";
import { COMPETITION_LEVELS, labelOf } from "@/lib/labels";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import { formatScore } from "@/lib/sports/dive";
import { EvoNav } from "./_components/evo-nav";
import { MedalDisc } from "./_components/medal";

export const metadata: Metadata = { title: "Evolução esportiva" };

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function SeeAll({
  href,
  children = "Ver tudo",
}: {
  href: string;
  children?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs font-semibold text-accent-bright hover:underline"
    >
      {children} <ArrowRight className="size-3.5" />
    </Link>
  );
}

function EmptyLine({
  text,
  href,
  cta,
}: {
  text: string;
  href: string;
  cta: string;
}) {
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
  const since30 = addDays(today, -29);
  const [competitions, goals, standards, dives, journal, week] =
    await Promise.all([
      getCompetitions(user.id),
      getGoals(user.id),
      getStandards(user.id),
      getDiveScores(user.id, since30, today),
      getJournal(user.id, 2),
      getWeeklySummary(user.id, profile, today, today),
    ]);

  const medals = medalCounts(competitions);
  const medalTotal = medals.ouro + medals.prata + medals.bronze;
  const next = competitions
    .filter(
      (c) =>
        c.startDate >= today &&
        c.status !== "concluida" &&
        c.status !== "cancelada",
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const prep = prepDayInfo(profile, today);

  const activeGoals = goals.filter((g) => g.status === "ativa");
  const doneGoals = goals.filter((g) => g.status === "concluida").length;

  const standardRows = standards
    .map((s) => {
      const pool = s.validFrom
        ? competitions.filter((c) => c.startDate >= s.validFrom!)
        : competitions;
      const best = bestCompetitionTotals(pool).get(s.event) ?? null;
      return { s, best, gap: best ? s.requiredScore - best.total : null };
    })
    .sort((a, b) => {
      const ra = a.gap !== null && a.gap <= 0;
      const rb = b.gap !== null && b.gap <= 0;
      if (ra !== rb) return ra ? 1 : -1;
      if (a.gap === null || b.gap === null) return a.gap === null ? 1 : -1;
      return a.gap - b.gap;
    });
  const reachedStandards = standardRows.filter(
    (r) => r.gap !== null && r.gap <= 0,
  ).length;

  const bestDive = dives.reduce<(typeof dives)[number] | null>(
    (best, d) => (!best || d.totalScore > best.totalScore ? d : best),
    null,
  );
  const distinctDives = new Set(dives.map((d) => `${d.event}:${d.diveCode}`))
    .size;
  const competitionDives = dives.filter(
    (d) => d.context === "competicao",
  ).length;

  return (
    <div>
      <PageHeader
        eyebrow="Evolução"
        title="Evolução esportiva"
        subtitle="Competições, saltos, metas e índices em um só lugar, rumo a 2027."
      />
      <EvoNav />

      <div className="grid gap-3 md:grid-cols-3">
        {next ? (
          <Link
            href={`/evolucao/competicoes/${next.id}`}
            className="flex flex-col rounded-card border border-accent-line bg-[linear-gradient(135deg,rgb(47_124_255/0.22),rgb(47_124_255/0.03)_65%)] p-5 transition-colors hover:border-accent"
          >
            <p className="label-caps flex items-center gap-2 text-accent-bright">
              <CalendarDays className="size-3.5" /> Próxima competição
            </p>
            <p className="mt-2 line-clamp-2 text-lg font-semibold leading-snug text-fg">
              {next.name}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <span>{formatDateBr(next.startDate)}</span>
              <span>{labelOf(COMPETITION_LEVELS, next.level)}</span>
              {next.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3" /> {next.location}
                </span>
              )}
            </p>
            <p className="num mt-auto pt-4 text-4xl font-bold leading-none text-fg">
              {diffDays(today, next.startDate) === 0
                ? "Hoje"
                : diffDays(today, next.startDate)}
              {diffDays(today, next.startDate) > 0 && (
                <span className="ml-1.5 text-base font-semibold text-muted">
                  {diffDays(today, next.startDate) === 1 ? "dia" : "dias"}
                </span>
              )}
            </p>
          </Link>
        ) : (
          <Card className="flex flex-col p-5">
            <p className="label-caps flex items-center gap-2 text-muted">
              <CalendarDays className="size-3.5" /> Próxima competição
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Nenhuma competição futura cadastrada. Adicione o calendário de
              2027 assim que for divulgado.
            </p>
            <Link
              href="/evolucao/competicoes"
              className={buttonClasses("secondary", "sm", "mt-auto self-start")}
            >
              Abrir competições
            </Link>
          </Card>
        )}

        <Link
          href="/evolucao/medalhas"
          className="flex flex-col rounded-card border border-line bg-surface p-5 transition-colors hover:border-line-strong"
        >
          <p className="label-caps flex items-center gap-2 text-muted">
            <Trophy className="size-3.5" /> Medalhas
          </p>
          {medalTotal === 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-muted">
              As medalhas aparecem aqui quando você registra resultados com
              pódio nas competições.
            </p>
          ) : (
            <div className="mt-3 flex items-end gap-5">
              {(["ouro", "prata", "bronze"] as const).map((m) => (
                <div key={m} className="flex flex-col items-center gap-1.5">
                  <MedalDisc type={m} size={34} />
                  <span className="num text-2xl font-bold leading-none text-fg">
                    {medals[m]}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-auto pt-3 text-xs text-dim">
            {medalTotal > 0
              ? `${medalTotal} ${medalTotal === 1 ? "medalha" : "medalhas"} em ${competitions.length} ${competitions.length === 1 ? "competição" : "competições"}`
              : `${competitions.length} ${competitions.length === 1 ? "competição registrada" : "competições registradas"}`}
          </p>
        </Link>

        <Card className="flex flex-col p-5">
          <p className="label-caps flex items-center gap-2 text-muted">
            <Flag className="size-3.5" /> Preparação
          </p>
          {prep.dayNumber !== null ? (
            <p className="num mt-2 text-4xl font-bold leading-none text-fg">
              Dia {prep.dayNumber}
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted">
              Começa em {prep.daysToStart}{" "}
              {prep.daysToStart === 1 ? "dia" : "dias"}.
            </p>
          )}
          <p className="mt-2 text-sm text-muted">
            {prep.daysToReturn !== null
              ? prep.daysToReturn > 0
                ? `Faltam ${prep.daysToReturn} ${prep.daysToReturn === 1 ? "dia" : "dias"} para: ${profile.returnLabel.toLowerCase()}.`
                : prep.daysToReturn === 0
                  ? `Hoje: ${profile.returnLabel.toLowerCase()}.`
                  : `${profile.returnLabel} desde ${formatDateBr(profile.returnDate as string)}.`
              : "Defina a data de retorno nos Ajustes para ver a contagem regressiva."}
          </p>
          {prep.progress !== null && (
            <Meter
              value={prep.progress}
              max={1}
              className="mt-auto pt-4"
              label="Progresso da preparação"
            />
          )}
          {prep.daysToReturn === null && (
            <Link
              href="/ajustes#preparacao"
              className={buttonClasses("secondary", "sm", "mt-auto self-start")}
            >
              Definir data
            </Link>
          )}
        </Card>
      </div>

      <SectionTitle action={<SeeAll href="/evolucao/metas">Metas</SeeAll>}>
        <span className="inline-flex items-center gap-2">
          <Target className="size-4 text-accent-bright" /> Metas 2027
        </span>
      </SectionTitle>
      {activeGoals.length === 0 ? (
        <EmptyLine
          text={
            doneGoals > 0
              ? `${doneGoals} ${doneGoals === 1 ? "meta conquistada" : "metas conquistadas"}. Defina as próximas.`
              : "Nenhuma meta ativa ainda."
          }
          href="/evolucao/metas"
          cta="Definir metas"
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-3">
          {activeGoals.slice(0, 3).map((g) => {
            const measurable = g.targetValue !== null && g.targetValue !== 0;
            const ratio =
              measurable && g.currentValue !== null
                ? g.currentValue / (g.targetValue as number)
                : null;
            const daysLeft = g.targetDate
              ? diffDays(today, g.targetDate)
              : null;
            return (
              <li key={g.id}>
                <Link
                  href="/evolucao/metas"
                  className="flex h-full flex-col rounded-card border border-line bg-surface p-4 transition-colors hover:border-line-strong"
                >
                  <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-fg">
                    {g.title}
                  </p>
                  {daysLeft !== null && (
                    <p
                      className={
                        daysLeft < 0
                          ? "mt-1 text-xs font-semibold text-warn"
                          : "mt-1 text-xs text-dim"
                      }
                    >
                      {daysLeft > 0
                        ? `Faltam ${daysLeft} dias`
                        : daysLeft === 0
                          ? "Prazo hoje"
                          : "Prazo vencido"}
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
                        <span className="font-semibold tabular-nums text-muted">
                          {Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%
                        </span>
                      </div>
                      <Meter
                        value={Math.max(0, ratio)}
                        max={1}
                        tone={ratio >= 1 ? "ok" : "accent"}
                        label={`Progresso de ${g.title}`}
                      />
                    </div>
                  ) : (
                    <p className="mt-auto pt-3 text-xs text-dim">
                      {measurable
                        ? "Atualize o valor atual para ver o progresso."
                        : "Meta sem medida numérica."}
                    </p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <SectionTitle action={<SeeAll href="/evolucao/indices">Índices</SeeAll>}>
        <span className="inline-flex items-center gap-2">
          <Flag className="size-4 text-accent-bright" /> Índices
        </span>
      </SectionTitle>
      {standardRows.length === 0 ? (
        <EmptyLine
          text="Cadastre os índices oficiais para saber quanto falta em cada prova."
          href="/evolucao/indices"
          cta="Cadastrar índice"
        />
      ) : (
        <Card className="divide-y divide-line">
          {standardRows.slice(0, 3).map(({ s, best, gap }) => {
            const reached = gap !== null && gap <= 0;
            return (
              <Link
                key={s.id}
                href="/evolucao/indices"
                className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-surface-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg">
                    {s.competition}
                  </p>
                  <p className="text-xs text-muted">
                    {DIVE_EVENT_LABEL[s.event] ?? s.event} · índice{" "}
                    {formatScore(s.requiredScore)}
                    {best ? ` · sua melhor ${formatScore(best.total)}` : ""}
                  </p>
                  {best && (
                    <Meter
                      value={Math.min(1, best.total / s.requiredScore)}
                      max={1}
                      tone={reached ? "ok" : "accent"}
                      className="mt-2"
                      label={`Proximidade do índice ${s.competition}`}
                    />
                  )}
                </div>
                {reached ? (
                  <Badge tone="ok">Alcançado</Badge>
                ) : gap !== null ? (
                  <Badge tone="accent">faltam {formatScore(gap)}</Badge>
                ) : (
                  <Badge>sem nota</Badge>
                )}
              </Link>
            );
          })}
          {standardRows.length > 3 && (
            <p className="px-4 py-2.5 text-xs text-dim">
              {reachedStandards} de {standardRows.length} índices alcançados
            </p>
          )}
        </Card>
      )}

      <SectionTitle action={<SeeAll href="/evolucao/saltos">Saltos</SeeAll>}>
        <span className="inline-flex items-center gap-2">
          <ChartNoAxesColumnIncreasing className="size-4 text-accent-bright" />{" "}
          Saltos · últimos 30 dias
        </span>
      </SectionTitle>
      {dives.length === 0 ? (
        <EmptyLine
          text="Nenhum salto registrado nos últimos 30 dias. Registre as notas dos treinos e competições."
          href="/evolucao/saltos"
          cta="Registrar salto"
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            label="Saltos registrados"
            value={dives.length}
            hint={
              competitionDives > 0
                ? `${competitionDives} em competição`
                : "todos em treino"
            }
          />
          <StatTile label="Saltos diferentes" value={distinctDives} />
          <StatTile
            label="Melhor nota"
            value={bestDive ? formatScore(bestDive.totalScore) : "—"}
            hint={
              bestDive
                ? `${bestDive.diveCode} · GD ${bestDive.difficulty.toLocaleString("pt-BR", { minimumFractionDigits: 1 })} · ${formatDayMonth(bestDive.date)}`
                : undefined
            }
          />
          <StatTile
            label="Média por salto"
            value={formatScore(
              dives.reduce((sum, d) => sum + d.totalScore, 0) / dives.length,
            )}
            hint={
              bestDive
                ? (DIVE_EVENT_LABEL[bestDive.event] ?? bestDive.event)
                : undefined
            }
          />
        </div>
      )}

      <div className="mt-8 grid gap-3 md:grid-cols-2">
        <Link
          href="/evolucao/relatorio"
          className="flex flex-col rounded-card border border-line bg-surface p-5 transition-colors hover:border-line-strong"
        >
          <p className="label-caps text-muted">Relatório da semana</p>
          <p className="mt-2 text-sm text-muted">
            {week.complete
              ? "Semana completa"
              : `Em andamento · ${week.elapsedDays} de 7 dias`}
          </p>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <dt className="text-[11px] text-dim">Treinos</dt>
              <dd className="num text-2xl font-bold text-fg">
                {week.sessionsDone}
                {week.sessionsPlanned > 0 && (
                  <span className="text-sm font-medium text-muted">
                    /{week.sessionsPlanned}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-dim">Sono médio</dt>
              <dd className="num text-2xl font-bold text-fg">
                {week.sleepAvgMin !== null
                  ? formatDuration(week.sleepAvgMin)
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-dim">Saltos</dt>
              <dd className="num text-2xl font-bold text-fg">
                {week.divesLogged}
              </dd>
            </div>
          </dl>
          <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold text-accent-bright">
            Abrir relatório <ArrowRight className="size-3.5" />
          </span>
        </Link>

        <Card className="flex flex-col p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="label-caps flex items-center gap-2 text-muted">
              <BookOpen className="size-3.5" /> Diário de treino
            </p>
            <SeeAll href="/evolucao/diario">Diário</SeeAll>
          </div>
          {journal.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Anote sensações, correções do técnico e aprendizados. Esses
              registros mostram o caminho até 2027.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {journal.map((j) => (
                <li key={j.id}>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-dim">
                    {formatDateBr(j.date)}
                  </p>
                  {j.title && (
                    <p className="text-sm font-semibold text-fg">{j.title}</p>
                  )}
                  <p className="line-clamp-2 text-sm leading-relaxed text-muted">
                    {j.content}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
