"use client";

import { Check, MessageCircle, Share2, X } from "lucide-react";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { buttonClasses } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import { showFailure } from "@/lib/client/notices";
import { cn } from "@/lib/cn";
import { PANTRY_CATEGORY_LABEL, type PantryCategory } from "@/lib/nutrition/ingredients";
import { deleteShoppingItem, toggleShoppingItem, trackShoppingShare } from "../actions";

export type ShoppingItemView = { id: string; name: string; quantity: string | null; category: string; checked: boolean; sourceLabel: string | null };

const CATEGORY_ORDER: PantryCategory[] = ["hortifruti", "proteinas", "laticinios", "padaria", "graos", "oleaginosas", "temperos", "bebidas", "congelados", "outros"];

export function ShoppingList({ items }: { items: ShoppingItemView[] }) {
  const [view, apply] = useOptimistic(items, (state, change: { id: string; checked?: boolean; removed?: boolean }) =>
    change.removed ? state.filter((i) => i.id !== change.id) : state.map((i) => (i.id === change.id ? { ...i, checked: change.checked ?? i.checked } : i)),
  );

  const pending = view.filter((i) => !i.checked);
  const done = view.filter((i) => i.checked);
  const groups = CATEGORY_ORDER.map((cat) => ({ cat, list: pending.filter((i) => (CATEGORY_ORDER.includes(i.category as PantryCategory) ? i.category : "outros") === cat) })).filter((g) => g.list.length > 0);

  function toggle(item: ShoppingItemView) {
    startTransition(async () => {
      apply({ id: item.id, checked: !item.checked });
      try {
        const result = await toggleShoppingItem(item.id, !item.checked);
        if (!result.ok) toast.error(result.error);
      } catch (error) {
        showFailure(error, "Sem conexão. Tente novamente.");
      }
    });
  }

  function remove(item: ShoppingItemView) {
    startTransition(async () => {
      apply({ id: item.id, removed: true });
      try {
        const result = await deleteShoppingItem(item.id);
        if (!result.ok) toast.error(result.error);
      } catch (error) {
        showFailure(error, "Sem conexão. Tente novamente.");
      }
    });
  }

  const shareText = [
    `Lista de compras — ${APP_NAME}`,
    ...groups.flatMap((g) => [``, `${PANTRY_CATEGORY_LABEL[g.cat]}:`, ...g.list.map((i) => `• ${i.name}${i.quantity ? ` (${i.quantity})` : ""}`)]),
  ].join("\n");

  async function share() {
    const text = shareText;
    trackShoppingShare().catch(() => {});
    try {
      if (navigator.share) {
        await navigator.share({ title: "Lista de compras", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("Lista copiada. Cole no WhatsApp ou onde preferir.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("Não foi possível compartilhar neste aparelho.");
    }
  }

  const row = (item: ShoppingItemView) => (
    <li key={item.id} className="flex items-center gap-3 py-2.5">
      <button
        type="button"
        onClick={() => toggle(item)}
        aria-pressed={item.checked}
        aria-label={item.checked ? `Desmarcar ${item.name}` : `Marcar ${item.name} como comprado`}
        className={cn(
          // A área de toque vai além da caixinha (44 px), sem mudar o visual.
          "relative flex size-7 shrink-0 items-center justify-center rounded-lg border-2 transition-colors before:absolute before:-inset-2 before:content-[''] active:scale-90",
          item.checked ? "border-go-fill bg-go-fill text-white" : "border-line-strong bg-surface text-transparent hover:border-leaf hover:text-leaf",
        )}
      >
        <Check className="size-4" strokeWidth={3} />
      </button>
      <button type="button" onClick={() => toggle(item)} className="min-w-0 flex-1 text-left">
        <span className={cn("block text-[15px]", item.checked ? "text-dim line-through" : "text-fg")}>
          {item.name}
          {item.quantity && <span className="ml-1.5 text-sm text-muted">{item.quantity}</span>}
        </span>
        {item.sourceLabel && !item.checked && <span className="block truncate text-xs text-dim">para {item.sourceLabel}</span>}
      </button>
      <button type="button" onClick={() => remove(item)} className={buttonClasses("ghost", "icon-sm")} aria-label={`Remover ${item.name}`}>
        <X className="size-4" />
      </button>
    </li>
  );

  return (
    <div>
      {pending.length > 0 && (
        <div className="mb-3 flex flex-wrap justify-end gap-2">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackShoppingShare().catch(() => {})}
            className={buttonClasses("ghost", "sm")}
          >
            <MessageCircle className="size-3.5" /> Enviar no WhatsApp
          </a>
          <button type="button" onClick={share} className={buttonClasses("ghost", "sm")}>
            <Share2 className="size-3.5" /> Compartilhar
          </button>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.cat} className="mb-4 rounded-card border border-card-line bg-surface px-4 py-2">
          <h2 className="pt-2 text-xs font-semibold text-dim">{PANTRY_CATEGORY_LABEL[g.cat]}</h2>
          <ul className="divide-y divide-line">{g.list.map(row)}</ul>
        </section>
      ))}
      {done.length > 0 && (
        <section className="rounded-card border border-card-line bg-surface/50 px-4 py-2">
          <h2 className="pt-2 text-xs font-semibold text-dim">No carrinho · {done.length}</h2>
          <ul className="divide-y divide-line">{done.map(row)}</ul>
        </section>
      )}
    </div>
  );
}
