import { Clock, Shuffle } from "lucide-react";
import { ActionButton } from "@/components/ui/confirm-button";
import Link from "@/components/ui/link";
import { SheetButton } from "@/components/ui/sheet";
import { COST_LABEL, recipeCostTier } from "@/lib/nutrition/cost";
import type { RecipeEvaluation } from "@/lib/nutrition/engine";
import { swapMeal } from "../actions";
import { RecipeThumb } from "./recipe-art";

/**
 * Botão "Trocar" de uma refeição planejada: abre alternativas da mesma refeição (sem repetir o que já
 * está na semana) e "Outra opção", que avança na lista sem voltar a uma receita já trocada. Tudo respeita alergias, padrão alimentar e o que a
 * pessoa não gosta, porque as alternativas vêm do mesmo motor de sugestões.
 */
export function MealSwap({ mealId, title, slot, options }: { mealId: string; title: string; slot: string; options: RecipeEvaluation[] }) {
  return (
    <SheetButton
      title="Trocar refeição"
      description={`No lugar de “${title}”. As opções não repetem o que já está na sua semana.`}
      ariaLabel={`Trocar ${title}`}
      icon={<Shuffle className="size-4" />}
      variant="ghost"
      size="icon-sm"
    >
      {options.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface-2/50 p-4 text-sm text-muted">
          Não há outra receita compatível com as suas preferências para essa refeição. Veja a lista completa ou cadastre uma receita sua.
        </p>
      ) : (
        <ul className="space-y-2" aria-label="Alternativas">
          {options.map((option) => {
            const cost = recipeCostTier(option.recipe);
            return (
              <li key={option.recipe.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2/50 p-3">
                <RecipeThumb recipe={option.recipe} className="size-10" />
                <div className="min-w-0 flex-1">
                  <Link href={`/nutricao/receitas/${option.recipe.id}`} className="text-[15px] font-semibold leading-snug text-fg hover:underline">
                    {option.recipe.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted">
                    <Clock className="mr-0.5 inline size-3" aria-hidden /> {option.recipe.prepMinutes} min
                    {cost ? ` · ${COST_LABEL[cost].toLowerCase()}` : ""}
                    {" · "}
                    {option.missing.length === 0 ? "tem tudo em casa" : `falta ${option.missing.length} ${option.missing.length === 1 ? "item" : "itens"}`}
                  </p>
                </div>
                <ActionButton action={swapMeal.bind(null, mealId, option.recipe.id)} variant="secondary" size="sm" closeSheet ariaLabel={`Trocar por ${option.recipe.title}`}>
                  Escolher
                </ActionButton>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {options.length > 0 && (
          <ActionButton action={swapMeal.bind(null, mealId)} variant="soft" size="sm" closeSheet>
            <Shuffle className="size-3.5" /> Outra opção
          </ActionButton>
        )}
        <Link href={`/nutricao/receitas?refeicao=${slot}`} className="text-sm font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
          Ver todas as receitas
        </Link>
      </div>
    </SheetButton>
  );
}
