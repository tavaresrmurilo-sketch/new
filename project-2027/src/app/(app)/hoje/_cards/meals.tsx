import type { ComponentProps } from "react";
import { LinkButton } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-button";
import Link from "@/components/ui/link";
import { SheetButton } from "@/components/ui/sheet";
import { AppleIcon, ArrowIcon } from "@/components/ui/symbols";
import type { suggestForSlot } from "@/lib/data/nutrition";
import { addDays } from "@/lib/dates";
import type { MealRow } from "@/lib/data/nutrition";
import type { MealSlot } from "@/lib/db/schema";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";
import type { MealView } from "@/lib/routine";
import { planRecipeQuick, setMealStatus } from "../../nutricao/actions";
import { PlanMealForm } from "../../nutricao/_components/plan-meal-form";
import { panel, panelAction, panelLine, panelTile, panelTitle, panelTop } from "../_components/panel";
import { DoneButton } from "../_components/routine-check";
import { BodyActions, BodyLine, BodyLinks, BodyNote, BodyTitle, facts } from "./body";

export type MealSuggestion = ReturnType<typeof suggestForSlot>[number];

/** Folha "Registrar refeição", já no horário certo. */
export function RegisterMeal({ slot, today, ...button }: { slot: MealSlot; today: string } & Omit<ComponentProps<typeof SheetButton>, "title" | "children">) {
  return (
    <SheetButton title="Registrar refeição" {...button}>
      <PlanMealForm date={today} slot={slot} slots={MEAL_SLOTS} minDate={addDays(today, -30)} maxDate={today} mode="feita" />
    </SheetButton>
  );
}

/**
 * Alimentação no alto da tela: leva ao diário alimentar do dia. Para menores de 18 anos (ou idade
 * desconhecida) o app nunca fala em calorias: o cartão se chama "Refeições".
 */
export function MealsPanel({ minor }: { minor: boolean }) {
  const name = minor ? "Refeições" : "Calorias";
  return (
    <section aria-label={name} className={`${panel} border-leaf-line`}>
      <Link href="/nutricao/diario" className="u-rounded-22 absolute inset-0 hover:bg-leaf/5">
        <span className={panelTop}>
          <span className={`${panelTile} u-w-117 bg-tile-green text-leaf`} aria-hidden>
            <AppleIcon className="u-size-90" />
          </span>
          <span className="u-ml-22 u-pt-3 min-w-0 max-[350px]:u-ml-12">
            <span className={panelTitle}>{name}</span>
            <span className={panelLine}>Registro alimentar</span>
          </span>
        </span>
        <span className={panelAction}>
          Ver registros
          <ArrowIcon className="u-ml-15 u-size-38" />
        </span>
      </Link>
    </section>
  );
}

/** Uma refeição do plano: o que é, em que ponto está e o que dá para fazer com ela. */
function PlannedMeal({ meal }: { meal: MealRow }) {
  const status = meal.status === "feita" ? "Feita" : meal.status === "pulada" ? "Pulada" : "Planejada";
  return (
    <div>
      <BodyTitle className={meal.status === "pulada" ? "line-through" : undefined}>{meal.title}</BodyTitle>
      <BodyLine>{facts(status, meal.createdBy === "assistente" && "pelo assistente")}</BodyLine>
      {meal.notes && <BodyNote>{meal.notes}</BodyNote>}
      <BodyActions>
        {meal.status === "pulada" ? (
          <ActionButton action={setMealStatus.bind(null, meal.id, "planejada")} variant="soft" size="card" ariaLabel={`Desfazer: ${meal.title}`}>
            Desfazer
          </ActionButton>
        ) : (
          <DoneButton target={{ kind: "refeicao", id: meal.id }} title={meal.title} done={meal.status === "feita"} label="Marcar como feita" />
        )}
        {meal.recipeId && (
          <LinkButton href={`/nutricao/receitas/${meal.recipeId}`} prefetch={false} variant="link" size="card-link">
            Ver receita
          </LinkButton>
        )}
      </BodyActions>
    </div>
  );
}

export function MealBody({ view, suggestion, today, isNext }: { view: MealView; suggestion: MealSuggestion | undefined; today: string; isNext: boolean }) {
  const empty = view.meals.length === 0 && view.entries.length === 0;
  const planned = view.meals.filter((m) => m.status === "planejada");
  return (
    <div className="space-y-[calc(44*var(--u))]">
      {view.meals.map((meal) => (
        <PlannedMeal key={meal.id} meal={meal} />
      ))}
      {view.entries.length > 0 && (
        <div>
          <BodyTitle>No diário alimentar</BodyTitle>
          <ul className="u-mt-8">
            {view.entries.map((entry) => (
              <li key={entry.id} className="num u-px-4 u-text-40 break-words leading-snug text-fg">
                {facts(entry.name, entry.portionLabel)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {empty && (
        <div>
          <BodyTitle>{suggestion ? suggestion.recipe.title : "Nada registrado"}</BodyTitle>
          <BodyLine>
            {suggestion
              ? facts(
                  `Sugestão${suggestion.goalHint ? `: ${suggestion.goalHint}` : ""}`,
                  `${suggestion.recipe.prepMinutes} min`,
                  suggestion.missing.length === 0
                    ? "você tem tudo em casa"
                    : `falta${suggestion.missing.length > 1 ? "m" : ""} ${suggestion.missing
                        .slice(0, 3)
                        .map((m) => m.name.toLowerCase())
                        .join(", ")}`,
                )
              : "Anote o que você comeu neste horário"}
          </BodyLine>
          <BodyActions>
            <RegisterMeal slot={view.slot} today={today} label="Registrar" size="card" />
            <LinkButton href={suggestion ? `/nutricao/receitas/${suggestion.recipe.id}` : `/nutricao/receitas?refeicao=${view.slot}`} prefetch={false} variant="link" size="card-link">
              {suggestion ? "Ver receita" : "Ver receitas"}
            </LinkButton>
          </BodyActions>
        </div>
      )}
      <BodyLinks>
        {!empty && <RegisterMeal slot={view.slot} today={today} label="Registrar mais" variant="link" size="card-link" />}
        {planned.map((meal) => (
          <ActionButton key={meal.id} action={setMealStatus.bind(null, meal.id, "pulada")} variant="link" size="card-link" ariaLabel={`Pular ${meal.title}`}>
            Pular
          </ActionButton>
        ))}
        {empty && suggestion && (
          <>
            <ActionButton action={planRecipeQuick.bind(null, today, view.slot, suggestion.recipe.id)} variant="link" size="card-link" ariaLabel={`Planejar esta: ${suggestion.recipe.title}`}>
              Planejar esta
            </ActionButton>
            <LinkButton href={`/nutricao/receitas?refeicao=${view.slot}`} prefetch={false} variant="link" size="card-link">
              Outras receitas
            </LinkButton>
          </>
        )}
        <LinkButton href="/nutricao" variant="link" size="card-link">
          Abrir alimentação
        </LinkButton>
        {isNext && (
          <LinkButton href={`/assistente?q=${encodeURIComponent("O que posso comer agora?")}`} variant="link" size="card-link">
            Perguntar ao assistente
          </LinkButton>
        )}
      </BodyLinks>
    </div>
  );
}
