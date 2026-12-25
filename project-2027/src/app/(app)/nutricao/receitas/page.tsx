import { Plus, Search, ShieldCheck, SlidersHorizontal, Sparkles, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { assistantMode } from "@/lib/ai/engine";
import { getContext } from "@/lib/context";
import { evaluateForUser, getFavoriteIds, getNutritionKit } from "@/lib/data/nutrition";
import { ALLERGEN_LABEL, type Allergen } from "@/lib/nutrition/ingredients";
import {
  activeFilterPills,
  matchesRecipeFilters,
  PAGE_SIZE,
  parseRecipeFilters,
  recipeFiltersEntries,
  recipeFiltersHref,
  sheetFilterCount,
  type RecipeFilters,
} from "@/lib/nutrition/recipe-filters";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { NutriNav } from "../_components/nutri-nav";
import { RecipeCard } from "../_components/recipe-card";
import { AiRecipeForm } from "../_components/ai-recipe-form";
import { RecipeFiltersForm } from "../_components/recipe-filters-form";
import { RecipeForm } from "../_components/recipe-form";

export const metadata: Metadata = { title: "Receitas" };
// A geração de receitas com IA (Server Action desta página) pode levar até ~1 min.
export const maxDuration = 60;

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      scroll={false}
      // Link de filtro: "aria-current" marca o filtro ativo (aria-pressed só vale para botões).
      aria-current={active ? "true" : undefined}
      className={cn("inline-flex h-9 shrink-0 items-center rounded-full px-4 text-[13px] font-semibold transition-colors", active ? "bg-accent text-white" : "bg-surface-3 text-muted hover:text-fg")}
    >
      {children}
    </Link>
  );
}

export default async function RecipesPage({ searchParams }: PageProps<"/nutricao/receitas">) {
  const sp = await searchParams;
  const filters = parseRecipeFilters(sp);
  const { user, profile, today, age } = await getContext();
  const aiAvailable = (await assistantMode(profile, age)).mode === "ia";
  const allergiesLabel = profile.allergies.length ? `alergias: ${profile.allergies.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a).join(", ").toLowerCase()}` : "nenhuma alergia cadastrada";
  const [kit, favorites] = await Promise.all([getNutritionKit(user.id, profile, today), getFavoriteIds(user.id)]);

  let blocked = 0;
  let disliked = 0;
  const evaluations = kit.recipes
    .map((r) => ({ row: r, evaluation: evaluateForUser(kit, r) }))
    .filter(({ row, evaluation }) => {
      if (!evaluation.allowed) {
        blocked++;
        return false;
      }
      if (filters.favoritas && !favorites.has(row.id)) return false;
      if (filters.minhas && !row.userId) return false;
      if (filters.tenho && evaluation.missing.length > 1) return false;
      if (!matchesRecipeFilters(row, filters)) return false;
      if (!filters.naogosto && evaluation.disliked.length > 0) {
        disliked++;
        return false;
      }
      return true;
    })
    .map(({ evaluation }) => evaluation)
    .sort((a, b) => (filters.tenho ? a.missing.length - b.missing.length : 0) || b.score - a.score || a.recipe.title.localeCompare(b.recipe.title, "pt-BR"));

  const shown = evaluations.slice(0, filters.n);
  const pills = activeFilterPills(filters);
  const sheetCount = sheetFilterCount(filters);
  const anyFilter = Boolean(filters.refeicao || filters.q || filters.tenho || filters.favoritas || filters.minhas || pills.length > 0);
  const base: RecipeFilters = { ...filters, n: PAGE_SIZE };

  return (
    <div>
      <PageHeader
        eyebrow="Nutrição"
        title="Receitas"
        subtitle="Práticas, variadas e pensadas para quem treina. A barra mostra quantos ingredientes você já tem."
        actions={
          <>
            {aiAvailable && (
              <SheetButton title="Receitas com IA" description="Sugestões novas, feitas para o seu perfil." label="Criar com IA" icon={<Sparkles className="size-4" />} variant="soft">
                <AiRecipeForm allergiesLabel={allergiesLabel} />
              </SheetButton>
            )}
            <SheetButton title="Nova receita" label="Nova" icon={<Plus className="size-4" />} wide>
              <RecipeForm />
            </SheetButton>
          </>
        }
      />
      <NutriNav />

      <form action="/nutricao/receitas" method="get" className="relative mb-3" role="search">
        {recipeFiltersEntries(base, { q: undefined }).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-dim" />
        <input
          type="search"
          name="q"
          defaultValue={filters.q}
          placeholder="Buscar por nome ou ingrediente"
          aria-label="Buscar receitas"
          className="h-12 w-full rounded-2xl border border-line bg-surface pl-11 pr-4 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-none"
        />
      </form>

      <div className="scroll-fade-x no-scrollbar -mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <SheetButton
          title="Filtros"
          description="Combine tempo, custo, ingredientes e preferências. Alergias e restrições continuam sempre aplicadas."
          label={sheetCount > 0 ? `Filtros · ${sheetCount}` : "Filtros"}
          icon={<SlidersHorizontal className="size-4" />}
          variant={sheetCount > 0 ? "primary" : "secondary"}
          size="sm"
          className="h-9 shrink-0 rounded-full px-4"
        >
          <RecipeFiltersForm filters={filters} dislikes={profile.dislikes} />
        </SheetButton>
        <Chip href={recipeFiltersHref(base, { tenho: !filters.tenho })} active={Boolean(filters.tenho)}>
          Com o que tenho
        </Chip>
        <Chip href={recipeFiltersHref(base, { tempo: filters.tempo === 20 ? undefined : 20 })} active={filters.tempo === 20}>
          Até 20 min
        </Chip>
        <Chip href={recipeFiltersHref(base, { custo: filters.custo === 1 ? undefined : 1 })} active={filters.custo === 1}>
          Custo baixo
        </Chip>
        <Chip href={recipeFiltersHref(base, { favoritas: !filters.favoritas })} active={Boolean(filters.favoritas)}>
          Favoritas
        </Chip>
        <Chip href={recipeFiltersHref(base, { minhas: !filters.minhas })} active={Boolean(filters.minhas)}>
          Minhas
        </Chip>
      </div>
      <div className="scroll-fade-x no-scrollbar -mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Chip href={recipeFiltersHref(base, { refeicao: undefined })} active={!filters.refeicao}>
          Todas as refeições
        </Chip>
        {MEAL_SLOTS.map((slot) => (
          <Chip key={slot} href={recipeFiltersHref(base, { refeicao: filters.refeicao === slot ? undefined : slot })} active={filters.refeicao === slot}>
            {SLOT_LABEL[slot]}
          </Chip>
        ))}
      </div>

      {pills.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Filtros ativos">
          {pills.map((pill) => (
            <li key={pill.label}>
              <Link
                href={pill.href}
                prefetch={false}
                scroll={false}
                aria-label={`Remover filtro ${pill.label}`}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-accent-line bg-accent-soft pl-3 pr-2 text-xs font-semibold text-fg transition-colors hover:bg-accent/16/70"
              >
                {pill.label} <X className="size-3.5 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <p className="mb-3 text-xs text-muted">
        {evaluations.length} {evaluations.length === 1 ? "receita" : "receitas"}
        {anyFilter && (
          <>
            {" · "}
            <Link href="/nutricao/receitas" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
              limpar filtros
            </Link>
          </>
        )}
      </p>

      {evaluations.length === 0 ? (
        <Card>
          <EmptyState
            title="Nenhuma receita com esses filtros"
            description={filters.tenho ? "Cadastre mais itens na geladeira ou tire o filtro “Com o que tenho”." : "Tente outra busca ou limpe os filtros."}
          />
        </Card>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((e) => (
              <li key={e.recipe.id}>
                <RecipeCard evaluation={e} favorite={favorites.has(e.recipe.id)} />
              </li>
            ))}
          </ul>
          {evaluations.length > shown.length && (
            <div className="mt-5 flex flex-col items-center gap-1.5">
              <Link href={recipeFiltersHref(filters, { n: filters.n + PAGE_SIZE })} prefetch={false} scroll={false} className={buttonClasses("secondary", "md")}>
                Mostrar mais receitas
              </Link>
              <p className="text-xs text-dim">
                {shown.length} de {evaluations.length}
              </p>
            </div>
          )}
        </>
      )}

      {blocked > 0 && (
        <p className="mt-6 flex items-start gap-2 text-xs leading-relaxed text-dim">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-ok" />
          {blocked} {blocked === 1 ? "receita escondida" : "receitas escondidas"} por conter alérgenos que você cadastrou ou não combinar com o seu padrão alimentar.
        </p>
      )}
      {disliked > 0 && (
        <p className="mt-2 text-xs leading-relaxed text-dim">
          {disliked} {disliked === 1 ? "receita leva" : "receitas levam"} algo que você marcou como “não gosto”.{" "}
          <Link href={recipeFiltersHref(base, { naogosto: true })} scroll={false} className="text-muted underline underline-offset-2 hover:text-fg">
            Mostrar mesmo assim
          </Link>
        </p>
      )}
      {!aiAvailable && (
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-dim">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-accent" />
          <span>
            Receitas novas criadas por IA ficam disponíveis quando a IA estiver ativa.{" "}
            <Link href="/ajustes#assistente" className="text-muted underline underline-offset-2 hover:text-fg">
              Ver em Ajustes
            </Link>
          </span>
        </p>
      )}
    </div>
  );
}
