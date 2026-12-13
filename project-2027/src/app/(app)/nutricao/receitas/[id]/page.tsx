import { AlertTriangle, ArrowLeft, Check, Clock, Lightbulb, ShieldAlert, ShoppingBasket, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getRestDaysBetween, isGymDay } from "@/lib/data/agenda";
import { evaluateForUser, getFavoriteIds, getNutritionKit, getRecipe } from "@/lib/data/nutrition";
import { addDays } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { COST_LABEL, recipeCostTier } from "@/lib/nutrition/cost";
import { allRecipeAllergens, safeSubstitutions, TAG_LABEL } from "@/lib/nutrition/engine";
import { ALLERGEN_LABEL, ingredientInfo } from "@/lib/nutrition/ingredients";
import { daySchedule, isMealSlot, MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { isUuid } from "@/lib/validation";
import { addMissingToShopping, deleteRecipe } from "../../actions";
import { FavoriteButton } from "../../_components/favorite-button";
import { PlanMealForm } from "../../_components/plan-meal-form";
import { RecipeHero } from "../../_components/recipe-art";

export async function generateMetadata({ params }: PageProps<"/nutricao/receitas/[id]">): Promise<Metadata> {
  const { id } = await params;
  if (!isUuid(id)) return { title: "Receita" };
  const { user } = await getContext();
  const recipe = await getRecipe(user.id, id);
  return { title: recipe?.title ?? "Receita" };
}

const DIFFICULTY: Record<string, string> = { facil: "Fácil", media: "Média", dificil: "Difícil" };

export default async function RecipePage({ params }: PageProps<"/nutricao/receitas/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { user, profile, today, now } = await getContext();
  const [recipe, kit, favorites, rest] = await Promise.all([
    getRecipe(user.id, id),
    getNutritionKit(user.id, profile, today),
    getFavoriteIds(user.id),
    getRestDaysBetween(user.id, today, today),
  ]);
  if (!recipe) notFound();
  const evaluation = evaluateForUser(kit, recipe);
  const missingKeys = new Set(evaluation.missing.map((m) => m.key));
  const own = recipe.userId === user.id;
  const allergens = allRecipeAllergens(recipe.ingredients);
  const substitutions = safeSubstitutions(recipe.substitutions, profile);
  const cost = recipeCostTier(recipe);

  // Refeição sugerida para planejar: a próxima de hoje que combine com a receita.
  const schedule = daySchedule(profile.mealTimes, isGymDay(profile, today, new Set(rest.map((r) => r.date))));
  const recipeSlots = recipe.slots.filter(isMealSlot) as MealSlot[];
  const nextSlot = schedule.find((s) => recipeSlots.includes(s.slot) && s.minutes + 45 >= now.minutes);
  const planDate = nextSlot ? today : addDays(today, 1);
  const planSlot = nextSlot?.slot ?? recipeSlots[0] ?? "almoco";

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/nutricao/receitas" className="-ml-2 mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Receitas
      </Link>

      <header className="mb-5">
        <RecipeHero recipe={{ title: recipe.title, slots: recipe.slots, ingredients: recipe.ingredients }}>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {recipeSlots.map((s) => (
              <Badge key={s}>{SLOT_LABEL[s]}</Badge>
            ))}
            {recipe.source === "usuario" && <Badge tone="accent">Minha receita</Badge>}
            {recipe.source === "ia" && <Badge tone="accent">Criada pela IA</Badge>}
          </div>
          <h1 className="num text-[30px] font-bold uppercase leading-[0.95] text-fg sm:text-[40px]">{recipe.title}</h1>
        </RecipeHero>
        {recipe.description && <p className="mt-3 text-[15px] leading-relaxed text-muted">{recipe.description}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4 text-dim" aria-hidden /> {recipe.prepMinutes} min
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-4 text-dim" aria-hidden /> {recipe.servings} {recipe.servings === 1 ? "porção" : "porções"}
          </span>
          {cost && (
            <span className="inline-flex items-center gap-1.5" title="Estimativa pelo ingrediente principal mais caro; varia por região e época.">
              <Wallet className="size-4 text-dim" aria-hidden /> {COST_LABEL[cost]}
            </span>
          )}
          <span>{DIFFICULTY[recipe.difficulty] ?? recipe.difficulty}</span>
          {recipe.tags
            .filter((t) => TAG_LABEL[t] && t !== "acessivel")
            .map((t) => (
              <span key={t} className="text-dim">
                {TAG_LABEL[t]}
              </span>
            ))}
        </div>
      </header>

      {recipe.source === "ia" && (
        <p className="mb-4 rounded-2xl border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
          Receita criada por IA e verificada pelo app quanto às suas alergias e ao seu padrão alimentar. Confira os rótulos dos produtos antes de preparar e, em caso de dúvida, fale com seu nutricionista.
        </p>
      )}
      {!evaluation.allowed && (
        <div className="mb-4 flex gap-3 rounded-card border border-danger/40 bg-danger/10 p-4">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" />
          <div>
            <p className="text-sm font-semibold text-fg">Não recomendada para você</p>
            <ul className="mt-1 text-sm text-muted">
              {evaluation.blockedReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {evaluation.warnings.length > 0 && (
        <div className="mb-4 flex gap-3 rounded-card border border-warn/30 bg-warn/10 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" />
          <ul className="space-y-1 text-sm text-fg">
            {evaluation.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-2">
        {evaluation.allowed && (
          <SheetButton title="Planejar refeição" label="Planejar" size="lg">
            <PlanMealForm date={planDate} slot={planSlot} slots={MEAL_SLOTS} recipeId={recipe.id} recipeTitle={recipe.title} minDate={addDays(today, -30)} maxDate={addDays(today, 60)} />
          </SheetButton>
        )}
        {evaluation.allowed && (
          <SheetButton title="Registrar que comi" label="Comi agora" variant="secondary" size="lg">
            <PlanMealForm date={today} slot={planSlot} slots={MEAL_SLOTS} recipeId={recipe.id} recipeTitle={recipe.title} minDate={addDays(today, -30)} maxDate={today} mode="feita" />
          </SheetButton>
        )}
        <FavoriteButton recipeId={recipe.id} favorite={favorites.has(recipe.id)} withLabel />
      </div>

      <div className="grid gap-4">
        <Card>
          <CardHeader
            label="Ingredientes"
            title={evaluation.missing.length === 0 ? "Você tem tudo" : `Você tem ${evaluation.haveCount} de ${evaluation.requiredCount}`}
            action={
              evaluation.missing.length > 0 ? (
                <ActionButton action={addMissingToShopping.bind(null, recipe.id)} variant="soft" size="sm">
                  <ShoppingBasket className="size-3.5" /> Faltantes na lista
                </ActionButton>
              ) : undefined
            }
          />
          <CardBody className="pt-2">
            <ul className="divide-y divide-line">
              {recipe.ingredients.map((ing, i) => {
                const missing = missingKeys.has(ing.key) && !ing.optional;
                const staple = ingredientInfo(ing.key)?.staple;
                return (
                  <li key={`${ing.key}-${i}`} className="flex items-center gap-3 py-2.5">
                    <span
                      role="img"
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full border",
                        ing.optional ? "border-line text-dim" : missing ? "border-warn/50 text-warn" : "border-ok/40 bg-ok/15 text-ok",
                      )}
                      aria-label={ing.optional ? "opcional" : missing ? "falta" : "você tem"}
                    >
                      {!ing.optional && !missing ? <Check className="size-3.5" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-current" />}
                    </span>
                    <span className={cn("flex-1 text-[15px]", missing ? "text-fg" : "text-fg/90")}>
                      {ing.name}
                      {ing.optional && <span className="ml-1.5 text-xs text-dim">opcional</span>}
                      {staple && !ing.optional && <span className="ml-1.5 text-xs text-dim">básico</span>}
                    </span>
                    {ing.quantity && <span className="shrink-0 text-right text-[13px] text-muted">{ing.quantity}</span>}
                  </li>
                );
              })}
            </ul>
            {allergens.length > 0 && (
              <p className="mt-3 text-xs text-dim">Alérgenos (inclusive opcionais): {allergens.map((a) => ALLERGEN_LABEL[a].toLowerCase()).join(", ")}.</p>
            )}
          </CardBody>
        </Card>

        {substitutions.length > 0 && (
          <Card>
            <CardHeader label="Substituições" title="Não tem algum item?" />
            <CardBody className="pt-2">
              <ul className="space-y-2.5">
                {substitutions.map((s) => (
                  <li key={s.ingredient} className="text-sm">
                    <span className="font-semibold text-fg">{s.ingredient}:</span> <span className="text-muted">{s.options.join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader label="Modo de preparo" title={`${recipe.steps.length} ${recipe.steps.length === 1 ? "passo" : "passos"}`} />
          <CardBody className="pt-2">
            <ol className="space-y-4">
              {recipe.steps.map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent-bright">{i + 1}</span>
                  <p className="pt-0.5 text-[15px] leading-relaxed text-fg/90">{step}</p>
                </li>
              ))}
            </ol>
            {recipe.tips && (
              <p className="mt-5 flex gap-2.5 rounded-2xl bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" /> {recipe.tips}
              </p>
            )}
          </CardBody>
        </Card>
      </div>

      {own && (
        <div className="mt-6 border-t border-line pt-5">
          <ConfirmButton action={deleteRecipe.bind(null, recipe.id)} confirmLabel="Excluir a receita?">
            Excluir receita
          </ConfirmButton>
        </div>
      )}
      <p className="mt-6 text-xs leading-relaxed text-dim">
        Sugestão de preparo caseiro. Para quantidades ajustadas às suas necessidades, procure um nutricionista.
      </p>
    </div>
  );
}
