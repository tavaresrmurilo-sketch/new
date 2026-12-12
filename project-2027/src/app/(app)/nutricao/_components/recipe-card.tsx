import { Clock } from "lucide-react";
import Link from "next/link";
import { TAG_LABEL, type RecipeEvaluation } from "@/lib/nutrition/engine";
import { cn } from "@/lib/cn";
import { FavoriteButton } from "./favorite-button";

/** Cartão de receita com cobertura pela geladeira ("tem 4 de 5"). */
export function RecipeCard({ evaluation, favorite, compact = false }: { evaluation: RecipeEvaluation; favorite: boolean; compact?: boolean }) {
  const { recipe, haveCount, requiredCount, missing } = evaluation;
  const complete = missing.length === 0;
  const tags = recipe.tags.filter((t) => TAG_LABEL[t] && t !== "sem_lactose" && t !== "sem_gluten").slice(0, 2);
  return (
    <div className="group relative flex h-full flex-col rounded-card border border-line bg-surface p-4 transition-colors hover:border-line-strong">
      <div className="flex items-start gap-2">
        <Link
          href={`/nutricao/receitas/${recipe.id}`}
          className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-fg after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:outline-none group-hover:text-white"
        >
          {recipe.title}
        </Link>
        <span className="relative z-10 -mr-1 -mt-1">
          <FavoriteButton recipeId={recipe.id} favorite={favorite} />
        </span>
      </div>
      {!compact && recipe.description && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">{recipe.description}</p>}
      <div className="mt-auto pt-3">
        <div role="img" className="flex items-center gap-2" aria-label={`Você tem ${haveCount} de ${requiredCount} ingredientes`}>
          <div className="flex flex-1 gap-0.5" aria-hidden>
            {Array.from({ length: requiredCount }, (_, i) => (
              <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < haveCount ? (complete ? "bg-ok" : "bg-accent") : "bg-surface-4")} />
            ))}
          </div>
          <span className={cn("shrink-0 text-[11px] font-semibold tabular-nums", complete ? "text-ok" : "text-muted")}>
            {complete ? "Tem tudo" : `${haveCount}/${requiredCount}`}
          </span>
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-dim">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" /> {recipe.prepMinutes} min
          </span>
          {tags.map((t) => (
            <span key={t}>· {TAG_LABEL[t]}</span>
          ))}
          {!complete && <span className="truncate">· falta {missing.slice(0, 2).map((m) => m.name.toLowerCase()).join(", ")}{missing.length > 2 ? "…" : ""}</span>}
        </p>
        {evaluation.goalHint && !compact && <p className="mt-1.5 text-[11px] font-medium text-accent-bright">Combina com seu objetivo · {evaluation.goalHint}</p>}
      </div>
    </div>
  );
}
