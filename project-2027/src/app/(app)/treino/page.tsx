import { CheckCircle2, ChevronRight, ClipboardList, FileUp, Footprints, Moon, Sparkles, Timer } from "lucide-react";
import type { Metadata } from "next";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { SectionTop } from "@/components/shell/section-top";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getAgendaRange } from "@/lib/data/agenda";
import { ActiveSessionNotice } from "@/components/features/active-session";
import { getActiveSession, getPlansWithItems, getRecentSessions, getSessionDetail, type SetView } from "@/lib/data/training";
import { addDays, formatDateShort, formatDuration, relativeDayLabel, startOfWeek, weekdayOf, weekdayShort, zonedNow } from "@/lib/dates";
import { plural } from "@/lib/plural";
import { describeScheme, schemeOf } from "@/lib/training/set-scheme";
import { isTimedExercise, isTimedSet } from "@/lib/training/completion";
import { setsText } from "@/lib/training/live";
import { planColor } from "./_components/plan-color";
import { TodayChecklist, type ChecklistRow } from "./_components/today-checklist";

export const metadata: Metadata = { title: "Treino" };

const WAYS_TO_START = [
  { href: "/treino/importar", icon: FileUp, title: "Importar a minha ficha", text: "PDF, foto, captura de tela ou texto. Você confere tudo antes de salvar." },
  { href: "/treino/fichas", icon: ClipboardList, title: "Cadastrar à mão", text: "Exercícios, séries, repetições, cargas e descanso." },
  { href: "/treino/fichas#prontos", icon: Sparkles, title: "Usar um treino pronto", text: "Para academia, casa ou ar livre, no seu nível." },
];

/** Quem ainda não tem ficha: os três caminhos para ter uma, no lugar de uma semana vazia. */
function StartHere() {
  return (
    <Card className="mb-4 border-accent-line">
      <CardHeader label="Comece por aqui" title="Qual treino você vai seguir?" />
      <CardBody className="pt-1">
        <ul className="divide-y divide-line">
          {WAYS_TO_START.map(({ href, icon: Icon, title, text }) => (
            <li key={href}>
              <Link href={href} className="group flex min-h-16 items-center gap-3 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-tile text-accent">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-fg group-hover:text-accent-bright">{title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">{text}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

/** Linhas da ficha do dia a partir do treino aberto: planejado (da ficha) e o que já foi feito. */
function rowsFromSession(sets: SetView[]): ChecklistRow[] {
  const groups = new Map<number, SetView[]>();
  for (const set of sets) groups.set(set.position, [...(groups.get(set.position) ?? []), set]);
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([position, list]) => {
      const first = list[0]!;
      const timed = isTimedExercise(first.exercise.measure, first.targetReps);
      const scheme = describeScheme(list.map((s) => ({ reps: s.targetReps ?? "", loadKg: timed ? null : s.targetLoadKg })));
      const done = list.filter((s) => s.completed);
      const realized = setsText(done, timed || done.some((s) => isTimedSet(s.exercise.measure, s)));
      return {
        position,
        name: first.exercise.name,
        planned: `${scheme}${first.restSeconds > 0 ? ` · descanso ${first.restSeconds}\u00a0s` : ""}`,
        totalSets: list.length,
        doneSets: done.length,
        realized: done.length > 0 ? `${done.length} de ${list.length} ${list.length === 1 ? "série" : "séries"}${realized ? ` · ${realized}` : ""}` : null,
      };
    });
}

export default async function TrainingPage() {
  const { user, profile, today, tz, nowMs } = await getContext();
  const weekStart = startOfWeek(today);
  const [range, plans, active, recent] = await Promise.all([
    getAgendaRange(user.id, profile, weekStart, addDays(weekStart, 6), { includeMeals: false, includeRoutine: false }),
    getPlansWithItems(user.id, true),
    getActiveSession(user.id),
    getRecentSessions(user.id, 14),
  ]);
  const day = range.get(today)!;
  const plan = day.plan ? plans.find((p) => p.id === day.plan!.id) ?? null : null;
  // Ficha do dia com marcação direta: o treino aberto (se houver) ou a ficha de hoje.
  const activeDetail = active ? await getSessionDetail(user.id, active.id) : null;
  const rows: ChecklistRow[] = activeDetail
    ? rowsFromSession(activeDetail.sets)
    : plan
      ? plan.items.map((item, position) => ({
          position,
          name: item.exercise.name,
          planned: `${describeScheme(schemeOf(item))}${item.restSeconds > 0 ? ` · descanso ${item.restSeconds}\u00a0s` : ""}`,
          totalSets: schemeOf(item).length,
          doneSets: 0,
          realized: null,
        }))
      : [];
  const noPlans = plans.length === 0 && !activeDetail;
  const noDays = profile.gymDays.length === 0;
  // Quem acabou de criar a conta não deixou treino nenhum para trás: a cobrança começa no dia seguinte ao cadastro.
  const startedOn = profile.onboardedAt ? zonedNow(tz, profile.onboardedAt).date : null;
  const missed = (date: string) => date < today && (startedOn === null || date > startedOn);
  const checklistTitle = activeDetail?.planName ?? plan?.name ?? (day.gymDay ? "Treino livre" : day.restDay ? "Dia de descanso" : "Sem treino hoje");

  return (
    <div>
      <SectionTop path="/treino" />

      {active && (
        <div className="mb-4">
          <ActiveSessionNotice session={active} today={today} timeZone={profile.timezone} nowMs={nowMs} />
        </div>
      )}

      {noPlans && <StartHere />}

      {/* Semana */}
      <Card className="mb-4">
        <CardBody className="pt-4">
          <p className="group-title mb-3">Esta semana</p>
          <div className="grid grid-cols-7 gap-1.5">
            {[...range.entries()].map(([date, info]) => {
              const isToday = date === today;
              return (
                <div
                  key={date}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-2xl border py-3",
                    isToday ? "border-accent-line bg-accent-soft" : "border-line bg-surface-2/50",
                  )}
                >
                  <span className={cn("text-xs font-semibold", isToday ? "text-accent-bright" : "text-dim")}>{weekdayShort(weekdayOf(date))}</span>
                  <span className="num text-lg font-bold leading-none text-fg">{formatDateShort(date).slice(0, 2)}</span>
                  <span className="flex h-5 items-center">
                    {info.sessionDone ? (
                      <CheckCircle2 className="size-4 text-ok" aria-label="Treino feito" />
                    ) : info.restDay ? (
                      <Moon className="size-4 text-dim" aria-label="Descanso" />
                    ) : info.gymDay && (date >= today || missed(date)) ? (
                      <span role="img" className={cn("size-2.5 rounded-full", missed(date) ? "bg-danger/70" : "bg-accent")} aria-label={missed(date) ? "Treino não registrado" : "Treino previsto"} />
                    ) : (
                      <span className="size-1.5 rounded-full bg-surface-4" aria-hidden />
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-dim">Azul: treino previsto · verde: treino registrado · vermelho: previsto e não registrado.</p>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader label={activeDetail ? "Treino em andamento" : day.gymDay ? "Treino de hoje" : "Hoje"} title={checklistTitle} />
          <CardBody>
            {activeDetail && rows.length > 0 ? (
              <TodayChecklist planId={activeDetail.planId} sessionId={activeDetail.id} rows={rows} />
            ) : day.gymDay && plan && !day.sessionDone ? (
              <>
                <p className="text-sm text-muted">
                  {plan.reminderTime ?? profile.gymTime} · {formatDuration(profile.gymDurationMin)} · {plural(plan.items.length, "exercício", "exercícios")}{plan.focus ? ` · ${plan.focus}` : ""}
                </p>
                <div className="mb-5 mt-3 flex flex-wrap gap-2">
                  <StartWorkoutButton planId={plan.id} label="Começar treino" size="lg" className="flex-1" />
                  <LinkButton href={`/treino/fichas/${plan.id}`} variant="secondary" size="lg">
                    Ver ficha
                  </LinkButton>
                </div>
                <p className="mb-3 text-xs leading-relaxed text-dim">Já fez? Toque no número para marcar o exercício inteiro, com os valores da ficha.</p>
                <TodayChecklist planId={plan.id} sessionId={null} rows={rows} />
              </>
            ) : day.gymDay && plan ? (
              <>
                <ol className="divide-y divide-line rounded-2xl border border-line">
                  {plan.items.map((item, i) => (
                    <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                      <span className="num w-5 text-sm font-bold text-dim">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-medium text-fg">{item.exercise.name}</p>
                        <p className="text-xs text-muted">{describeScheme(schemeOf(item))}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Badge tone="ok">Treino de hoje registrado</Badge>
                  <LinkButton href={`/treino/fichas/${plan.id}`} variant="secondary" size="sm">
                    Ver ficha
                  </LinkButton>
                </div>
              </>
            ) : day.gymDay && noPlans ? (
              <div>
                <p className="text-sm leading-relaxed text-muted">Ainda sem ficha? Faça um treino livre e registre os exercícios na hora.</p>
                <StartWorkoutButton label="Treino livre" variant="secondary" className="mt-3" />
              </div>
            ) : day.gymDay ? (
              <EmptyState
                compact
                title="Nenhuma ficha para hoje"
                description="Cadastre ou importe a ficha que você recebeu da academia e escolha os dias dela, ou faça um treino livre registrando os exercícios na hora."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <LinkButton href="/treino/fichas">Cadastrar ficha</LinkButton>
                    <LinkButton href="/treino/importar" variant="secondary">
                      Importar ficha
                    </LinkButton>
                    <StartWorkoutButton label="Treino livre" variant="ghost" />
                  </div>
                }
              />
            ) : (
              <div>
                <p className="text-sm leading-relaxed text-muted">
                  {day.restDay ? "Dia de descanso planejado." : noDays ? "Você ainda não escolheu os dias de treino. Com eles, a ficha do dia aparece aqui e os lembretes funcionam." : "Hoje não é dia de treino na sua rotina."}
                </p>
                {noDays && !day.restDay && (
                  <LinkButton href="/agenda/rotina" variant="secondary" size="sm" className="mt-3">
                    Escolher os dias
                  </LinkButton>
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader label="Outras atividades (opcional)" icon={<Footprints className="size-3.5" />} />
            <CardBody>
              <p className="mb-3 text-xs leading-relaxed text-dim">Ficam fora da sua ficha: use só se quiser.</p>
              <div className="flex flex-col gap-2">
                <LinkButton href="/recuperacao/mobilidade" variant="secondary" className="justify-start">
                  Mobilidade e alongamento
                </LinkButton>
                <LinkButton href="/recuperacao" variant="secondary" className="justify-start">
                  Recuperação e check-in
                </LinkButton>
                {!activeDetail && <StartWorkoutButton label="Treino livre (fora da ficha)" variant="secondary" className="justify-start" />}
                <LinkButton href="/treino/fichas#prontos" variant="ghost" className="justify-start">
                  Treinos prontos
                </LinkButton>
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader label="Princípios" icon={<Timer className="size-3.5" />} />
            <CardBody>
              <ul className="space-y-2.5 text-sm leading-relaxed text-muted">
                <li><span className="font-semibold text-fg">Técnica primeiro.</span> Só aumente a carga com execução perfeita.</li>
                <li><span className="font-semibold text-fg">Progressão gradual.</span> Pequenos aumentos de carga, volume ou tempo, semana a semana.</li>
                <li><span className="font-semibold text-fg">Descanso conta.</span> Respeite os intervalos e os dias de recuperação.</li>
                <li><span className="font-semibold text-fg">Dor é sinal de parar.</span> Interrompa o exercício e procure um profissional de saúde se persistir.</li>
              </ul>
            </CardBody>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader label="Últimos treinos" href="/treino/historico" hrefLabel="Histórico" />
        <CardBody className="pt-2">
          {recent.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">Nenhum treino registrado ainda. O primeiro fica marcado aqui.</p>
          ) : (
            <ul className="divide-y divide-line">
              {recent.slice(0, 4).map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <span className="size-2.5 rounded-full" style={{ background: planColor(plans.find((p) => p.id === s.planId)?.color ?? "blue") }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-fg">{s.planName}</p>
                    <p className="text-xs text-muted">
                      {relativeDayLabel(s.date, today)} · {plural(s.summary.completedSets, "série", "séries")}
                      {s.summary.volumeKg > 0 ? ` · ${s.summary.volumeKg.toLocaleString("pt-BR")} kg` : ""}
                      {s.perceivedEffort ? ` · esforço ${s.perceivedEffort}/10` : ""}
                    </p>
                  </div>
                  {s.finishedAt && (
                    <span className="text-xs tabular-nums text-dim">
                      {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(s.startedAt)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
