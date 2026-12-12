import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getContext } from "@/lib/context";
import { getFoodEntriesBetween } from "@/lib/data/nutrition";
import { addDays, capitalize, formatDateLong, relativeDayLabel } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { OFF_CITATION, sumNutrients, TACO_CITATION } from "@/lib/nutrition/foods";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { deleteFoodEntry } from "../diary-actions";
import { NutriNav } from "../_components/nutri-nav";

export const metadata: Metadata = { title: "Diário alimentar" };

const DAYS = 14;
const SOURCE_LABEL: Record<string, string> = { taco: "TACO", rotulo: "rótulo", foto: "foto (estimativa)", manual: "manual" };

export default async function DiaryPage() {
  const { user, today, age } = await getContext();
  const minor = isMinorOrUnknown(age);
  const start = addDays(today, -(DAYS - 1));
  const entries = await getFoodEntriesBetween(user.id, start, today);
  const days = [...new Set(entries.map((e) => e.date))].sort().reverse();

  return (
    <div>
      <PageHeader
        eyebrow="Nutrição"
        title="Diário alimentar"
        subtitle={minor ? "O que você comeu nos últimos 14 dias, refeição por refeição." : "O que você comeu nos últimos 14 dias, com valores aproximados por dia."}
      />
      <NutriNav />
      {days.length === 0 ? (
        <Card>
          <EmptyState
            icon={<NotebookPen />}
            title="Nenhum alimento registrado"
            description="Registre o que comeu na tela Hoje (botão “Alimento”): pela busca na tabela brasileira de alimentos, pelo código de barras ou manualmente."
            action={
              <Link href="/nutricao" className="text-sm font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                Ir para Hoje
              </Link>
            }
          />
        </Card>
      ) : (
        <ol className="space-y-4">
          {days.map((date) => {
            const list = entries.filter((e) => e.date === date);
            const { totals, incomplete } = sumNutrients(list.map((e) => ({ kcal: e.kcal, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, fiberG: e.fiberG, sodiumMg: e.sodiumMg, calciumMg: 0, ironMg: 0 })));
            const slots = MEAL_SLOTS.filter((s) => list.some((e) => e.slot === s));
            return (
              <li key={date}>
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-[16px] font-semibold text-fg">
                      {relativeDayLabel(date, today)} · {capitalize(formatDateLong(date))}
                    </h2>
                    {!minor && (
                      <p className="num text-sm text-muted">
                        ≈ {Math.round(totals.kcal).toLocaleString("pt-BR")} kcal{incomplete.includes("kcal") ? " (mín.)" : ""} · P {totals.proteinG.toLocaleString("pt-BR")} g · C {totals.carbsG.toLocaleString("pt-BR")} g · G{" "}
                        {totals.fatG.toLocaleString("pt-BR")} g
                      </p>
                    )}
                  </div>
                  <div className="mt-3 space-y-3">
                    {slots.map((slot) => (
                      <div key={slot}>
                        <p className="label-caps mb-1">{SLOT_LABEL[slot as MealSlot]}</p>
                        <ul className="divide-y divide-line rounded-2xl border border-line">
                          {list
                            .filter((e) => e.slot === slot)
                            .map((e) => (
                              <li key={e.id} className="flex items-center gap-2 px-3 py-2.5">
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-[14px] text-fg">
                                    {e.name}
                                    {e.brand ? <span className="text-muted"> · {e.brand}</span> : null}
                                  </p>
                                  <p className="text-[11px] text-dim">
                                    {[e.portionLabel, !minor && e.kcal !== null ? `≈ ${Math.round(e.kcal)} kcal` : null, SOURCE_LABEL[e.source] ?? e.source].filter(Boolean).join(" · ")}
                                  </p>
                                </div>
                                <ConfirmButton action={deleteFoodEntry.bind(null, e.id)} confirmLabel="Remover?" ariaLabel={`Remover ${e.name}`}>
                                  Remover
                                </ConfirmButton>
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </Card>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-6 text-[11px] leading-relaxed text-dim">
        Fontes: {TACO_CITATION}; medidas caseiras do IBGE (POF 2008-2009); {OFF_CITATION}. {minor ? "Sem contagem de calorias para menores de 18 anos." : "Valores aproximados, não medições."} O diário não substitui o acompanhamento de um nutricionista.
      </p>
    </div>
  );
}
