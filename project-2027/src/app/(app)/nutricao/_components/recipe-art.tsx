import {
  Apple,
  Banana,
  Bean,
  Beef,
  Carrot,
  Cherry,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  CupSoda,
  Drumstick,
  EggFried,
  Fish,
  Ham,
  IceCreamBowl,
  Milk,
  Nut,
  Pizza,
  Popcorn,
  Salad,
  Sandwich,
  Soup,
  Utensils,
  Wheat,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type { RecipeIngredient } from "@/lib/db/schema";
import { recipeVisual, type RecipeIcon, type RecipeTone } from "@/lib/nutrition/visual";

const ICONS: Record<RecipeIcon, LucideIcon> = {
  "ice-cream": IceCreamBowl,
  cookie: Cookie,
  popcorn: Popcorn,
  drink: CupSoda,
  coffee: Coffee,
  milk: Milk,
  soup: Soup,
  salad: Salad,
  sandwich: Sandwich,
  pizza: Pizza,
  egg: EggFried,
  fish: Fish,
  chicken: Drumstick,
  beef: Beef,
  pork: Ham,
  bean: Bean,
  grain: Wheat,
  banana: Banana,
  berry: Cherry,
  citrus: Citrus,
  apple: Apple,
  nut: Nut,
  vegetable: Carrot,
  pot: CookingPot,
  dish: Utensils,
};

const TONE: Record<RecipeTone, { tile: string; hero: string; icon: string }> = {
  warm: { tile: "bg-warn-soft", hero: "from-warn-soft via-warn-soft/40", icon: "text-warn" },
  fresh: { tile: "bg-ok-soft", hero: "from-ok-soft via-ok-soft/40", icon: "text-ok" },
  cool: { tile: "bg-accent-soft", hero: "from-accent-soft via-accent-soft/40", icon: "text-accent-bright" },
};

type RecipeShape = { title: string; slots: readonly string[]; ingredients: RecipeIngredient[] };

/** Miniatura da receita (sem foto): ícone do tipo de prato sobre um tom da refeição. Decorativa. */
export function RecipeThumb({ recipe, className }: { recipe: RecipeShape; className?: string }) {
  const { icon, tone } = recipeVisual(recipe);
  const Icon = ICONS[icon];
  return (
    <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-2xl", TONE[tone].tile, className)}>
      <Icon className={cn("size-[22px]", TONE[tone].icon)} strokeWidth={1.75} />
    </span>
  );
}

/** Faixa de abertura da página da receita, no mesmo idioma visual da miniatura. */
export function RecipeHero({ recipe, children }: { recipe: RecipeShape; children?: React.ReactNode }) {
  const { icon, tone } = recipeVisual(recipe);
  const Icon = ICONS[icon];
  return (
    <div className={cn("relative overflow-hidden rounded-card border border-line bg-gradient-to-br to-transparent", TONE[tone].hero)}>
      <Icon aria-hidden className={cn("pointer-events-none absolute -right-6 -top-6 size-40 opacity-[0.12]", TONE[tone].icon)} strokeWidth={1.25} />
      <div className="relative flex items-center gap-4 p-5 sm:p-6">
        <span aria-hidden className={cn("flex size-16 shrink-0 items-center justify-center rounded-3xl bg-surface/70 shadow-sm ring-1 ring-line", TONE[tone].icon)}>
          <Icon className="size-8" strokeWidth={1.6} />
        </span>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
