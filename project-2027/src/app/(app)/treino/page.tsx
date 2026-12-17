import { CheckCircle2, Footprints, Moon, Timer } from "lucide-react";
import type { Metadata } from "next";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getAgendaRange } from "@/lib/data/agenda";
import { ActiveSessionNotice } from "@/components/features/active-session";
import { getActiveSession, getPlansWithItems, getRecentSessions, getSessionDetail, type SetView } from "@/lib/data/training";
import { addDays, formatDateShort, formatDuration, relativeDayLabel, startOfWeek, weekdayOf, weekdayShort } from "@/lib/dates";
import { describeScheme, schemeOf } from "@/lib/training/set-scheme";
import { formatSeconds, isTimedExercise, isTimedSet } from "@/lib/training/completion";
import { TreinoNav } from "./_components/treino-nav";
import { planColor } from "./_components/plan-color";
import { TodayChecklist, type ChecklistRow } from "./_components/today-checklist";

export const metadata: Metadata = { title: "Treino" };

const kg = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg`;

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
      const realized = done
        .map((s) => (timed || isTimedSet(s.exercise.measure, s) ? (s.durationSec ? formatSeconds(s.durationSec) : "feita") : `${s.loadKg ? `${kg(s.loadKg)} × ` : ""}${s.reps ?? "feita"}`))
        .join(", ");
      return {
        position,
        name: first.exercise.name,
        planned: `${scheme}${first.restSeconds > 0 ? ` · descanso ${first.restSeconds} s` : ""}`,
        totalSets: list.length,
        doneSets: done.length,
        realized: done.length > 0 ? `${done.length} de ${list.length} séries · ${realized}` : null,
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
          planned: `${describeScheme(schemeOf(item))}${item.restSeconds > 0 ? ` · descanso ${item.restSeconds} s` : ""}`,
          totalSets: schemeOf(item).length,
          doneSets: 0,
          realized: null,
        }))
      : [];
  const checklistTitle = activeDetail?.planName ?? plan?.name ?? (day.gymDay ? "Treino livre" : day.restDay ? "Dia de descanso" : "Sem academia hoje");

  return (
    <div>
      <PageHeader eyebrow="Movimento" title="Treino" subtitle="Força, condicionamento e mobilidade no seu ritmo — na academia, em casa ou ao ar livre." />
      <TreinoNav />

      {active && (
        <div className="mb-4">
          <ActiveSessionNotice session={active} today={today} timeZone={profile.timezone} nowMs={nowMs} />
        </div>
      )}

      {/* Semana */}
      <Card className="mb-4">
        <CardBody className="pt-5">
          <p className="label-caps mb-3">Esta semana</p>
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
                  <span className={cn("text-[11px] font-semibold uppercase", isToday ? "text-accent-bright" : "text-dim")}>{weekdayShort(weekdayOf(date))}</span>
                  <span className="num text-lg font-bold leading-none text-fg">{formatDateShort(date).slice(0, 2)}</span>
                  <span className="flex h-5 items-center">
                    {info.sessionDone ? (
                      <CheckCircle2 className="size-4 text-ok" aria-label="Treino feito" />
                    ) : info.restDay ? (
                      <Moon className="size-4 text-dim" aria-label="Descanso" />
                    ) : info.gymDay ? (
                      <span role="img" className={cn("size-2.5 rounded-full", date < today ? "bg-danger/70" : "bg-accent")} aria-label={date < today ? "Treino não registrado" : "Treino previsto"} />
                    ) : (
                      <span className="size-1.5 rounded-full bg-surface-4" aria-hidden />
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-dim">Turquesa: treino previsto · verde: treino registrado · vermelho: previsto e não registrado.</p>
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
                <p className="mb-3 text-sm text-muted">
                  {plan.reminderTime ?? profile.gymTime} · {formatDuration(profile.gymDurationMin)} · {plan.items.length} exercícios. Toque no número para marcar o exercício como feito.
                </p>
                {plan.focus && <p className="-mt-2 mb-3 text-sm text-dim">{plan.focus}</p>}
                <TodayChecklist planId={plan.id} sessionId={null} rows={rows} />
                <div className="mt-4 flex flex-wrap gap-2">
                  <StartWorkoutButton planId={plan.id} label="Abrir treino com cronômetro" variant="secondary" size="lg" />
                  <LinkButton href={`/treino/fichas/${plan.id}`} variant="ghost" size="lg">
                    Editar ficha
                  </LinkButton>
                </div>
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
              <p className="text-sm leading-relaxed text-muted">{day.restDay ? "Dia de descanso planejado." : "Hoje não é dia de treino na sua rotina."}</p>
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
                      {relativeDayLabel(s.date, today)} · {s.summary.completedSets} séries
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
