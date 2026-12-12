import { ArrowRight, CheckCircle2, Moon, ShieldCheck, Timer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getAgendaRange } from "@/lib/data/agenda";
import { getCheckin, getSleepFor } from "@/lib/data/recovery";
import { getActiveSession, getLastPerformance, getPlansWithItems, getRecentExerciseSessions, getRecentSessions } from "@/lib/data/training";
import { addDays, diffDays, formatDateShort, formatDuration, relativeDayLabel, startOfWeek, weekdayOf, weekdayShort } from "@/lib/dates";
import { formatKg, recoveryRecommendations } from "@/lib/training/progress";
import { suggestProgression } from "@/lib/training/progression";
import { TreinoNav } from "./_components/treino-nav";
import { planColor } from "./_components/plan-color";

export const metadata: Metadata = { title: "Treino" };

const TONE_CLASS = { ok: "border-ok/25 bg-ok-soft text-ok", warn: "border-warn/25 bg-warn-soft text-warn", danger: "border-danger/30 bg-danger-soft text-danger", info: "border-line bg-surface-2 text-muted" } as const;

export default async function TrainingPage() {
  const { user, profile, today, tz, ageGroup } = await getContext();
  const weekStart = startOfWeek(today);
  const [range, plans, active, recent, checkin, sleep] = await Promise.all([
    getAgendaRange(user.id, profile, weekStart, addDays(weekStart, 6), { includeMeals: false, includeRoutine: false }),
    getPlansWithItems(user.id, true),
    getActiveSession(user.id),
    getRecentSessions(user.id, 14),
    getCheckin(user.id, today),
    getSleepFor(user.id, today),
  ]);
  const day = range.get(today)!;
  const plan = day.plan ? plans.find((p) => p.id === day.plan!.id) ?? null : null;
  const planExerciseIds = plan ? plan.items.map((i) => i.exerciseId) : [];
  const [last, history] = await Promise.all([getLastPerformance(user.id, planExerciseIds), getRecentExerciseSessions(user.id, planExerciseIds, 2)]);

  // Dias seguidos com treino (terminando hoje ou ontem).
  const doneDates = new Set(recent.map((s) => s.date));
  let streak = 0;
  for (let d = doneDates.has(today) ? today : addDays(today, -1); doneDates.has(d); d = addDays(d, -1)) streak++;
  const lastSession = recent[0] ?? null;
  const recommendations = recoveryRecommendations({
    daysSinceLastSession: lastSession ? diffDays(lastSession.date, today) : null,
    consecutiveTrainingDays: streak,
    lastEffort: lastSession?.perceivedEffort ?? null,
    soreness: checkin?.soreness ?? null,
    sleepMinutes: sleep?.durationMin ?? null,
    pain: Boolean(checkin?.pain),
    isGymDay: day.gymDay,
    isRestDay: Boolean(day.restDay),
  });

  return (
    <div>
      <PageHeader eyebrow="Movimento" title="Treino" subtitle="Força, condicionamento e mobilidade no seu ritmo — na academia, em casa ou ao ar livre." />
      <TreinoNav />

      {active && (
        <Link href={`/treino/sessao/${active.id}`} className="mb-4 flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-accent-line bg-accent-soft px-5 py-4">
          <span>
            <span className="label-caps text-accent-bright">Em andamento</span>
            <span className="mt-0.5 block text-[15px] font-semibold text-fg">{active.planName}</span>
          </span>
          <span className="flex items-center gap-1 text-sm font-semibold text-accent-bright">
            Continuar <ArrowRight className="size-4" />
          </span>
        </Link>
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
          <CardHeader label={day.gymDay ? "Treino de hoje" : "Hoje"} title={plan?.name ?? (day.gymDay ? "Treino livre" : day.restDay ? "Dia de descanso" : "Sem academia hoje")} />
          <CardBody>
            {day.gymDay && plan ? (
              <>
                <p className="text-sm text-muted">
                  {profile.gymTime} · {formatDuration(profile.gymDurationMin)} · {plan.items.length} exercícios
                </p>
                {plan.focus && <p className="mt-1 text-sm text-dim">{plan.focus}</p>}
                <ol className="mt-4 divide-y divide-line rounded-2xl border border-line">
                  {plan.items.map((item, i) => {
                    const prev = last.get(item.exerciseId);
                    const suggestion = suggestProgression({ measure: item.exercise.measure, target: item.reps, history: history.get(item.exerciseId) ?? [], ageGroup });
                    return (
                      <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                        <span className="num w-5 text-sm font-bold text-dim">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium text-fg">{item.exercise.name}</p>
                          <p className="text-xs text-muted">
                            {item.sets} × {item.reps} · descanso {item.restSeconds}s
                            {prev?.loadKg ? ` · última: ${formatKg(prev.loadKg)}` : item.targetLoadKg ? ` · alvo: ${formatKg(item.targetLoadKg)}` : ""}
                          </p>
                          {suggestion && suggestion.kind !== "manter" && <p className="mt-0.5 text-xs font-medium text-accent-bright">Sugestão: {suggestion.title.charAt(0).toLowerCase() + suggestion.title.slice(1)}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-4 flex flex-wrap gap-2">
                  {day.sessionDone ? (
                    <Badge tone="ok">Treino de hoje registrado</Badge>
                  ) : (
                    <StartWorkoutButton planId={plan.id} size="lg" />
                  )}
                  <LinkButton href={`/treino/fichas/${plan.id}`} variant="secondary" size={day.sessionDone ? "sm" : "lg"}>
                    Editar ficha
                  </LinkButton>
                </div>
              </>
            ) : day.gymDay ? (
              <EmptyState
                compact
                title="Nenhuma ficha para hoje"
                description="Associe uma ficha a este dia da semana ou faça um treino livre registrando os exercícios na hora."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <StartWorkoutButton label="Treino livre" />
                    <LinkButton href="/treino/fichas" variant="secondary">
                      Fichas
                    </LinkButton>
                  </div>
                }
              />
            ) : (
              <div>
                <p className="text-sm leading-relaxed text-muted">
                  {day.restDay ? "Descanso planejado: o corpo fica mais forte quando se recupera." : "Hoje não é dia de treino."} Se quiser, faça uma caminhada leve ou uma rotina de mobilidade.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <LinkButton href="/recuperacao/mobilidade" variant="secondary">
                    Mobilidade
                  </LinkButton>
                  <StartWorkoutButton label="Registrar treino extra" variant="ghost" />
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader label="Recuperação e prontidão" icon={<ShieldCheck className="size-3.5" />} />
            <CardBody>
              <ul className="space-y-2">
                {recommendations.map((r, i) => (
                  <li key={i} className={cn("rounded-2xl border px-4 py-3 text-sm leading-relaxed", TONE_CLASS[r.tone])}>
                    {r.text}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] leading-relaxed text-dim">
                Baseado no seu check-in, sono e treinos registrados.{" "}
                {!checkin && (
                  <Link href="/recuperacao" className="text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                    Faça o check-in de hoje
                  </Link>
                )}
              </p>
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
