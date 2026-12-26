"use client";

import { Check, ChefHat, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";
import { scaleQuantity } from "@/lib/nutrition/portions";

export type ScalerIngredient = { key: string; name: string; quantity?: string; optional?: boolean; missing: boolean; staple: boolean };

/** Ingredientes com as quantidades ajustadas às porções escolhidas (1 a 12) e o atalho do modo de preparo. */
export function ServingsScaler({ recipeId, baseServings, ingredients }: { recipeId: string; baseServings: number; ingredients: ScalerIngredient[] }) {
  const base = Math.max(1, baseServings);
  const [servings, setServings] = useState(base);
  const factor = servings / base;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2">
        <div className="flex items-center gap-2" role="group" aria-label="Porções">
          <button type="button" onClick={() => setServings((s) => Math.max(1, s - 1))} disabled={servings <= 1} aria-label="Menos uma porção" className={buttonClasses("ghost", "icon-sm")}>
            <Minus className="size-4" />
          </button>
          <span className="num min-w-[6.5rem] text-center text-sm font-bold text-fg" aria-live="polite">
            {servings} {servings === 1 ? "porção" : "porções"}
          </span>
          <button type="button" onClick={() => setServings((s) => Math.min(12, s + 1))} disabled={servings >= 12} aria-label="Mais uma porção" className={buttonClasses("ghost", "icon-sm")}>
            <Plus className="size-4" />
          </button>
        </div>
        <Link href={`/nutricao/receitas/${recipeId}/cozinhar?porcoes=${servings}`} className={buttonClasses("primary", "sm")}>
          <ChefHat className="size-4" /> Modo de preparo
        </Link>
      </div>
      {servings !== base && <p className="mb-2 text-xs text-dim">Quantidades ajustadas de {base} para {servings} porções. Temperos “a gosto” ficam como estão.</p>}
      <ul className="divide-y divide-line">
        {ingredients.map((ing, i) => (
          <li key={`${ing.key}-${i}`} className="flex items-center gap-3 py-2.5">
            <span
              role="img"
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border",
                ing.optional ? "border-line text-dim" : ing.missing ? "border-warn-line text-warn" : "border-leaf-line bg-ok-soft text-ok",
              )}
              aria-label={ing.optional ? "opcional" : ing.missing ? "falta" : "você tem"}
            >
              {!ing.optional && !ing.missing ? <Check className="size-3.5" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-current" />}
            </span>
            <span className={cn("flex-1 text-[15px]", ing.missing ? "text-fg" : "text-fg/90")}>
              {ing.name}
              {ing.optional && <span className="ml-1.5 text-xs text-dim">opcional</span>}
              {ing.staple && !ing.optional && <span className="ml-1.5 text-xs text-dim">básico</span>}
            </span>
            {ing.quantity && <span className="shrink-0 text-right text-[13px] text-muted">{scaleQuantity(ing.quantity, factor)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
