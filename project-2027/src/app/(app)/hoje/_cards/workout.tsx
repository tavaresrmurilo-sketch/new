import { ChevronRight, Dumbbell, Play } from "lucide-react";
import Link from "next/link";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { buttonClasses, LinkButton } from "@/components/ui/button";
import type { AppContext } from "@/lib/context";
import { planForWeekday } from "@/lib/data/agenda";
import type { TodayData } from "@/lib/data/today";
import { addDays, formatDuration, relativeDayLabel, weekdayOf } from "@/lib/dates";
import { plural } from "@/lib/plural";

const roundAction = "rounded-full bg-accent bg-brand text-white hover:brightness-110 hover:text-white";

/** O treino do dia, de qualquer ângulo: em andamento, previsto, concluído, ou o próximo dia de treino. */
export function workoutCard(ctx: AppContext, data: TodayData) {
  const { profile, today } = ctx;
  const { day, activeSession } = data;
  const plans = data.plans ?? [];
  const plan = day.plan ? (plans.find((p) => p.id === day.plan!.id) ?? null) : null;
  const finished = (data.recentSessions ?? []).find((s) => s.date === today) ?? null;
  const done = Boolean(finished) || day.sessionDone;

  let next: { date: string; planName: string | null } | null = null;
  if (!day.gymDay || done) {
    for (let i = 1; i <= 7 && !next; i++) {
      const date = addDays(today, i);
      if (profile.gymDays.includes(weekdayOf(date))) next = { date, planName: planForWeekday(plans, weekdayOf(date))?.name ?? null };
    }
  }
  const nextLine = next && `Próximo: ${relativeDayLabel(next.date, today)}, ${profile.gymTime}${next.planName ? ` · ${next.planName}` : ""}`;

  if (activeSession) {
    return {
      title: "Treino em andamento",
      summary: activeSession.planName,
      done: false,
      action: (
        <Link href={`/treino/sessao/${activeSession.id}`} aria-label={`Continuar: ${activeSession.planName}`} className={buttonClasses("ghost", "icon", roundAction)}>
          <Play className="size-4 fill-current" aria-hidden />
        </Link>
      ),
      body: (
        <LinkButton href={`/treino/sessao/${activeSession.id}`}>
          <Play className="size-4 fill-current" aria-hidden /> Continuar treino
        </LinkButton>
      ),
    };
  }

  if (done) {
    return {
      title: finished?.planName ?? plan?.name ?? "Treino",
      summary: finished
        ? `${plural(finished.summary.completedSets, "série", "séries")} · ${plural(finished.summary.exercises, "exercício", "exercícios")}`
        : "Treino de hoje concluído",
      done: true,
      action: finished ? (
        <Link href={`/treino/resumo/${finished.id}`} aria-label="Ver o resumo do treino" className={buttonClasses("ghost", "icon-sm", "rounded-full")}>
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      ) : null,
      body: (
        <div className="space-y-3">
          {finished && (
            <p className="text-[15px] leading-relaxed text-fg">
              Treino de hoje concluído: {plural(finished.summary.completedSets, "série", "séries")} em {plural(finished.summary.exercises, "exercício", "exercícios")}
              {finished.summary.volumeKg > 0 ? `, ${finished.summary.volumeKg.toLocaleString("pt-BR")} kg de volume` : ""}.
            </p>
          )}
          {nextLine && <p className="text-sm text-muted">{nextLine}</p>}
          <div className="flex flex-wrap gap-2">
            {finished && (
              <LinkButton href={`/treino/resumo/${finished.id}`} variant="secondary" size="sm">
                Ver resumo
              </LinkButton>
            )}
            <LinkButton href="/treino" variant="ghost" size="sm">
              Todos os treinos
            </LinkButton>
          </div>
        </div>
      ),
    };
  }

  if (day.gymDay) {
    return {
      title: plan?.name ?? "Treino livre",
      summary: [plan ? plural(plan.items.length, "exercício", "exercícios") : null, formatDuration(profile.gymDurationMin)].filter(Boolean).join(" · "),
      done: false,
      action: <StartWorkoutButton planId={plan?.id} label={<span className="sr-only">Iniciar treino</span>} variant="ghost" size="icon" className={roundAction} />,
      body: (
        <div className="space-y-3">
          {plan?.focus && <p className="text-[15px] leading-relaxed text-fg">{plan.focus}</p>}
          {plan && plan.items.length > 0 && (
            <p className="text-sm leading-relaxed text-muted">
              {plan.items
                .slice(0, 6)
                .map((i) => i.exercise.name)
                .join(", ")}
              {plan.items.length > 6 ? ` e mais ${plan.items.length - 6}` : ""}
            </p>
          )}
          {!plan && plans.length === 0 && (
            <p className="text-sm leading-relaxed text-muted">
              Nenhuma ficha ainda.{" "}
              <Link href="/treino/fichas" className="font-semibold text-accent-bright hover:underline">
                Cadastrar a ficha da academia
              </Link>{" "}
              ou{" "}
              <Link href="/treino/importar" className="font-semibold text-accent-bright hover:underline">
                importar
              </Link>
              .
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <StartWorkoutButton planId={plan?.id} size="sm" />
            {plan && (
              <LinkButton href={`/treino/fichas/${plan.id}`} variant="secondary" size="sm">
                Ver ficha
              </LinkButton>
            )}
            <LinkButton href="/treino" variant="ghost" size="sm">
              Todos os treinos
            </LinkButton>
          </div>
        </div>
      ),
    };
  }

  const rest = day.restDay;
  return {
    title: rest ? (rest.type === "ativo" ? "Recuperação ativa" : "Dia de descanso") : "Sem treino hoje",
    summary: nextLine ?? (rest ? "Descansar vale tanto quanto treinar" : plans.length === 0 ? "Monte o seu treino" : "Escolha os dias de treino"),
    done: false,
    action: null,
    body: (
      <div className="space-y-3">
        {rest?.notes && <p className="whitespace-pre-line text-[15px] leading-relaxed text-fg">{rest.notes}</p>}
        <p className="text-sm leading-relaxed text-muted">
          {rest || next
            ? "Descansar faz parte do treino. Uma mobilidade leve ajuda, se quiser."
            : plans.length === 0
              ? "Importe a ficha da academia, cadastre à mão ou use um treino pronto: a do dia aparece aqui."
              : "Escolha os dias de treino para a ficha do dia aparecer aqui."}
        </p>
        <div className="flex flex-wrap gap-2">
          {plans.length === 0 ? (
            <LinkButton href="/treino/fichas" variant="secondary" size="sm">
              Montar meu treino
            </LinkButton>
          ) : (
            !next && (
              <LinkButton href="/agenda/rotina" variant="secondary" size="sm">
                Escolher os dias
              </LinkButton>
            )
          )}
          {rest && (
            <LinkButton href="/recuperacao" variant="secondary" size="sm">
              Abrir recuperação
            </LinkButton>
          )}
          <StartWorkoutButton label="Treino livre" variant="ghost" size="sm" icon={<Dumbbell className="size-4" aria-hidden />} />
        </div>
      </div>
    ),
  };
}
