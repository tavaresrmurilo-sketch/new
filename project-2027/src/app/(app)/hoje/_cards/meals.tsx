import { ChefHat, ChevronRight, NotebookPen, Plus, Sparkles, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { LinkButton } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-button";
import { ProgressRing } from "@/components/ui/progress-ring";
import { SheetButton } from "@/components/ui/sheet";
import type { suggestForSlot } from "@/lib/data/nutrition";
import { addDays } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import type { MealView } from "@/lib/routine";
import { planRecipeQuick, setMealStatus } from "../../nutricao/actions";
import { PlanMealForm } from "../../nutricao/_components/plan-meal-form";
import { RecipeThumb } from "../../nutricao/_components/recipe-art";
import { panel, panelMain, panelMore } from "../_components/panel";
import { RoutineCheck } from "../_components/routine-check";

export type MealSuggestion = ReturnType<typeof suggestForSlot>[number];

/** Folha "Registrar refeição", já no horário certo. */
function RegisterMeal({ slot, today, ...button }: { slot: MealSlot; today: string } & Omit<ComponentProps<typeof SheetButton>, "title" | "children">) {
  return (
    <SheetButton title="Registrar refeição" {...button}>
      <PlanMealForm date={today} slot={slot} slots={MEAL_SLOTS} minDate={addDays(today, -30)} maxDate={today} mode="feita" />
    </SheetButton>
  );
}

/** Alimentação no alto da tela: refeições registradas hoje e a próxima. Sem calorias nem notas para a comida. */
export function MealsPanel({ views, next, fallback, today }: { views: MealView[]; next: MealView | null; fallback: MealSlot; today: string }) {
  const done = views.filter((v) => v.done).length;
  return (
    <section aria-label="Alimentação" className={panel}>
      <Link href="/nutricao" className="-m-1 flex min-h-9 items-center gap-1.5 rounded-lg p-1 text-[15px] font-bold text-ok max-[359px]:gap-1">
        <UtensilsCrossed className="size-4 shrink-0" aria-hidden />
        Alimentação
        <ChevronRight className="ml-auto size-4 shrink-0 text-dim max-[359px]:hidden" aria-hidden />
      </Link>
      <div className="mt-2 flex justify-center">
        <ProgressRing value={views.length > 0 ? done / views.length : 0} size={104} stroke={9} color="var(--color-leaf)" track="var(--color-leaf-soft)" label={`Refeições de hoje: ${done} de ${views.length} registradas`}>
          <span className="num text-[28px] font-bold leading-none text-fg">{done}</span>
          <span className="mt-1 text-[11px] leading-none text-muted">de {views.length}</span>
        </ProgressRing>
      </div>
      <p className="mt-2 min-h-4 text-center text-xs leading-4 text-muted">
        {next ? (
          <>
            {SLOT_LABEL[next.slot]}, <span className="num">{next.time}</span>
          </>
        ) : views.length > 0 && done === views.length ? (
          <span className="font-semibold text-ok">Tudo registrado</span>
        ) : (
          "Nada mais para hoje"
        )}
      </p>
      <div className="mt-auto flex gap-1.5 pt-3">
        <RegisterMeal slot={next?.slot ?? fallback} today={today} label="Registrar" variant="ghost" className={`${panelMain} bg-ok-soft text-ok hover:bg-leaf/25 hover:text-ok`} />
        <LinkButton href="/nutricao/receitas" variant="ghost" size="icon-sm" className={`${panelMore} text-ok`} aria-label="Receitas">
          <ChefHat className="size-[18px]" aria-hidden />
        </LinkButton>
      </div>
    </section>
  );
}

/** Ação rápida da refeição na rotina: marca a planejada ou abre o registro (null: já veio do diário). */
export function mealAction({ view, today, dense }: { view: MealView; today: string; dense: boolean }) {
  const label = SLOT_LABEL[view.slot];
  const planned = view.meals.find((m) => m.status === "planejada");
  const meal = planned ?? view.meals.find((m) => m.status === "feita");
  if (meal) return <RoutineCheck key={meal.id} target={{ kind: "refeicao", id: meal.id }} title={`${label}, ${meal.title}`} done={meal.status === "feita"} className={dense ? "size-9" : undefined} />;
  if (view.done) return null;
  return (
    <RegisterMeal
      slot={view.slot}
      today={today}
      ariaLabel={`Registrar ${label}`}
      icon={<Plus className="size-5" aria-hidden />}
      variant="ghost"
      size="icon"
      className="rounded-full border-2 border-dashed border-line-strong text-muted hover:border-leaf hover:text-ok"
    />
  );
}

/** Uma linha sobre a refeição: o que foi planejado ou comido, ou a sugestão do app. */
export function mealSummary(view: MealView, suggestion: MealSuggestion | undefined): string {
  const names = [...view.meals.filter((m) => m.status !== "pulada").map((m) => m.title), ...view.entries.map((e) => e.name)];
  if (names.length > 0) return names.join(", ");
  if (view.meals.length > 0) return "Pulada";
  return suggestion ? `Sugestão: ${suggestion.recipe.title}` : "Sem registro";
}

export function MealBody({ view, suggestion, today, isNext }: { view: MealView; suggestion: MealSuggestion | undefined; today: string; isNext: boolean }) {
  const empty = view.meals.length === 0 && view.entries.length === 0;
  return (
    <div className="space-y-3">
      {view.meals.length > 0 && (
        <ul className="space-y-2.5">
          {view.meals.map((meal) => (
            <li key={meal.id} className="flex flex-wrap items-center gap-2">
              <div className="min-w-[9rem] flex-1">
                <p className={meal.status === "pulada" ? "text-[15px] leading-snug text-dim line-through" : "text-[15px] leading-snug text-fg"}>{meal.title}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {meal.status === "feita" ? "Feita" : meal.status === "pulada" ? "Pulada" : "Planejada"}
                  {meal.createdBy === "assistente" ? " · pelo assistente" : ""}
                  {meal.notes ? ` · ${meal.notes}` : ""}
                </p>
              </div>
              {meal.recipeId && (
                <LinkButton href={`/nutricao/receitas/${meal.recipeId}`} prefetch={false} variant="secondary" size="sm">
                  Receita
                </LinkButton>
              )}
              {meal.status === "planejada" ? (
                <ActionButton action={setMealStatus.bind(null, meal.id, "pulada")} variant="ghost" size="sm" ariaLabel={`Pular ${meal.title}`}>
                  Pular
                </ActionButton>
              ) : (
                meal.status === "pulada" && (
                  <ActionButton action={setMealStatus.bind(null, meal.id, "planejada")} variant="ghost" size="sm" ariaLabel={`Desfazer: ${meal.title}`}>
                    Desfazer
                  </ActionButton>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {view.entries.length > 0 && (
        <ul className="space-y-1.5" aria-label="Do diário alimentar">
          {view.entries.map((entry) => (
            <li key={entry.id} className="flex items-start gap-2 text-[15px] leading-snug text-fg">
              <NotebookPen className="mt-0.5 size-4 shrink-0 text-dim" aria-hidden />
              <span className="min-w-0">
                {entry.name}
                {entry.portionLabel && <span className="text-sm text-muted"> · {entry.portionLabel}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {empty && suggestion && (
        <Link href={`/nutricao/receitas/${suggestion.recipe.id}`} prefetch={false} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 transition-colors hover:border-line-strong">
          <RecipeThumb recipe={suggestion.recipe} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-accent-bright">Sugestão{suggestion.goalHint ? ` · ${suggestion.goalHint}` : ""}</span>
            <span className="mt-0.5 block text-[15px] font-semibold leading-snug text-fg">{suggestion.recipe.title}</span>
            <span className="mt-0.5 block text-xs text-muted">
              {suggestion.recipe.prepMinutes} min ·{" "}
              {suggestion.missing.length === 0
                ? "você tem tudo em casa"
                : `falta${suggestion.missing.length > 1 ? "m" : ""}: ${suggestion.missing
                    .slice(0, 3)
                    .map((m) => m.name.toLowerCase())
                    .join(", ")}`}
            </span>
          </span>
        </Link>
      )}
      {empty && !suggestion && <p className="text-sm leading-relaxed text-muted">Nada registrado neste horário.</p>}
      <div className="flex flex-wrap gap-2">
        {empty && suggestion && (
          <ActionButton action={planRecipeQuick.bind(null, today, view.slot, suggestion.recipe.id)} variant="soft" size="sm" ariaLabel={`Planejar ${suggestion.recipe.title}`}>
            Planejar esta
          </ActionButton>
        )}
        <RegisterMeal slot={view.slot} today={today} label={empty ? "Registrar o que comi" : "Registrar mais"} variant="secondary" size="sm" />
        {empty && suggestion && (
          <LinkButton href={`/nutricao/receitas?refeicao=${view.slot}`} prefetch={false} variant="ghost" size="sm">
            Outras receitas
          </LinkButton>
        )}
        {!empty && (
          <LinkButton href="/nutricao" variant="ghost" size="sm">
            Abrir alimentação
          </LinkButton>
        )}
        {isNext && (
          <LinkButton href={`/assistente?q=${encodeURIComponent("O que posso comer agora?")}`} variant="ghost" size="sm">
            <Sparkles className="size-3.5" aria-hidden /> Perguntar ao assistente
          </LinkButton>
        )}
      </div>
    </div>
  );
}
