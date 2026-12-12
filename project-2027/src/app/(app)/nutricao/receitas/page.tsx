import { Plus, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { assistantMode } from "@/lib/ai/engine";
import { getContext } from "@/lib/context";
import { evaluateForUser, getFavoriteIds, getNutritionKit, toRecipeLike } from "@/lib/data/nutrition";
import { recipeTraits } from "@/lib/nutrition/engine";
import type { MealSlot } from "@/lib/db/schema";
import { ALLERGEN_LABEL, normalizeText, type Allergen } from "@/lib/nutrition/ingredients";
import { isMealSlot, MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { NutriNav } from "../_components/nutri-nav";
import { RecipeCard } from "../_components/recipe-card";
import { AiRecipeForm } from "../_components/ai-recipe-form";
import { RecipeForm } from "../_components/recipe-form";

export const metadata: Metadata = { title: "Receitas" };
// A geração de receitas com IA (Server Action desta página) pode levar até ~1 min.
export const maxDuration = 60;

type Filters = { refeicao?: MealSlot; q?: string; tenho?: boolean; rapidas?: boolean; favoritas?: boolean; minhas?: boolean; vegetariano?: boolean; vegano?: boolean; acessivel?: boolean };

const FLAG_KEYS = ["tenho", "rapidas", "favoritas", "minhas", "vegetariano", "vegano", "acessivel"] as const;

function hrefWith(filters: Filters, patch: Partial<Filters>): string {
  const next = { ...filters, ...patch };
  const params = new URLSearchParams();
  if (next.refeicao) params.set("refeicao", next.refeicao);
  if (next.q) params.set("q", next.q);
  for (const key of FLAG_KEYS) if (next[key]) params.set(key, "1");
  const qs = params.toString();
  return `/nutricao/receitas${qs ? `?${qs}` : ""}`;
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      // Link de filtro: "aria-current" marca o filtro ativo (aria-pressed só vale para botões).
      aria-current={active ? "true" : undefined}
      className={cn("inline-flex h-9 shrink-0 items-center rounded-full px-4 text-[13px] font-semibold transition-colors", active ? "bg-fg text-bg" : "bg-surface-3 text-muted hover:text-fg")}
    >
      {children}
    </Link>
  );
}

export default async function RecipesPage({ searchParams }: PageProps<"/nutricao/receitas">) {
  const sp = await searchParams;
  const filters: Filters = {
    refeicao: typeof sp.refeicao === "string" && isMealSlot(sp.refeicao) ? sp.refeicao : undefined,
    q: typeof sp.q === "string" ? sp.q.trim().slice(0, 60) || undefined : undefined,
    tenho: sp.tenho === "1",
    rapidas: sp.rapidas === "1",
    favoritas: sp.favoritas === "1",
    minhas: sp.minhas === "1",
    vegetariano: sp.vegetariano === "1",
    vegano: sp.vegano === "1",
    acessivel: sp.acessivel === "1",
  };
  const { user, profile, today, age } = await getContext();
  const aiAvailable = assistantMode(profile, age).mode === "ia";
  const allergiesLabel = profile.allergies.length ? `alergias: ${profile.allergies.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a).join(", ").toLowerCase()}` : "nenhuma alergia cadastrada";
  const [kit, favorites] = await Promise.all([getNutritionKit(user.id, profile, today), getFavoriteIds(user.id)]);

  const q = filters.q ? normalizeText(filters.q) : "";
  let blocked = 0;
  const evaluations = kit.recipes
    .map((r) => ({ row: r, evaluation: evaluateForUser(kit, r) }))
    .filter(({ row, evaluation }) => {
      if (!evaluation.allowed) {
        blocked++;
        return false;
      }
      if (filters.refeicao && !row.slots.includes(filters.refeicao)) return false;
      if (filters.rapidas && row.prepMinutes > 15) return false;
      if (filters.favoritas && !favorites.has(row.id)) return false;
      if (filters.minhas && !row.userId) return false;
      if (filters.tenho && evaluation.missing.length > 1) return false;
      if (filters.vegetariano || filters.vegano || filters.acessivel) {
        const traits = recipeTraits(toRecipeLike(row));
        if (filters.vegetariano && !traits.vegetarian) return false;
        if (filters.vegano && !traits.vegan) return false;
        if (filters.acessivel && !traits.budget) return false;
      }
      if (q && !normalizeText(`${row.title} ${row.description} ${row.ingredients.map((i) => i.name).join(" ")}`).includes(q)) return false;
      return true;
    })
    .map(({ evaluation }) => evaluation)
    .sort((a, b) => (filters.tenho ? a.missing.length - b.missing.length : 0) || b.score - a.score || a.recipe.title.localeCompare(b.recipe.title, "pt-BR"));

  const anyFilter = Boolean(filters.refeicao || filters.q || FLAG_KEYS.some((k) => filters[k]));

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
        {filters.refeicao && <input type="hidden" name="refeicao" value={filters.refeicao} />}
        {FLAG_KEYS.filter((k) => filters[k]).map((k) => (
          <input key={k} type="hidden" name={k} value="1" />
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

      <div className="no-scrollbar -mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Chip href={hrefWith(filters, { tenho: !filters.tenho })} active={Boolean(filters.tenho)}>
          Com o que tenho
        </Chip>
        <Chip href={hrefWith(filters, { rapidas: !filters.rapidas })} active={Boolean(filters.rapidas)}>
          Até 15 min
        </Chip>
        <Chip href={hrefWith(filters, { favoritas: !filters.favoritas })} active={Boolean(filters.favoritas)}>
          Favoritas
        </Chip>
        <Chip href={hrefWith(filters, { minhas: !filters.minhas })} active={Boolean(filters.minhas)}>
          Minhas
        </Chip>
        <Chip href={hrefWith(filters, { acessivel: !filters.acessivel })} active={Boolean(filters.acessivel)}>
          Acessíveis
        </Chip>
        <Chip href={hrefWith(filters, { vegetariano: !filters.vegetariano })} active={Boolean(filters.vegetariano)}>
          Vegetarianas
        </Chip>
        <Chip href={hrefWith(filters, { vegano: !filters.vegano })} active={Boolean(filters.vegano)}>
          Veganas
        </Chip>
      </div>
      <div className="no-scrollbar -mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Chip href={hrefWith(filters, { refeicao: undefined })} active={!filters.refeicao}>
          Todas as refeições
        </Chip>
        {MEAL_SLOTS.map((slot) => (
          <Chip key={slot} href={hrefWith(filters, { refeicao: filters.refeicao === slot ? undefined : slot })} active={filters.refeicao === slot}>
            {SLOT_LABEL[slot]}
          </Chip>
        ))}
      </div>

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
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {evaluations.map((e) => (
            <li key={e.recipe.id}>
              <RecipeCard evaluation={e} favorite={favorites.has(e.recipe.id)} />
            </li>
          ))}
        </ul>
      )}

      {blocked > 0 && (
        <p className="mt-6 flex items-start gap-2 text-xs leading-relaxed text-dim">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-ok" />
          {blocked} {blocked === 1 ? "receita escondida" : "receitas escondidas"} por conter alérgenos que você cadastrou ou não combinar com o seu padrão alimentar.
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
