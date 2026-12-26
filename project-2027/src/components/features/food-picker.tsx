"use client";

import { Check, Plus } from "lucide-react";
import { useId, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { chipClasses } from "@/components/ui/chip";

const MAX_ITEMS = 40;
const FIRST_SHOWN = 12;

/** Comparação sem acentos e sem diferença de maiúsculas ("Abóbora" = "abobora"). */
function key(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Escolha de alimentos por etiquetas tocáveis, com campo para incluir outros. Envia a lista no
 * campo oculto `name`, separada por vírgula (o mesmo formato do antigo campo de texto). Mostra as
 * primeiras opções e as já escolhidas; as outras aparecem em "Mostrar mais".
 */
export function FoodPicker({ name, options, defaultValue, label }: { name: string; options: readonly string[]; defaultValue: string[]; label: string }) {
  const inputId = useId();
  const [selected, setSelected] = useState<string[]>(defaultValue);
  const [extra, setExtra] = useState<string[]>(() => defaultValue.filter((v) => !options.some((o) => key(o) === key(v))));
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const isOn = (item: string) => selected.some((s) => key(s) === key(item));

  const toggle = (item: string) => setSelected((prev) => (prev.some((s) => key(s) === key(item)) ? prev.filter((s) => key(s) !== key(item)) : [...prev, item].slice(0, MAX_ITEMS)));

  const add = () => {
    const value = draft.replace(/\s+/g, " ").trim().slice(0, 40);
    setDraft("");
    if (key(value).length < 2) return;
    const known = [...options, ...extra].find((o) => key(o) === key(value));
    if (!known) setExtra((prev) => [...prev, value]);
    if (!isOn(known ?? value)) setSelected((prev) => [...prev, known ?? value].slice(0, MAX_ITEMS));
  };

  const all = [...options, ...extra];
  // O que já apareceu não some ao ser desmarcado.
  const started = (item: string) => extra.includes(item) || defaultValue.some((v) => key(v) === key(item));
  const shown = open ? all : all.filter((item, i) => i < FIRST_SHOWN || isOn(item) || started(item));

  return (
    <div>
      <input type="hidden" name={name} value={selected.join(", ")} />
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {shown.map((item) => {
          const on = isOn(item);
          return (
            <button
              key={item}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(item)}
              className={chipClasses(on, "h-9 px-3 text-[15px]")}
            >
              {on && <Check className="size-3.5" aria-hidden />}
              {item}
            </button>
          );
        })}
        {shown.length < all.length && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="num inline-flex h-9 items-center gap-1 rounded-xl border border-dashed border-line-strong px-3 text-[15px] font-bold text-go hover:border-leaf"
          >
            <Plus className="size-3.5" aria-hidden /> Mostrar mais {all.length - shown.length}
          </button>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          Outro alimento
        </label>
        <input
          id={inputId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          maxLength={40}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Outro alimento"
          className="h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-3.5 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
        />
        <button type="button" onClick={add} className={buttonClasses("outline", "sm", "h-11 shrink-0")}>
          <Plus className="size-4" aria-hidden /> Incluir
        </button>
      </div>
      {selected.length > 0 && (
        <p className="mt-2 text-xs text-dim" aria-live="polite">
          {selected.length} {selected.length === 1 ? "selecionado" : "selecionados"}
        </p>
      )}
    </div>
  );
}
