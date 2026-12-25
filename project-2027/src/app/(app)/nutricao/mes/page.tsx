import { CalendarRange, ChevronLeft, ChevronRight, ShoppingBasket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getMealsBetween } from "@/lib/data/nutrition";
import { addMonths, endOfMonth, formatMonthYear, isValidDate, monthGrid, parseDate, startOfMonth, weekdayShort } from "@/lib/dates";
import { SLOT_LABEL } from "@/lib/nutrition/slots";
import type { MealSlot } from "@/lib/db/schema";
import { generateShoppingFromPlan, planMonth } from "../actions";
import { NutriNav } from "../_components/nutri-nav";

export const metadata: Metadata = { title: "Planejamento do mês" };

const WEEK = [1, 2, 3, 4, 5, 6, 0];

export default async function MonthPlanPage({ searchParams }: PageProps<"/nutricao/mes">) {
  const sp = await searchParams;
  const { user, today } = await getContext();
  const raw = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? `${sp.mes}-01` : null;
  const monthStart = raw && isValidDate(raw) ? raw : startOfMonth(today);
  const grid = monthGrid(monthStart);
  const meals = await getMealsBetween(user.id, grid[0]!, grid[grid.length - 1]!);
  const byDay = new Map<string, typeof meals>();
  for (const m of meals) byDay.set(m.date, [...(byDay.get(m.date) ?? []), m]);
  const inMonth = (d: string) => d >= monthStart && d <= endOfMonth(monthStart);
  const monthMeals = meals.filter((m) => inMonth(m.date));
  const planned = monthMeals.filter((m) => m.status === "planejada").length;
  const done = monthMeals.filter((m) => m.status === "feita").length;
  const distinct = new Set(monthMeals.map((m) => m.recipeId ?? m.title)).size;
  const label = formatMonthYear(monthStart).replace(/^./, (c) => c.toUpperCase());

  return (
    <div>
      <PageHeader eyebrow="Alimentação" title="Planejamento do mês" subtitle="Veja o mês inteiro e preencha os horários vazios com receitas variadas, sempre respeitando alergias e preferências." />
      <NutriNav />

      <div className="mb-4 flex items-center justify-between gap-3">
        <Link href={`/nutricao/mes?mes=${addMonths(monthStart, -1).slice(0, 7)}`} className={buttonClasses("secondary", "icon")} aria-label="Mês anterior">
          <ChevronLeft className="size-4" />
        </Link>
        <div className="text-center">
          <p className="title text-[20px]">{label}</p>
          <p className="text-xs text-muted">
            {planned} planejadas · {done} feitas · {distinct} {distinct === 1 ? "prato diferente" : "pratos diferentes"}
          </p>
        </div>
        <Link href={`/nutricao/mes?mes=${addMonths(monthStart, 1).slice(0, 7)}`} className={buttonClasses("secondary", "icon")} aria-label="Próximo mês">
          <ChevronRight className="size-4" />
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <ActionButton action={planMonth} variant="primary" size="sm">
          <CalendarRange className="size-4" /> Planejar as próximas 4 semanas
        </ActionButton>
        <ActionButton action={generateShoppingFromPlan} variant="secondary" size="sm">
          <ShoppingBasket className="size-4" /> Lista de compras da semana
        </ActionButton>
      </div>

      <Card>
        <CardBody className="p-2 sm:p-4">
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-dim" aria-hidden>
            {WEEK.map((w) => (
              <span key={w} className="py-1">
                {weekdayShort(w)}
              </span>
            ))}
          </div>
          <ol className="grid grid-cols-7 gap-1" aria-label={`Refeições de ${label}`}>
            {grid.map((d) => {
              const list = (byDay.get(d) ?? []).sort((a, b) => a.slot.localeCompare(b.slot));
              const outside = !inMonth(d);
              const isToday = d === today;
              return (
                <li key={d} className={cn("min-h-[5.5rem] rounded-xl border p-1 text-left sm:min-h-[7rem] sm:p-1.5", outside ? "border-transparent" : "border-line bg-surface-2", isToday && "border-accent-line")}>
                  <Link href={`/nutricao?d=${d}`} className="block h-full" aria-label={`${parseDate(d).d}: ${list.length ? list.map((m) => `${SLOT_LABEL[m.slot as MealSlot] ?? m.slot} ${m.title}`).join(", ") : "nada planejado"}`}>
                    <span className={cn("num text-xs", !outside && "font-bold", isToday ? "text-accent-bright" : outside ? "text-dim" : "text-fg")}>{parseDate(d).d}</span>
                    <span className="mt-0.5 hidden space-y-0.5 sm:block">
                      {list.slice(0, 3).map((m) => (
                        <span key={m.id} className={cn("block truncate text-[10.5px] leading-tight", m.status === "pulada" ? "text-dim line-through" : outside ? "text-dim" : m.status === "feita" ? "text-ok" : "text-muted")}>
                          {m.title}
                        </span>
                      ))}
                      {list.length > 3 && <span className="block text-[10px] text-dim">+{list.length - 3}</span>}
                    </span>
                    {list.length > 0 && (
                      <span className={cn("mt-1 flex flex-wrap gap-0.5 sm:hidden", outside && "opacity-55")} aria-hidden>
                        {list.slice(0, 5).map((m) => (
                          <span key={m.id} className={cn("size-1.5 rounded-full", m.status === "feita" ? "bg-ok" : m.status === "pulada" ? "bg-line-strong" : "bg-accent")} />
                        ))}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </CardBody>
      </Card>
      <p className="mt-3 text-xs leading-relaxed text-dim">
        Toque num dia para ver e trocar as refeições. O planejamento automático só preenche horários vazios, varia os pratos e nunca sugere o que tem alérgenos cadastrados ou o que você não gosta.
      </p>
    </div>
  );
}
