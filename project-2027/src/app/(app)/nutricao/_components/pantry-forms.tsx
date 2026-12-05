"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Segmented } from "@/components/ui/field";
import { addPantryItems, addShoppingItems, updatePantryItem } from "../actions";

const LOCATIONS = [
  { value: "geladeira", label: "Geladeira" },
  { value: "despensa", label: "Armário" },
  { value: "freezer", label: "Freezer" },
];

export function PantryQuickAdd() {
  return (
    <ActionForm action={addPantryItems} resetOnSuccess keepOpen className="space-y-3">
      <div className="flex gap-2">
        <label htmlFor="pantry-items" className="sr-only">
          Alimentos
        </label>
        <Input id="pantry-items" name="items" placeholder="Ex.: ovos, banana, arroz, frango" autoComplete="off" maxLength={600} required className="flex-1" />
        <SubmitButton>Adicionar</SubmitButton>
      </div>
      <Segmented name="location" defaultValue="geladeira" options={LOCATIONS} />
      <p className="text-xs text-dim">Separe vários itens por vírgula. Itens básicos (sal, óleo, água) já contam como disponíveis.</p>
    </ActionForm>
  );
}

export function ShoppingQuickAdd() {
  return (
    <ActionForm action={addShoppingItems} resetOnSuccess keepOpen>
      <div className="flex gap-2">
        <label htmlFor="shop-items" className="sr-only">
          Itens
        </label>
        <Input id="shop-items" name="items" placeholder="Ex.: leite, aveia, tomate" autoComplete="off" maxLength={600} required className="flex-1" />
        <SubmitButton>Adicionar</SubmitButton>
      </div>
    </ActionForm>
  );
}

export type PantryItemDefaults = { id: string; name: string; quantity: string | null; location: string; expiresOn: string | null };

export function PantryItemForm({ item }: { item: PantryItemDefaults }) {
  return (
    <ActionForm action={updatePantryItem} className="space-y-4">
      <input type="hidden" name="id" value={item.id} />
      <Field label="Nome" htmlFor={`pi-name-${item.id}`}>
        <Input id={`pi-name-${item.id}`} name="name" defaultValue={item.name} required maxLength={60} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantidade (opcional)" htmlFor={`pi-qty-${item.id}`}>
          <Input id={`pi-qty-${item.id}`} name="quantity" defaultValue={item.quantity ?? ""} maxLength={40} placeholder="Ex.: 1 dúzia" />
        </Field>
        <Field label="Validade (opcional)" htmlFor={`pi-exp-${item.id}`}>
          <Input id={`pi-exp-${item.id}`} name="expiresOn" type="date" defaultValue={item.expiresOn ?? ""} />
        </Field>
      </div>
      <Segmented name="location" defaultValue={item.location} options={LOCATIONS} />
      <SubmitButton size="lg" className="w-full">
        Salvar
      </SubmitButton>
    </ActionForm>
  );
}
