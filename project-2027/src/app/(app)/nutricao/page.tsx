import { CalendarRange, Check, ChevronLeft, ChevronRight, Clock, Droplet, Dumbbell, NotebookPen, Plus, ShoppingBasket, Sparkles, Undo2, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonClasses, LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionButton, ConfirmButton } from "@/components/ui/confirm-button";
import { PageHeader } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { WaterTracker } from "@/components/features/water-tracker";
import { cn } from "@/lib/cn";
import { getContext } from "@/lib/context";
import { getRestDaysBetween, isGymDay } from "@/lib/data/agenda";
import { getFavoriteIds, getFoodEntriesBetween, getMealsBetween, getNutritionKit, getShoppingList, suggestForSlot } from "@/lib/data/nutrition";
import { getHydrationTotal } from "@/lib/data/recovery";
import { addDays, capitalize, formatDateLong, isValidDate, relativeDayLabel, weekdayOf, weekdayShort } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { daySchedule, MEAL_SLOTS, nextMeal, SLOT_LABEL, timeToMinutes } from "@/lib/nutrition/slots";
import { photoBlocker } from "@/lib/nutrition/photo-access";
import { swapOptions } from "@/lib/nutrition/service";
import { WeekVariety } from "@/lib/nutrition/variety";
import { isMinorOrUnknown } from "@/lib/profile-options";
import { deleteMeal, generateShoppingFromPlan, planRecipeQuick, planWeek, setMealStatus } from "./actions";
import { deleteFoodEntry } from "./diary-actions";
import { DiarySummary } from "./_components/diary-summary";
import { FoodLogger } from "./_components/food-logger";
import { MealSwap } from "./_components/meal-swap";
import { NutriNav } from "./_components/nutri-nav";
import { PlanMealForm } from "./_components/plan-meal-form";
import { RecipeCard } from "./_components/recipe-card";

export const metadata: Metadata = { title: "Alimentação" };

export default async function NutritionPage({ searchParams }: PageProps<"/nutricao">) {
  const sp = await searchParams;
  const { user, profile, today, now, age } = await getContext();
  const minDate = addDays(today, -30);
  const maxDate = addDays(today, 60);
  const requested = typeof sp.d === "string" && isValidDate(sp.d) ? sp.d : today;
  const day = requested < minDate || requested > maxDate ? today : requested;
  const windowStart = addDays(day, -3) < minDate ? minDate : addDays(day, -3);
  const windowDays = Array.from({ length: 7 }, (_, i) => addDays(windowStart, i));

  // Uma consulta cobre o dia aberto, a vizinhança dele (variedade e trocas) e os próximos 7 dias.
  const mealsStart = addDays(day, -3) < today ? addDays(day, -3) : today;
  const mealsEnd = addDays(day, 3) > addDays(today, 6) ? addDays(day, 3) : addDays(today, 6);
  const [restRows, rangeMeals, kit, shopping, favorites, waterToday, entries, blocked] = await Promise.all([
    getRestDaysBetween(user.id, windowStart, addDays(windowStart, 6)),
    getMealsBetween(user.id, mealsStart, mealsEnd),
    getNutritionKit(user.id, profile, today),
    getShoppingList(user.id),
    getFavoriteIds(user.id),
    getHydrationTotal(user.id, today),
    getFoodEntriesBetween(user.id, day, day),
    photoBlocker(profile, age),
  ]);
  const dayMeals = rangeMeals.filter((m) => m.date === day);
  const weekMeals = rangeMeals.filter((m) => m.date >= today && m.date <= addDays(today, 6));
  const nearMeals = rangeMeals.filter((m) => m.date >= addDays(day, -3) && m.date <= addDays(day, 3));
  const minor = isMinorOrUnknown(age);
  // Diário alimentar: hoje e os 30 dias anteriores (o futuro é planejamento).
  const canLog = day <= today && day >= addDays(today, -30);
  const weekPlanned = weekMeals.filter((m) => m.status === "planejada").length;
  const weekWithRecipe = weekMeals.filter((m) => m.status === "planejada" && m.recipeId).length;
  const weekDaysCovered = new Set(weekMeals.map((m) => m.date)).size;
  const restDates = new Set(restRows.map((r) => r.date));
  const gymDay = isGymDay(profile, day, restDates);
  const schedule = daySchedule(profile.mealTimes, gymDay);
  const isToday = day === today;
  const upcoming = isToday ? nextMeal(schedule, now.minutes) : null;

  // Refeições do horário do perfil + qualquer refeição planejada fora dele.
  const slotsShown: Array<{ slot: MealSlot; time: string | null }> = schedule.map((s) => ({ slot: s.slot, time: s.time }));
  for (const meal of [...dayMeals, ...entries]) {
    if (!slotsShown.some((s) => s.slot === meal.slot)) {
      const cfg = profile.mealTimes[meal.slot as MealSlot];
      slotsShown.push({ slot: meal.slot as MealSlot, time: cfg?.time ?? null });
    }
  }
  slotsShown.sort((a, b) => (a.time ? timeToMinutes(a.time) : 9999) - (b.time ? timeToMinutes(b.time) : 9999));

  // Sugestões para os horários vazios com as mesmas regras de variedade do planejamento automático.
  const variety = new WeekVariety();
  for (const m of nearMeals) {
    const recipe = m.recipeId ? kit.recipeLikes.find((r) => r.id === m.recipeId) : undefined;
    if (recipe) variety.add(recipe, m.date);
  }
  const suggestions = new Map<MealSlot, ReturnType<typeof suggestForSlot>[number]>();
  for (const { slot } of slotsShown) {
    if (dayMeals.some((m) => m.slot === slot) || entries.some((e) => e.slot === slot)) continue;
    const pick = variety.pick(suggestForSlot(kit, slot, { limit: 40, seed: day }), day);
    if (pick) {
      suggestions.set(slot, pick);
      variety.add(pick.recipe, day);
    }
  }
  // Alternativas para trocar cada refeição ainda planejada.
  const swaps = new Map(dayMeals.filter((m) => m.status === "planejada").map((m) => [m.id, swapOptions(kit, nearMeals, m)]));
  const canMakeNow = kit.pantry.size > 0 ? suggestForSlotAny(kit) : [];
  const doneCount = dayMeals.filter((m) => m.status === "feita").length;
  const pendingShopping = shopping.filter((s) => !s.checked).length;
  const prevDay = addDays(day, -1);
  const nextDay = addDays(day, 1);

  return (
    <div>
      <PageHeader eyebrow="Nutrição" title="Alimentação" subtitle="Comida de verdade, suficiente e variada: planeje a semana, registre o que comeu e mantenha a hidratação em dia." />
      <NutriNav />

      <div className="mb-4 flex items-center gap-2 max-[374px]:-mx-2 max-[374px]:gap-0.5">
        {prevDay >= minDate ? (
          <Link href={`/nutricao?d=${prevDay}`} prefetch={false} className={buttonClasses("ghost", "icon-sm")} aria-label="Dia anterior">
            <ChevronLeft className="size-4" />
          </Link>
        ) : (
          <span className="size-9" />
        )}
        <ol className="no-scrollbar grid flex-1 grid-cols-7 gap-1.5 max-[374px]:gap-1">
          {windowDays.map((d) => {
            const selected = d === day;
            const gym = isGymDay(profile, d, restDates);
            return (
              <li key={d}>
                <Link
                  prefetch={false}
                  href={`/nutricao?d=${d}`}
                  aria-current={selected ? "date" : undefined}
                  className={cn(
                    "flex flex-col items-center rounded-2xl border py-2 transition-colors",
                    selected ? "border-accent bg-accent text-white" : "border-line bg-surface text-muted hover:border-line-strong",
                  )}
                >
                  <span className={cn("text-[10px] font-semibold uppercase tracking-wider", selected ? "text-white" : d === today ? "text-accent-bright" : "text-dim")}>
                    {d === today ? "Hoje" : weekdayShort(weekdayOf(d))}
                  </span>
                  <span className="num text-xl font-bold leading-tight">{Number(d.slice(8, 10))}</span>
                  <span role={gym ? "img" : undefined} className={cn("mt-0.5 size-1 rounded-full", gym ? (selected ? "bg-white" : "bg-accent") : "bg-transparent")} aria-label={gym ? "dia de treino" : undefined} />
                </Link>
              </li>
            );
          })}
        </ol>
        {nextDay <= maxDate ? (
          <Link href={`/nutricao?d=${nextDay}`} prefetch={false} className={buttonClasses("ghost", "icon-sm")} aria-label="Próximo dia">
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className="size-9" />
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7 xl:col-span-8">
          <Card>
            <CardBody className="pt-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[15px] font-semibold text-fg">
                    {relativeDayLabel(day, today)} · {capitalize(formatDateLong(day))}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {gymDay ? "Dia de treino: pré e pós-treino incluídos" : restDates.has(day) ? "Dia de descanso" : "Sem treino marcado"} · {doneCount} de {slotsShown.length} refeições feitas
                  </p>
                </div>
                <div className="flex gap-2">
                  {canLog && (
                    <SheetButton title="Adicionar alimento" label="Alimento" icon={<Plus className="size-3.5" />} variant="primary" size="sm">
                      <FoodLogger date={day} slot={upcoming?.slot ?? slotsShown[0]?.slot ?? "almoco"} slots={MEAL_SLOTS} minor={minor} photoBlocked={blocked} />
                    </SheetButton>
                  )}
                  <SheetButton title="Registrar refeição" label="Refeição" variant="secondary" size="sm">
                    <PlanMealForm date={day} slot={upcoming?.slot ?? slotsShown[0]?.slot ?? "almoco"} slots={MEAL_SLOTS} minDate={minDate} maxDate={maxDate} mode={day <= today ? "feita" : "planejada"} />
                  </SheetButton>
                </div>
              </div>

              <ol className="relative space-y-2">
                {slotsShown.map(({ slot, time }) => {
                  const slotMeals = dayMeals.filter((m) => m.slot === slot);
                  const slotEntries = entries.filter((e) => e.slot === slot);
                  const suggestion = suggestions.get(slot);
                  const isNext = upcoming?.slot === slot;
                  const allDone = slotMeals.length > 0 && slotMeals.every((m) => m.status !== "planejada");
                  return (
                    <li key={slot} className={cn("rounded-2xl border p-3.5 sm:p-4", isNext ? "border-accent-line bg-accent-soft/40" : "border-line bg-surface-2/50")}>
                      <div className="flex items-center gap-3">
                        <span className={cn("num w-12 shrink-0 text-lg font-bold tabular-nums", allDone ? "text-dim" : "text-fg")}>{time ?? "—"}</span>
                        <p className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-semibold", allDone ? "text-muted" : "text-fg")}>
                          <span>
                            {SLOT_LABEL[slot]}
                            {(slot === "pre_treino" || slot === "pos_treino") && <Dumbbell className="ml-1.5 inline size-3.5 text-accent-bright" aria-label="ligado ao treino" />}
                          </span>
                          {isNext && <Badge tone="accent">{upcoming && Math.abs(upcoming.minutes - now.minutes) <= 45 ? "Agora" : "Próxima"}</Badge>}
                        </p>
                        {allDone && <Check className="size-4 text-ok" aria-label="concluída" />}
                        {canLog && (
                          <SheetButton title="Adicionar alimento" ariaLabel={`Adicionar alimento em ${SLOT_LABEL[slot]}`} icon={<Plus className="size-4" />} variant="ghost" size="icon-sm" className="shrink-0">
                            <FoodLogger date={day} slot={slot} slots={MEAL_SLOTS} minor={minor} photoBlocked={blocked} />
                          </SheetButton>
                        )}
                      </div>
                      {slotEntries.length > 0 && (
                        <ul className="mt-2.5 space-y-1.5 pl-0 sm:pl-[60px]" aria-label={`Alimentos registrados em ${SLOT_LABEL[slot]}`}>
                          {slotEntries.map((entry) => (
                            <li key={entry.id} className="flex items-center gap-2">
                              <NotebookPen className="size-3.5 shrink-0 text-dim" aria-hidden />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[14px] text-fg">
                                  {entry.name}
                                  {entry.brand ? <span className="text-muted"> · {entry.brand}</span> : null}
                                </p>
                                <p className="text-[11px] text-dim">
                                  {[entry.portionLabel, !minor && entry.kcal !== null ? `≈ ${Math.round(entry.kcal).toLocaleString("pt-BR")} kcal` : null, entry.estimated && entry.source !== "foto" ? "estimativa" : null]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                              <ConfirmButton action={deleteFoodEntry.bind(null, entry.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel={`Remover ${entry.name}`}>
                                <X className="size-4" />
                              </ConfirmButton>
                            </li>
                          ))}
                        </ul>
                      )}

                      {slotMeals.length > 0 ? (
                        <ul className="mt-2.5 space-y-2 pl-0 sm:pl-[60px]">
                          {slotMeals.map((meal) => (
                            <li key={meal.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                              {/* Sem espaço, os botões descem para a linha de baixo e o nome fica inteiro. */}
                              <div className="min-w-0 flex-1 basis-52">
                                {meal.recipeId ? (
                                  <Link href={`/nutricao/receitas/${meal.recipeId}`} prefetch={false} className={cn("text-[14px] hover:underline", meal.status === "pulada" ? "text-dim line-through" : "text-fg")}>
                                    {meal.title}
                                  </Link>
                                ) : (
                                  <p className={cn("text-[14px]", meal.status === "pulada" ? "text-dim line-through" : "text-fg")}>{meal.title}</p>
                                )}
                                <p className="text-[11px] text-dim">
                                  {meal.status === "feita" ? "Feita" : meal.status === "pulada" ? "Pulada" : "Planejada"}
                                  {meal.createdBy === "assistente" ? " · pelo assistente" : ""}
                                  {meal.notes ? ` · ${meal.notes}` : ""}
                                </p>
                              </div>
                              <div className="ml-auto flex items-center gap-1.5">
                                {meal.status === "planejada" ? (
                                  <>
                                    <ActionButton action={setMealStatus.bind(null, meal.id, "feita")} variant="soft" size="sm" ariaLabel={`Marcar ${meal.title} como feita`}>
                                      <Check className="size-3.5" /> Feita
                                    </ActionButton>
                                    <ActionButton action={setMealStatus.bind(null, meal.id, "pulada")} variant="ghost" size="sm">
                                      Pular
                                    </ActionButton>
                                    <MealSwap mealId={meal.id} title={meal.title} slot={slot} options={swaps.get(meal.id) ?? []} />
                                  </>
                                ) : (
                                  <ActionButton action={setMealStatus.bind(null, meal.id, "planejada")} variant="ghost" size="icon-sm" ariaLabel="Desfazer" title="Desfazer">
                                    <Undo2 className="size-4" />
                                  </ActionButton>
                                )}
                                <ConfirmButton action={deleteMeal.bind(null, meal.id)} size="icon-sm" confirmLabel="Remover?" ariaLabel={`Remover ${meal.title}`}>
                                  <X className="size-4" />
                                </ConfirmButton>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : slotEntries.length > 0 ? null : suggestion ? (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 sm:pl-[60px]">
                          <Link href={`/nutricao/receitas/${suggestion.recipe.id}`} prefetch={false} className="min-w-0 flex-1 basis-56">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-bright">Sugestão</p>
                            <p className="truncate text-[14px] font-medium text-fg hover:underline">{suggestion.recipe.title}</p>
                            <p className="text-[11px] text-dim">
                              <Clock className="mr-0.5 inline size-3" /> {suggestion.recipe.prepMinutes} min ·{" "}
                              {suggestion.missing.length === 0 ? "tem tudo em casa" : `falta ${suggestion.missing.slice(0, 2).map((m) => m.name.toLowerCase()).join(", ")}${suggestion.missing.length > 2 ? "…" : ""}`}
                              {suggestion.goalHint && <span className="text-accent-bright"> · {suggestion.goalHint}</span>}
                            </p>
                          </Link>
                          <div className="flex gap-1.5">
                            <ActionButton action={planRecipeQuick.bind(null, day, slot, suggestion.recipe.id)} variant="secondary" size="sm">
                              Planejar
                            </ActionButton>
                            <LinkButton href={`/nutricao/receitas?refeicao=${slot}`} variant="ghost" size="sm">
                              Outras
                            </LinkButton>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-dim sm:pl-[60px]">Sem sugestão compatível. Veja as receitas ou registre o que comeu.</p>
                      )}
                    </li>
                  );
                })}
              </ol>
              {slotsShown.length === 0 && <p className="py-6 text-center text-sm text-muted">Nenhum horário de refeição ativo. Ajuste em Agenda › Rotina.</p>}
            </CardBody>
          </Card>

          {gymDay && (
            <Card>
              <CardHeader label="Dia de treino" title="Energia para o treino" icon={<Dumbbell className="size-3.5" />} />
              <CardBody>
                <ul className="space-y-3 text-sm leading-relaxed text-muted">
                  <li>
                    <span className="font-semibold text-fg">Pré-treino (1 a 2 h antes):</span> algo leve e fácil de digerir, com carboidrato e um pouco de proteína — pão com ovo, banana com iogurte, tapioca com queijo.
                  </li>
                  <li>
                    <span className="font-semibold text-fg">Pós-treino (até 2 h depois):</span> refeição completa com carboidrato, proteína e vegetais para se recuperar bem.
                  </li>
                  <li>
                    <span className="font-semibold text-fg">Água:</span> beba antes, durante e depois. Leve sua garrafa de água.
                  </li>
                </ul>
                <p className="mt-4 text-xs text-dim">Orientações gerais. Quantidades e ajustes individuais devem ser definidos com nutricionista.</p>
              </CardBody>
            </Card>
          )}
        </div>

        <div className="space-y-4 lg:col-span-5 xl:col-span-4">
          <Card>
            <CardHeader label="Próximos 7 dias" title="Planejamento da semana" icon={<CalendarRange className="size-3.5" />} />
            <CardBody>
              <p className="text-sm text-muted">
                {weekPlanned === 0
                  ? "Nenhuma refeição planejada ainda. Monte a semana em um toque, com receitas que respeitam suas preferências e restrições."
                  : `${weekPlanned} ${weekPlanned === 1 ? "refeição planejada" : "refeições planejadas"} em ${weekDaysCovered} ${weekDaysCovered === 1 ? "dia" : "dias"}. Os horários vazios podem ser completados automaticamente.`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <ActionButton action={planWeek.bind(null, true)} variant="primary" size="sm">
                  <Sparkles className="size-3.5" /> Planejar semana
                </ActionButton>
                {weekWithRecipe > 0 && (
                  <ActionButton action={generateShoppingFromPlan} variant="secondary" size="sm">
                    <ShoppingBasket className="size-3.5" /> Atualizar lista
                  </ActionButton>
                )}
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-dim">Só preenche horários vazios, varia as receitas e já coloca na lista de compras o que falta em casa.</p>
            </CardBody>
          </Card>

          <DiarySummary entries={entries} minor={minor} dayLabel={relativeDayLabel(day, today)} />

          <Card>
            <CardHeader label="Hoje" title="Hidratação" icon={<Droplet className="size-3.5" />} href="/nutricao/agua" hrefLabel="Histórico" />
            <CardBody>
              <WaterTracker total={waterToday} goal={profile.hydrationGoalMl} containers={profile.waterContainers} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader label="Com o que você tem" title="Dá para preparar" href="/nutricao/geladeira" hrefLabel="Geladeira" />
            <CardBody>
              {kit.pantry.size === 0 ? (
                <div className="py-2">
                  <p className="text-sm text-muted">Cadastre os alimentos que tem em casa para ver o que dá para preparar.</p>
                  <LinkButton href="/nutricao/geladeira" variant="secondary" size="sm" className="mt-3">
                    Cadastrar alimentos
                  </LinkButton>
                </div>
              ) : canMakeNow.length === 0 ? (
                <p className="text-sm text-muted">Nenhuma receita fecha com os itens atuais. Veja o que falta em Receitas.</p>
              ) : (
                <ul className="space-y-2.5">
                  {canMakeNow.map((e) => (
                    <li key={e.recipe.id}>
                      <RecipeCard evaluation={e} favorite={favorites.has(e.recipe.id)} compact />
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Link href="/nutricao/compras" className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 transition-colors hover:border-line-strong">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-surface-3 text-accent-bright">
              <ShoppingBasket className="size-5" />
            </span>
            <span className="flex-1">
              <span className="block text-[15px] font-semibold text-fg">Lista de compras</span>
              <span className="block text-xs text-muted">{pendingShopping === 0 ? "Nada pendente" : `${pendingShopping} ${pendingShopping === 1 ? "item pendente" : "itens pendentes"}`}</span>
            </span>
            <ChevronRight className="size-4 text-dim" />
          </Link>

          <Link
            href={`/assistente?q=${encodeURIComponent("O que posso comer agora?")}`}
            className="flex items-center gap-3 rounded-card border border-accent-line bg-accent-soft/50 p-4 transition-colors hover:bg-accent/16"
          >
            <span className="flex size-10 items-center justify-center rounded-2xl bg-accent text-white">
              <Sparkles className="size-5" />
            </span>
            <span className="flex-1">
              <span className="block text-[15px] font-semibold text-fg">O que posso comer agora?</span>
              <span className="block text-xs text-muted">Pergunte ao assistente</span>
            </span>
            <ChevronRight className="size-4 text-dim" />
          </Link>

          <p className="px-1 text-xs leading-relaxed text-dim">
            O PROJECT 2027 sugere refeições a partir do que você tem e das suas preferências. Ele não conta calorias nem substitui o acompanhamento de um nutricionista.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Receitas que dá para fazer agora (no máximo 1 item faltando), de qualquer refeição. */
function suggestForSlotAny(kit: Awaited<ReturnType<typeof getNutritionKit>>) {
  const seen = new Set<string>();
  const all = MEAL_SLOTS.flatMap((slot) => suggestForSlot(kit, slot, { limit: 4, onlyWithPantry: true }));
  return all
    .filter((e) => (seen.has(e.recipe.id) ? false : (seen.add(e.recipe.id), true)))
    .sort((a, b) => a.missing.length - b.missing.length || b.coverage - a.coverage)
    .slice(0, 3);
}
