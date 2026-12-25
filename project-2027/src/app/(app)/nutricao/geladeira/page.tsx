import { Pencil, Plus, Refrigerator, ShoppingBasket, X } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getFavoriteIds, getNutritionKit, getPantry, suggestForSlot } from "@/lib/data/nutrition";
import { diffDays } from "@/lib/dates";
import { ingredientInfo, normalizeText, PANTRY_CATEGORY_LABEL, type PantryCategory } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS } from "@/lib/nutrition/slots";
import { PANTRY_LOCATION_LABEL, type PantryLocation } from "@/lib/nutrition/service";
import { addPantryItem, deletePantryItem, pantryToShopping } from "../actions";
import { NutriNav } from "../_components/nutri-nav";
import { PantryItemForm, PantryQuickAdd } from "../_components/pantry-forms";
import { RecipeCard } from "../_components/recipe-card";

export const metadata: Metadata = { title: "Geladeira" };

const COMMON_KEYS = [
  "ovo", "banana", "leite", "iogurte", "queijo", "pao", "arroz", "feijao", "frango", "carne_moida", "aveia", "tapioca",
  "batata_doce", "macarrao", "tomate", "cenoura", "folhas", "maca", "mamao", "laranja", "atum", "cuscuz", "batata", "brocolis",
];

function expiryBadge(expiresOn: string | null, today: string) {
  if (!expiresOn) return null;
  const days = diffDays(today, expiresOn);
  if (days < 0) return <Badge tone="danger">Venceu</Badge>;
  if (days === 0) return <Badge tone="warn">Vence hoje</Badge>;
  if (days <= 2) return <Badge tone="warn">Vence em {days} {days === 1 ? "dia" : "dias"}</Badge>;
  return null;
}

export default async function PantryPage() {
  const { user, profile, today } = await getContext();
  const [items, kit, favorites] = await Promise.all([getPantry(user.id), getNutritionKit(user.id, profile, today), getFavoriteIds(user.id)]);
  const names = new Set(items.map((i) => i.normalized));
  const common = COMMON_KEYS.map((k) => ingredientInfo(k))
    .filter((info): info is NonNullable<typeof info> => Boolean(info))
    .filter((info) => !kit.pantry.has(info.key) && !names.has(normalizeText(info.label)))
    .slice(0, 14);

  const seen = new Set<string>();
  const canMake = MEAL_SLOTS.flatMap((slot) => suggestForSlot(kit, slot, { limit: 6, onlyWithPantry: true }))
    .filter((e) => (seen.has(e.recipe.id) ? false : (seen.add(e.recipe.id), true)))
    .sort((a, b) => a.missing.length - b.missing.length || b.score - a.score)
    .slice(0, 6);

  const useSoon = items.filter((i) => i.expiresOn && diffDays(today, i.expiresOn) <= 2);
  const locations: PantryLocation[] = ["geladeira", "despensa", "freezer"];

  return (
    <div>
      <PageHeader eyebrow="Nutrição" title="Geladeira" subtitle="O que você tem em casa. As sugestões de refeições e a lista de compras partem daqui." />
      <NutriNav />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardHeader label="Adicionar" title="Chegou comida em casa?" />
            <CardBody>
              <PantryQuickAdd />
              {common.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 text-xs font-medium text-muted">Toque para adicionar rápido</p>
                  <div className="flex flex-wrap gap-1.5">
                    {common.map((info) => (
                      <ActionButton key={info.key} action={addPantryItem.bind(null, info.label)} variant="secondary" size="sm" ariaLabel={`Adicionar ${info.label}`}>
                        <Plus className="size-3" /> {info.label}
                      </ActionButton>
                    ))}
                  </div>
                </div>
              )}
            </CardBody>
          </Card>

          {useSoon.length > 0 && (
            <div className="rounded-card border border-warn-line bg-warn-soft p-4">
              <p className="text-sm font-semibold text-fg">Use logo</p>
              <p className="mt-1 text-sm text-muted">{useSoon.map((i) => i.name).join(", ")}</p>
            </div>
          )}

          {items.length === 0 ? (
            <Card>
              <EmptyState icon={<Refrigerator />} title="Sua geladeira está vazia aqui" description="Adicione o que tem em casa. Em segundos o app mostra o que dá para preparar." />
            </Card>
          ) : (
            locations.map((location) => {
              const list = items.filter((i) => i.location === location);
              if (list.length === 0) return null;
              const categories = [...new Set(list.map((i) => i.category))] as PantryCategory[];
              return (
                <section key={location}>
                  <SectionTitle className="mt-2">
                    {PANTRY_LOCATION_LABEL[location]} · {list.length}
                  </SectionTitle>
                  <Card>
                    <CardBody className="pt-2">
                      {categories.map((cat) => (
                        <div key={cat} className="py-2">
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.07em] text-dim">{PANTRY_CATEGORY_LABEL[cat] ?? cat}</p>
                          <ul className="divide-y divide-line">
                            {list
                              .filter((i) => i.category === cat)
                              .map((item) => (
                                <li key={item.id} className="flex items-center gap-2 py-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="flex flex-wrap items-center gap-2 text-[15px] text-fg">
                                      {item.name} {expiryBadge(item.expiresOn, today)}
                                    </p>
                                    {item.quantity && <p className="text-xs text-dim">{item.quantity}</p>}
                                  </div>
                                  <ActionButton action={pantryToShopping.bind(null, item.id)} variant="ghost" size="sm" ariaLabel={`${item.name} acabou: mover para a lista de compras`} title="Acabou: mover para a lista de compras">
                                    <ShoppingBasket className="size-3.5" /> Acabou
                                  </ActionButton>
                                  <SheetButton title={item.name} ariaLabel={`Editar ${item.name}`} icon={<Pencil className="size-3.5" />} variant="ghost" size="icon-sm">
                                    <PantryItemForm item={{ id: item.id, name: item.name, quantity: item.quantity, location: item.location, expiresOn: item.expiresOn }} />
                                  </SheetButton>
                                  <ConfirmButton action={deletePantryItem.bind(null, item.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel={`Remover ${item.name}`}>
                                    <X className="size-4" />
                                  </ConfirmButton>
                                </li>
                              ))}
                          </ul>
                        </div>
                      ))}
                    </CardBody>
                  </Card>
                </section>
              );
            })
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-6">
            <Card>
              <CardHeader label="Com o que você tem" title="O que posso preparar?" href="/nutricao/receitas?tenho=1" hrefLabel="Ver todas" />
              <CardBody>
                {items.length === 0 ? (
                  <p className="text-sm text-muted">As receitas aparecem aqui assim que você cadastrar alguns alimentos.</p>
                ) : canMake.length === 0 ? (
                  <div>
                    <p className="text-sm text-muted">Ainda falta coisa para fechar uma receita completa. Veja as que estão mais perto:</p>
                    <LinkButton href="/nutricao/receitas" variant="secondary" size="sm" className="mt-3">
                      Ver receitas
                    </LinkButton>
                  </div>
                ) : (
                  <ul className="space-y-2.5">
                    {canMake.map((e) => (
                      <li key={e.recipe.id}>
                        <RecipeCard evaluation={e} favorite={favorites.has(e.recipe.id)} compact />
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
