"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { useSheet } from "@/components/ui/sheet";
import { FLAG_LABEL, PREFERENCE_FLAGS, TIME_OPTIONS, type RecipeFilters } from "@/lib/nutrition/recipe-filters";

/** Opção em formato de etiqueta (rádio ou caixa de seleção nativa, acessível pelo teclado). */
function Choice({ type, name, value, defaultChecked, children }: { type: "radio" | "checkbox"; name: string; value: string; defaultChecked: boolean; children: ReactNode }) {
  return (
    <label className="cursor-pointer">
      <input type={type} name={name} value={value} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="num inline-flex h-10 items-center rounded-xl border border-line bg-surface px-3.5 text-base text-fg transition-colors peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:font-bold peer-checked:text-accent-bright peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-bright">
        {children}
      </span>
    </label>
  );
}

function Group({ legend, hint, children }: { legend: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-semibold text-fg">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint && <p className="mt-2 text-xs leading-relaxed text-dim">{hint}</p>}
    </fieldset>
  );
}

/**
 * Folha "Filtros" da lista de receitas. Sem JavaScript, o formulário funciona como GET comum; com
 * JavaScript, navega sem recarregar a página e omite os campos vazios da URL.
 */
export function RecipeFiltersForm({ filters, dislikes }: { filters: RecipeFilters; dislikes: string[] }) {
  const router = useRouter();
  const sheet = useSheet();
  return (
    <form
      action="/nutricao/receitas"
      method="get"
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [key, value] of new FormData(event.currentTarget)) {
          const v = String(value).trim();
          if (v) params.set(key, v);
        }
        const qs = params.toString();
        router.push(`/nutricao/receitas${qs ? `?${qs}` : ""}`, { scroll: false });
        sheet?.close();
      }}
    >
      {filters.refeicao && <input type="hidden" name="refeicao" value={filters.refeicao} />}
      {filters.q && <input type="hidden" name="q" value={filters.q} />}
      {(["tenho", "favoritas", "minhas"] as const)
        .filter((k) => filters[k])
        .map((k) => (
          <input key={k} type="hidden" name={k} value="1" />
        ))}

      <Group legend="Tempo de preparo">
        <Choice type="radio" name="tempo" value="" defaultChecked={!filters.tempo}>
          Qualquer
        </Choice>
        {TIME_OPTIONS.map((t) => (
          <Choice key={t} type="radio" name="tempo" value={String(t)} defaultChecked={filters.tempo === t}>
            Até {t} min
          </Choice>
        ))}
      </Group>

      <Group legend="Custo estimado" hint="Estimativa pelo ingrediente principal mais caro, com preços comuns de supermercado. Varia por região e época.">
        <Choice type="radio" name="custo" value="" defaultChecked={!filters.custo}>
          Qualquer
        </Choice>
        <Choice type="radio" name="custo" value="1" defaultChecked={filters.custo === 1}>
          Baixo ($)
        </Choice>
        <Choice type="radio" name="custo" value="2" defaultChecked={filters.custo === 2}>
          Até médio ($$)
        </Choice>
      </Group>

      <Group legend="Preferências">
        {PREFERENCE_FLAGS.map((key) => (
          <Choice key={key} type="checkbox" name={key} value="1" defaultChecked={Boolean(filters[key])}>
            {FLAG_LABEL[key]}
          </Choice>
        ))}
      </Group>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Com o ingrediente" htmlFor="f-com" hint="Ex.: frango, ovo">
          <Input id="f-com" name="com" defaultValue={filters.com} maxLength={80} autoComplete="off" enterKeyHint="search" />
        </Field>
        <Field label="Sem o ingrediente" htmlFor="f-sem" hint="Ex.: cebola">
          <Input id="f-sem" name="sem" defaultValue={filters.sem} maxLength={80} autoComplete="off" enterKeyHint="search" />
        </Field>
      </div>

      <fieldset className="rounded-2xl border border-line bg-surface-2/60 p-4">
        <legend className="sr-only">Alimentos que você não gosta</legend>
        <p className="text-[13px] font-semibold text-fg">Alimentos que você não gosta</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {dislikes.length > 0 ? `${dislikes.join(", ")}. Receitas com eles ficam fora das sugestões e do plano da semana.` : "Nenhum marcado. Marque em Ajustes para não receber sugestões com eles."}{" "}
          <Link href="/ajustes#alimentacao" className="font-semibold text-go underline decoration-leaf/50 underline-offset-2 hover:decoration-leaf">
            Editar
          </Link>
        </p>
        {dislikes.length > 0 && (
          <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-sm text-fg">
            <input type="checkbox" name="naogosto" value="1" defaultChecked={Boolean(filters.naogosto)} className="tick" />
            Mostrar também receitas com esses alimentos
          </label>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button type="submit" className={buttonClasses("primary", "lg")}>
          Aplicar filtros
        </button>
        <Link href="/nutricao/receitas" scroll={false} onClick={() => sheet?.close()} className={buttonClasses("ghost", "lg")}>
          Limpar tudo
        </Link>
      </div>
    </form>
  );
}
