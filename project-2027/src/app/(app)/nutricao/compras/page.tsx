import { CalendarRange, ShoppingCart } from "lucide-react";
import type { Metadata } from "next";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getShoppingList } from "@/lib/data/nutrition";
import { boughtToPantry, clearCheckedShopping, generateShoppingFromPlan } from "../actions";
import { NutriNav } from "../_components/nutri-nav";
import { ShoppingQuickAdd } from "../_components/pantry-forms";
import { ShoppingList } from "../_components/shopping-list";

export const metadata: Metadata = { title: "Lista de compras" };

export default async function ShoppingPage() {
  const { user } = await getContext();
  const items = await getShoppingList(user.id);
  const checked = items.filter((i) => i.checked).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Nutrição" title="Compras" subtitle="Monte a lista à mão, com o que falta nas receitas ou a partir das refeições planejadas." />
      <NutriNav />

      <Card className="mb-4">
        <CardBody className="space-y-3 pt-5">
          <ShoppingQuickAdd />
          <div className="flex flex-wrap gap-2">
            <ActionButton action={generateShoppingFromPlan} variant="soft" size="sm">
              <CalendarRange className="size-3.5" /> Gerar do planejamento (7 dias)
            </ActionButton>
            {checked > 0 && (
              <>
                <ActionButton action={boughtToPantry} variant="primary" size="sm">
                  Comprei: guardar {checked} {checked === 1 ? "item" : "itens"}
                </ActionButton>
                <ConfirmButton action={clearCheckedShopping} confirmLabel="Limpar marcados?">
                  Limpar marcados
                </ConfirmButton>
              </>
            )}
          </div>
        </CardBody>
      </Card>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ShoppingCart />}
            title="Lista vazia"
            description="Adicione itens acima, use “Faltantes na lista” em uma receita ou gere a lista a partir das refeições planejadas."
          />
        </Card>
      ) : (
        <ShoppingList items={items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, category: i.category, checked: i.checked, sourceLabel: i.sourceLabel }))} />
      )}
      <p className="mt-4 text-xs text-dim">“Comprei” move os itens marcados para a geladeira ou o armário, e as sugestões de refeição já passam a considerá-los.</p>
    </div>
  );
}
