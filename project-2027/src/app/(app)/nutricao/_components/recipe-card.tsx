import { Clock } from "lucide-react";
import Link from "@/components/ui/link";
import { COST_LABEL, COST_SHORT, recipeCostTier } from "@/lib/nutrition/cost";
import { TAG_LABEL, type RecipeEvaluation } from "@/lib/nutrition/engine";
import { cn } from "@/lib/cn";
import { FavoriteButton } from "./favorite-button";
import { RecipeThumb } from "./recipe-art";

/** Cartão de receita: tipo de prato, tempo, custo estimado e quanto já tem em casa ("tem 4 de 5"). */
export function RecipeCard({ evaluation, favorite, compact = false }: { evaluation: RecipeEvaluation; favorite: boolean; compact?: boolean }) {
  const { recipe, haveCount, requiredCount, missing } = evaluation;
  const complete = missing.length === 0;
  const cost = recipeCostTier(recipe);
  const tags = recipe.tags.filter((t) => TAG_LABEL[t] && !["sem_lactose", "sem_gluten", "acessivel", "rapido"].includes(t)).slice(0, 2);
  return (
    <div className="group relative flex h-full flex-col rounded-card border border-card-line bg-surface p-4 transition-[border-color,transform] duration-200 hover:border-line-strong active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100">
      <div className="flex items-start gap-3">
        <RecipeThumb recipe={recipe} />
        <div className="min-w-0 flex-1">
          <Link
            href={`/nutricao/receitas/${recipe.id}`}
            prefetch={false}
            className="line-clamp-2 text-[15px] font-semibold leading-snug text-fg after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:outline-none"
          >
            {recipe.title}
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3" aria-hidden /> {recipe.prepMinutes} min
            </span>
            {cost && (
              <span title={COST_LABEL[cost]}>
                · <span aria-hidden>{COST_SHORT[cost]}</span>
                <span className="sr-only">{COST_LABEL[cost]}</span>
              </span>
            )}
            {tags.map((t) => (
              <span key={t}>· {TAG_LABEL[t]}</span>
            ))}
          </p>
        </div>
        <span className="relative z-10 -mr-1 -mt-1">
          <FavoriteButton recipeId={recipe.id} favorite={favorite} />
        </span>
      </div>
      {!compact && recipe.description && <p className="mt-2.5 line-clamp-2 text-[13px] leading-relaxed text-muted">{recipe.description}</p>}
      <div className="mt-auto pt-3">
        <div role="img" className="flex items-center gap-2" aria-label={`Você tem ${haveCount} de ${requiredCount} ingredientes`}>
          <div className="flex flex-1 gap-0.5" aria-hidden>
            {Array.from({ length: requiredCount }, (_, i) => (
              <span key={i} className={cn("h-2 flex-1 rounded-full", i < haveCount ? (complete ? "bg-go-fill" : "bg-accent") : "bg-surface-4")} />
            ))}
          </div>
          <span className={cn("shrink-0 text-xs font-semibold tabular-nums", complete ? "text-ok" : "text-muted")}>{complete ? "Tem tudo" : `${haveCount}/${requiredCount}`}</span>
        </div>
        {!complete && (
          <p className="mt-1.5 truncate text-xs text-dim">
            Falta {missing.slice(0, 2).map((m) => m.name.toLowerCase()).join(", ")}
            {missing.length > 2 ? "…" : ""}
          </p>
        )}
        {evaluation.goalHint && !compact && <p className="mt-1.5 text-xs font-medium text-accent-bright">Combina com seu objetivo · {evaluation.goalHint}</p>}
      </div>
    </div>
  );
}
