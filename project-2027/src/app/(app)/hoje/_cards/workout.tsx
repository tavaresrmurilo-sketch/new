import type { ReactNode } from "react";
import { StartWorkoutButton } from "@/components/features/start-workout";
import { LinkButton } from "@/components/ui/button";
import Link from "@/components/ui/link";
import type { AppContext } from "@/lib/context";
import { planForWeekday } from "@/lib/data/agenda";
import type { TodayData } from "@/lib/data/today";
import { addDays, formatDuration, relativeDayLabel, weekdayOf } from "@/lib/dates";
import { plural } from "@/lib/plural";
import { workoutNoun } from "@/lib/profile-options";
import { schemeOf } from "@/lib/training/set-scheme";
import { BodyActions, BodyLine, BodyLinks, BodyNote, BodyTitle, facts } from "./body";

const inlineLink = "font-bold text-go underline-offset-4 hover:underline";

const allWorkouts = (
  <LinkButton href="/treino" variant="link" size="card-link">
    Todos os treinos
  </LinkButton>
);

/** O treino do dia, de qualquer ângulo: em andamento, previsto, concluído, ou o próximo dia de treino. */
export function workoutCard(ctx: AppContext, data: TodayData): { name: string; done: boolean; rest: boolean; body: ReactNode } {
  const { profile, today } = ctx;
  const { day, activeSession } = data;
  const plans = data.plans ?? [];
  const plan = day.plan ? (plans.find((p) => p.id === day.plan!.id) ?? null) : null;
  const finished = (data.recentSessions ?? []).find((s) => s.date === today) ?? null;
  const done = Boolean(finished) || day.sessionDone;
  const noun = workoutNoun(profile.trainingPlace).title;

  let next: { date: string; planName: string | null } | null = null;
  if (!day.gymDay || done) {
    for (let i = 1; i <= 7 && !next; i++) {
      const date = addDays(today, i);
      if (profile.gymDays.includes(weekdayOf(date))) next = { date, planName: planForWeekday(plans, weekdayOf(date))?.name ?? null };
    }
  }
  const nextLine = next && `Próximo treino: ${relativeDayLabel(next.date, today)}, ${profile.gymTime}${next.planName ? ` (${next.planName})` : ""}`;

  if (activeSession) {
    return {
      name: noun,
      done: false,
      rest: false,
      body: (
        <>
          <BodyTitle>{activeSession.planName}</BodyTitle>
          <BodyLine>Treino em andamento</BodyLine>
          <BodyActions>
            <LinkButton href={`/treino/sessao/${activeSession.id}`} size="card">
              Continuar treino
            </LinkButton>
            {allWorkouts}
          </BodyActions>
        </>
      ),
    };
  }

  if (done) {
    return {
      name: noun,
      done: true,
      rest: false,
      body: (
        <>
          <BodyTitle>{finished?.planName ?? plan?.name ?? "Treino concluído"}</BodyTitle>
          <BodyLine>
            {finished
              ? facts(
                  plural(finished.summary.exercises, "exercício", "exercícios"),
                  plural(finished.summary.completedSets, "série feita", "séries feitas"),
                  finished.summary.volumeKg > 0 && `${finished.summary.volumeKg.toLocaleString("pt-BR")} kg`,
                )
              : "Treino de hoje concluído"}
          </BodyLine>
          {nextLine && <BodyNote>{nextLine}</BodyNote>}
          <BodyActions>
            {finished && (
              <LinkButton href={`/treino/resumo/${finished.id}`} variant="soft" size="card">
                Ver resumo
              </LinkButton>
            )}
            {allWorkouts}
          </BodyActions>
        </>
      ),
    };
  }

  if (day.gymDay) {
    const sets = plan ? plan.items.reduce((sum, item) => sum + schemeOf(item).length, 0) : 0;
    return {
      name: noun,
      done: false,
      rest: false,
      body: (
        <>
          <BodyTitle>{plan?.name ?? "Treino livre"}</BodyTitle>
          <BodyLine>{plan ? facts(plural(plan.items.length, "exercício", "exercícios"), plural(sets, "série", "séries")) : formatDuration(profile.gymDurationMin)}</BodyLine>
          {!plan && plans.length === 0 && (
            <BodyNote>
              Nenhuma ficha ainda.{" "}
              <Link href="/treino/fichas" className={inlineLink}>
                Cadastrar a ficha da academia
              </Link>{" "}
              ou{" "}
              <Link href="/treino/importar" className={inlineLink}>
                importar
              </Link>
              .
            </BodyNote>
          )}
          <BodyActions>
            <StartWorkoutButton planId={plan?.id} size="card" icon={null} />
            {plan ? (
              <LinkButton href={`/treino/fichas/${plan.id}`} variant="link" size="card-link">
                Ver ficha
              </LinkButton>
            ) : (
              allWorkouts
            )}
          </BodyActions>
        </>
      ),
    };
  }

  const rest = day.restDay;
  return {
    name: rest ? (rest.type === "ativo" ? "Recuperação ativa" : "Dia de descanso") : "Sem treino hoje",
    done: false,
    rest: true,
    body: (
      <>
        <BodyTitle>{rest || next ? "Descansar faz parte do treino" : plans.length === 0 ? "Monte o seu treino" : "Escolha os dias de treino"}</BodyTitle>
        <BodyLine>
          {nextLine ??
            (rest
              ? "Uma mobilidade leve ajuda, se quiser."
              : plans.length === 0
                ? "Importe a ficha da academia, cadastre à mão ou use um treino pronto: a do dia aparece aqui."
                : "A ficha do dia aparece aqui nos dias que você escolher.")}
        </BodyLine>
        {rest?.notes && <BodyNote>{rest.notes}</BodyNote>}
        <BodyActions>
          {plans.length === 0 ? (
            <LinkButton href="/treino/fichas" size="card">
              Montar meu treino
            </LinkButton>
          ) : (
            !next && (
              <LinkButton href="/agenda/rotina" size="card">
                Escolher os dias
              </LinkButton>
            )
          )}
          <StartWorkoutButton label="Treino livre" variant="link" size="card-link" icon={null} />
          <LinkButton href="/recuperacao" variant="link" size="card-link">
            Abrir recuperação
          </LinkButton>
        </BodyActions>
        {plans.length > 0 && <BodyLinks>{allWorkouts}</BodyLinks>}
      </>
    ),
  };
}
