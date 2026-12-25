import { CalendarCheck2, Check, EyeOff, ListChecks, LogOut, Lock, RefreshCw, ShieldCheck, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BarSeries } from "@/components/charts/bar-series";
import { Meter } from "@/components/charts/stat-tile";
import { LogoMark } from "@/components/shell/logo";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentNav } from "@/components/ui/segment-nav";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getPoints, getRanking, POINT_WEEKS, rankingNickname, refreshPoints, type PointsSummary, type Ranking } from "@/lib/data/points";
import { addDays, formatDayMonth } from "@/lib/dates";
import { isEnabled } from "@/lib/flags";
import { COUNTED_DAYS, DAY_MAX, isRankingPeriod, RANKING_TOP, type RankingPeriod } from "@/lib/points/engine";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { EvoNav } from "../_components/evo-nav";
import { changeNickname, enterRanking, exitRanking } from "./actions";

export const metadata: Metadata = { title: "Pontos e ranking" };

const PERIODS: ReadonlyArray<{ id: RankingPeriod; label: string }> = [
  { id: "semana", label: "Esta semana" },
  { id: "anterior", label: "Semana passada" },
  { id: "mes", label: "Este mês" },
];

const n = (value: number) => value.toLocaleString("pt-BR");
const points = (value: number) => `${n(value)} ${value === 1 ? "ponto" : "pontos"}`;

export default async function RankingPage({ searchParams }: PageProps<"/evolucao/ranking">) {
  const requested = (await searchParams).periodo;
  const period: RankingPeriod = isRankingPeriod(requested) ? requested : "semana";
  const { user, profile, today, age } = await getContext();
  const open = await isEnabled("ranking");
  const nickname = open && !isMinorOrUnknown(age) ? await rankingNickname(user.id) : null;
  // Quem participa entra na lista já com os pontos de agora; os outros só leem os seus.
  const mine = nickname ? await refreshPoints(user.id, profile, today) : await getPoints(user.id, profile, today);
  const ranking = nickname ? await getRanking(user.id, period, today) : null;

  return (
    <div>
      <PageHeader eyebrow="Evolução" title="Pontos e ranking" subtitle="Pontos por organização e constância, contados pelos seus registros. Descansar vale o mesmo que treinar, e o dia tem um teto." />
      <EvoNav />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <Summary mine={mine} />

        {/* No celular os cartões seguem a ordem order-*; no computador viram duas colunas. */}
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-4">
          <Card id="ranking">
            <CardHeader label="Ranking" icon={<Trophy className="size-3.5" />} title={ranking ? "Entre quem escolheu participar" : "Só entra quem quiser"} />
            <CardBody>
              {ranking && nickname ? (
                <Board ranking={ranking} nickname={nickname} />
              ) : age === null ? (
                <Closed icon={<Lock />} title="Falta a sua data de nascimento" text="O ranking é só para maiores de 18 anos. Os seus pontos já contam e ficam só com você.">
                  <LinkButton href="/ajustes#perfil" variant="secondary" size="sm">
                    Preencher em Ajustes
                  </LinkButton>
                </Closed>
              ) : isMinorOrUnknown(age) ? (
                <Closed icon={<ShieldCheck />} title="Seus pontos são só seus" text="O ranking é só para maiores de 18 anos. Aqui você acompanha a sua própria evolução, e ninguém mais vê." />
              ) : !open ? (
                <Closed icon={<Lock />} title="Ranking fechado no momento" text="Os seus pontos continuam contando normalmente." />
              ) : (
                <Invitation />
              )}
            </CardBody>
          </Card>

          <Card className="max-lg:order-2">
            <CardHeader label="Sua evolução" icon={<CalendarCheck2 className="size-3.5" />} title={`Últimas ${POINT_WEEKS} semanas`} href="/evolucao/conquistas" hrefLabel="Conquistas" />
            <CardBody>
              <BarSeries
                data={mine.weeks.map((w, i) => ({
                  label: i === mine.weeks.length - 1 ? "Esta" : formatDayMonth(w.start),
                  full: `${formatDayMonth(w.start)} a ${formatDayMonth(addDays(w.start, 6))}`,
                  value: w.points,
                  emphasis: i === mine.weeks.length - 1,
                }))}
                height={170}
                unit={["ponto", "pontos"]}
                emphasisMode
                tableCaption="Pontos por semana (os cinco melhores dias de cada uma)"
              />
              <p className="mt-3 text-xs leading-relaxed text-dim">Cada semana soma os seus {COUNTED_DAYS.semana} melhores dias: dois dias de folga não mudam nada.</p>
            </CardBody>
          </Card>
        </div>

        <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-4">
          <Card className="max-lg:order-1">
            <CardHeader label="Hoje" icon={<ListChecks className="size-3.5" />} title="De onde vêm os seus pontos" />
            <CardBody>
              <ul className="space-y-4" aria-label="Pontos de hoje por parte">
                {mine.today.parts.map((p) => (
                  <li key={p.key}>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="flex items-center gap-1.5 text-[15px] font-semibold text-fg">
                        {p.points >= p.max && <Check className="size-4 text-ok" aria-hidden />}
                        {p.label}
                      </p>
                      <span className="num shrink-0 text-sm text-muted">
                        <span className="font-bold text-fg">{p.points}</span> de {p.max}
                      </span>
                    </div>
                    <Meter value={p.points} max={p.max} tone={p.points >= p.max ? "ok" : "accent"} label={`${p.label}: ${p.points} de ${p.max} pontos`} className="mt-1.5" />
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">{p.how}</p>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>

          <Card className="max-lg:order-3">
            <CardHeader label="Regras" icon={<ShieldCheck className="size-3.5" />} title="Como os pontos funcionam" />
            <CardBody>
              <ul className="space-y-3 text-sm leading-relaxed text-muted">
                {RULES.map((rule) => (
                  <li key={rule.title} className="flex gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
                    <span>
                      <strong className="font-semibold text-fg">{rule.title}</strong> {rule.text}
                    </span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

const RULES = [
  { title: `O dia vale no máximo ${DAY_MAX}.`, text: "Depois disso, mais treino, mais água ou mais registros não somam nada." },
  { title: "Descanso conta como treino.", text: "Um segundo treino no dia não soma, e depois de seis dias seguidos só o descanso pontua." },
  { title: "Comida não vira nota.", text: "Vale registrar a refeição. O que você comeu, a quantidade e as calorias não entram, e pular refeição não dá pontos." },
  { title: "Corpo e carga ficam de fora.", text: "Peso, medidas, cargas, repetições e recordes nunca contam pontos." },
  { title: "O registro é do dia.", text: "Dá para anotar até o dia seguinte. Preencher datas antigas não muda os pontos." },
];

/** Resumo do alto: hoje, semana, total e nível. */
function Summary({ mine }: { mine: PointsSummary }) {
  const { level } = mine;
  return (
    <section aria-label="Seus pontos" className="card-sheen rounded-card border border-gold-line bg-gold-soft p-5 lg:col-span-12">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
        <div className="flex items-center gap-4">
          <LogoMark id="logo-ranking" tone="ouro" halo="var(--mark-gold-halo)" className="size-16" />
          <div>
            <p className="label-caps text-gold">Hoje</p>
            <p className="flex items-baseline gap-2">
              <span className="num text-[44px] font-bold leading-none text-fg" data-testid="pontos-hoje">
                {mine.today.points}
              </span>
              <span className="text-sm text-muted">de {DAY_MAX}</span>
            </p>
          </div>
        </div>
        <dl className="grid w-full min-w-0 grid-cols-2 gap-x-6 gap-y-1 sm:w-auto sm:max-w-xs sm:flex-1">
          <div>
            <dt className="text-xs text-muted">Esta semana</dt>
            <dd className="num text-2xl font-bold text-fg" data-testid="pontos-semana">
              {n(mine.week)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">No total</dt>
            <dd className="num text-2xl font-bold text-fg" data-testid="pontos-total">
              {n(mine.total)}
            </dd>
          </div>
        </dl>
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <p className="text-[15px] font-semibold text-fg">
            Nível {level.level} · {level.title}
          </p>
          <Meter value={level.points - level.floor} max={level.next - level.floor} tone="gold" label={`Progresso para o nível ${level.level + 1}`} className="mt-1.5" />
          <p className="mt-1.5 text-xs text-muted">
            Faltam {points(level.next - level.points)} para o nível {level.level + 1}
          </p>
        </div>
      </div>
    </section>
  );
}

function Closed({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3.5 rounded-2xl border border-line bg-surface-2 p-4" data-testid="ranking-fechado">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-bright [&>svg]:size-5" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-fg">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
        {children && <div className="mt-3">{children}</div>}
      </div>
    </div>
  );
}

/** Antes de entrar: o que as outras pessoas vão ver e o que nunca aparece. */
function Invitation() {
  return (
    <div>
      <p className="text-[15px] leading-relaxed text-fg">Compare a sua constância com a de outras pessoas, sem mostrar quem você é.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-leaf-line bg-leaf-soft p-4">
          <p className="text-sm font-semibold text-ok">Quem participa vê</p>
          <ul className="mt-2 space-y-1.5 text-sm text-fg">
            <li>Um apelido sorteado pelo app</li>
            <li>A posição e o total de pontos</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-line bg-surface-2 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <EyeOff className="size-4 text-muted" aria-hidden /> Nunca aparece
          </p>
          <ul className="mt-2 space-y-1.5 text-sm text-muted">
            <li>Nome, foto, e-mail ou idade</li>
            <li>Treinos, refeições, peso ou qualquer registro seu</li>
          </ul>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <ActionButton action={enterRanking} variant="primary" size="md">
          <Trophy className="size-4" aria-hidden /> Participar do ranking
        </ActionButton>
        <p className="min-w-0 flex-1 basis-48 text-xs leading-relaxed text-dim">Você pode sair quando quiser, e a sua linha some na hora.</p>
      </div>
    </div>
  );
}

const MEDAL: Record<number, string> = { 1: "border-gold-line bg-gold-soft text-gold", 2: "border-line-strong bg-surface-3 text-silver", 3: "border-line bg-bronze/12 text-bronze" };

function Row({ position, nickname, total, me }: { position: number; nickname: string; total: number; me: boolean }) {
  return (
    <li className={cn("flex min-h-14 items-center gap-3 rounded-2xl border px-3 py-2", me ? "border-accent-line bg-accent-soft" : "border-line bg-surface")} data-me={me || undefined}>
      <span className={cn("num flex size-9 shrink-0 items-center justify-center rounded-full border text-[15px] font-bold", MEDAL[position] ?? "border-transparent text-muted")}>
        <span className="sr-only">Posição </span>
        {position}
      </span>
      <span className="min-w-0 flex-1 text-[15px] font-semibold text-fg">
        {nickname} {me && <Badge tone="accent">você</Badge>}
      </span>
      <span className="shrink-0 text-right">
        <span className="num text-lg font-bold text-fg">{n(total)}</span> <span className="text-xs text-muted">{total === 1 ? "ponto" : "pontos"}</span>
      </span>
    </li>
  );
}

function Board({ ranking, nickname }: { ranking: Ranking; nickname: string }) {
  const { me, rows } = ranking;
  return (
    <div>
      <SegmentNav label="Período do ranking" items={PERIODS.map((p) => ({ href: p.id === "semana" ? "/evolucao/ranking" : `/evolucao/ranking?periodo=${p.id}`, label: p.label, active: p.id === ranking.period }))} />
      <p className="mt-3 text-xs text-dim">
        {formatDayMonth(ranking.start)} a {formatDayMonth(ranking.end)} · contam os {COUNTED_DAYS[ranking.period]} melhores dias de cada pessoa
      </p>
      {ranking.tooFew ? (
        <div className="mt-3">
          <Closed icon={<EyeOff />} title="Ainda há poucas pessoas neste período" text="Com menos de três, daria para descobrir quem é quem. A lista abre assim que mais gente pontuar." />
        </div>
      ) : (
        <>
          <ol className="mt-3 space-y-2" aria-label="Classificação">
            {rows.map((r) => (
              <Row key={r.nickname} position={r.position} nickname={r.nickname} total={r.points} me={r.me} />
            ))}
          </ol>
          {me && me.position > RANKING_TOP && (
            <ol className="mt-3 border-t border-dashed border-line-strong pt-3" aria-label="Sua posição">
              <Row position={me.position} nickname={me.nickname} total={me.points} me />
            </ol>
          )}
          {!me && <p className="mt-3 text-sm text-muted">Você ainda não pontuou neste período.</p>}
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-line pt-4">
        <p className="mr-auto text-sm text-muted">
          Seu apelido: <strong className="font-semibold text-fg" data-testid="apelido">{nickname}</strong>
        </p>
        <ActionButton action={changeNickname} variant="ghost" size="sm">
          <RefreshCw className="size-3.5" aria-hidden /> Trocar apelido
        </ActionButton>
        <ConfirmButton action={exitRanking} variant="ghost" size="sm" confirmLabel="Sair mesmo?">
          <LogOut className="size-3.5" aria-hidden /> Sair do ranking
        </ConfirmButton>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-dim">
        As outras pessoas veem só o apelido, a posição e o total. Mais em <Link href="/privacidade" className="font-semibold text-accent-bright hover:underline">Privacidade</Link>.
      </p>
    </div>
  );
}
