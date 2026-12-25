import { Check, NotebookPen } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import type { FoodEntry } from "@/lib/db/schema";
import { FOOD_GROUPS, foodGroupOf, formatNutrient, getFood, NUTRIENT_INFO, OFF_CITATION, sumNutrients, TACO_CITATION, type NutrientKey } from "@/lib/nutrition/foods";

const SHOWN: NutrientKey[] = ["proteinG", "carbsG", "fatG", "fiberG", "sodiumMg"];

/**
 * Resumo do diário do dia. Adultos veem os totais aproximados (TACO e rótulos), com aviso quando
 * algum item não tem o valor. Menores de 18 anos não veem calorias nem totais: só a variedade de
 * grupos de alimentos do dia.
 */
export function DiarySummary({ entries, minor, dayLabel }: { entries: FoodEntry[]; minor: boolean; dayLabel: string }) {
  return (
    <Card>
      <CardHeader label={`Diário · ${dayLabel.toLowerCase()}`} title={minor ? "Variedade do dia" : "Resumo aproximado"} icon={<NotebookPen className="size-3.5" />} href="/nutricao/diario" hrefLabel="Histórico" />
      <CardBody>
        {entries.length === 0 ? (
          <p className="text-sm text-muted">Nada registrado ainda. Toque em “Alimento” para registrar pela busca, pelo código de barras{minor ? "" : ", por foto"} ou manualmente.</p>
        ) : minor ? (
          <MinorVariety entries={entries} />
        ) : (
          <AdultTotals entries={entries} />
        )}
      </CardBody>
    </Card>
  );
}

function AdultTotals({ entries }: { entries: FoodEntry[] }) {
  const { totals, incomplete } = sumNutrients(
    entries.map((e) => ({ kcal: e.kcal, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, fiberG: e.fiberG, sodiumMg: e.sodiumMg, calciumMg: 0, ironMg: 0 })),
  );
  const partial = incomplete.filter((k) => k === "kcal" || SHOWN.includes(k));
  return (
    <div className="@container">
      <p className="flex items-baseline gap-1.5">
        <span className="num text-4xl font-bold leading-none text-fg">≈ {Math.round(totals.kcal).toLocaleString("pt-BR")}</span>
        <span className="text-sm text-muted">kcal{partial.includes("kcal") ? " (mínimo)" : ""}</span>
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-2 @[16.5rem]:grid-cols-3">
        {SHOWN.map((k) => (
          <div key={k} className="min-w-0 rounded-2xl border border-line bg-surface-2 px-2 py-2 max-[374px]:px-1.5">
            <dt className="text-xs text-dim max-[374px]:text-[11px]">{NUTRIENT_INFO[k].label}</dt>
            <dd className="num mt-0.5 text-[15px] font-semibold text-fg">
              {formatNutrient(k, totals[k])}
              {partial.includes(k) ? <span className="text-[11px] font-normal text-dim"> mín.</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] leading-relaxed text-dim">
        {entries.length} {entries.length === 1 ? "item" : "itens"}. Valores aproximados de tabela e de rótulos — não são medições do prato.
        {partial.length > 0 ? " Alguns itens não têm todos os valores: esses totais são um mínimo." : ""} Fontes: {TACO_CITATION}; {OFF_CITATION}. Para metas individuais, procure um nutricionista.
      </p>
    </div>
  );
}

function MinorVariety({ entries }: { entries: FoodEntry[] }) {
  const present = new Set(entries.map((e) => (e.source === "taco" || (e.source === "foto" && e.foodRef) ? foodGroupOf(getFood(Number(e.foodRef))?.category ?? "") : "outros")));
  return (
    <div>
      <ul className="flex flex-wrap gap-2" aria-label="Grupos de alimentos do dia">
        {FOOD_GROUPS.map((g) => {
          const has = present.has(g.key);
          return (
            <li key={g.key} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold", has ? "bg-ok-soft text-ok" : "bg-surface-3 text-dim")}>
              {has && <Check className="size-3.5" aria-hidden />}
              {g.label}
              <span className="sr-only">{has ? ": registrado hoje" : ": ainda não"}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-muted">Comer de vários grupos ao longo do dia ajuda a ter energia e todos os nutrientes. Aqui não há contagem de calorias: o foco é comer bem e variado.</p>
    </div>
  );
}
