import { ArrowLeft, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { trackFeature } from "@/lib/activity";
import { getContext } from "@/lib/context";
import { evaluateForUser, getNutritionKit, getRecipe } from "@/lib/data/nutrition";
import { safeSubstitutions } from "@/lib/nutrition/engine";
import { clampServings } from "@/lib/nutrition/portions";
import { isUuid } from "@/lib/validation";
import { CookingMode } from "./cooking-mode";

export const metadata: Metadata = { title: "Modo de preparo" };

export default async function CookingPage({ params, searchParams }: PageProps<"/nutricao/receitas/[id]/cozinhar">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const { user, profile, today, nowMs } = await getContext();
  const [recipe, kit] = await Promise.all([getRecipe(user.id, id), getNutritionKit(user.id, profile, today)]);
  if (!recipe) notFound();
  await trackFeature(user.id, "modo_preparo");
  const evaluation = evaluateForUser(kit, recipe);
  const servings = clampServings(Array.isArray(sp.porcoes) ? sp.porcoes[0] : sp.porcoes, recipe.servings);
  const substitutions = safeSubstitutions(recipe.substitutions, profile);

  return (
    <div>
      <Link href={`/nutricao/receitas/${recipe.id}`} className="-ml-2 mb-1 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Sair do modo de preparo
      </Link>
      <h1 className="num mb-4 text-[26px] font-bold uppercase leading-tight text-fg sm:text-3xl">{recipe.title}</h1>
      {!evaluation.allowed && (
        <div className="mb-4 flex gap-3 rounded-card border border-danger/40 bg-danger/10 p-4" role="alert">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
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
      {substitutions.length > 0 && (
        <details className="mb-4 rounded-2xl border border-line bg-surface px-4 py-2 text-sm">
          <summary className="cursor-pointer py-1 font-semibold text-fg">Substituições seguras para você</summary>
          <ul className="space-y-1 pb-2 pt-1 text-muted">
            {substitutions.map((s) => (
              <li key={s.ingredient}>
                <span className="font-semibold text-fg">{s.ingredient}:</span> {s.options.join(" · ")}
              </li>
            ))}
          </ul>
        </details>
      )}
      <CookingMode
        recipeId={recipe.id}
        title={recipe.title}
        steps={recipe.steps}
        ingredients={recipe.ingredients.map((i) => ({ name: i.name, quantity: i.quantity, optional: i.optional }))}
        servings={servings}
        baseServings={Math.max(1, recipe.servings)}
        serverNow={nowMs}
      />
    </div>
  );
}
