"use client";

import { Check, ChefHat, ChevronLeft, ChevronRight, ListChecks, Pause, Play, Plus, Timer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { buttonClasses } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { cn } from "@/lib/cn";
import { showFailure } from "@/lib/client/notices";
import { haptic, playBeep, useServerNow, useStoredString, useWakeLock } from "@/lib/client/timer";
import { formatClock, scaleQuantity, stepTimers } from "@/lib/nutrition/portions";
import { cookedRecipe } from "../../../actions";

type Ingredient = { name: string; quantity?: string; optional?: boolean };
type KitchenTimer = { id: string; label: string; endsAt: number; pausedLeft: number | null; done: boolean };

/** Novo cronômetro (fora do componente: só é chamado ao tocar no botão). */
function makeTimer(seconds: number, label: string): KitchenTimer {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return { id, label, endsAt: Date.now() + seconds * 1000, pausedLeft: null, done: false };
}

/**
 * Modo de preparo: um passo por vez, letras grandes, tela sempre ligada e cronômetros de cozinha
 * (vários ao mesmo tempo, que continuam contando se a pessoa sair e voltar à receita).
 */
export function CookingMode({
  recipeId,
  title,
  steps,
  ingredients,
  servings,
  baseServings,
  serverNow,
}: {
  recipeId: string;
  title: string;
  steps: string[];
  ingredients: Ingredient[];
  servings: number;
  baseServings: number;
  serverNow: number;
}) {
  const [step, setStep] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [raw, setRaw] = useStoredString(`p27-cozinha-${recipeId}`);
  const timers: KitchenTimer[] = (() => {
    try {
      const parsed = raw ? (JSON.parse(raw) as KitchenTimer[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();
  const running = timers.some((t) => !t.done && t.pausedLeft === null);
  const now = useServerNow(serverNow, 1000, running);
  const audio = useRef<AudioContext | null>(null);
  useWakeLock(true);

  const factor = servings / baseServings;
  const save = (list: KitchenTimer[]) => setRaw(list.length ? JSON.stringify(list) : null);

  // Cronômetro que acabou: toca, vibra e avisa uma única vez (o estado fica guardado no aparelho).
  useEffect(() => {
    const due = timers.filter((t) => !t.done && t.pausedLeft === null && t.endsAt <= now);
    if (due.length === 0) return;
    if (audio.current) playBeep(audio.current);
    haptic([300, 150, 300]);
    for (const t of due) toast.success(`Cronômetro pronto: ${t.label}`);
    save(timers.map((t) => (due.some((d) => d.id === t.id) ? { ...t, done: true } : t)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage ao relógio e à lista guardada
  }, [now, raw]);

  function ensureAudio() {
    if (!audio.current && typeof window !== "undefined" && "AudioContext" in window) audio.current = new AudioContext();
    audio.current?.resume().catch(() => {});
  }

  function startTimer(seconds: number, label: string) {
    ensureAudio();
    save([...timers, makeTimer(seconds, label)]);
  }

  const left = (t: KitchenTimer) => (t.pausedLeft !== null ? t.pausedLeft : Math.max(0, Math.round((t.endsAt - now) / 1000)));
  const current = steps[step] ?? "";
  const suggestions = stepTimers(current);

  async function registerMeal() {
    setSaving(true);
    try {
      const result = await cookedRecipe(recipeId);
      if (result.ok) toast.success(result.message ?? "Refeição registrada.");
      else toast.error(result.error);
    } catch (error) {
      showFailure(error, "Não foi possível registrar. Verifique a conexão e tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  if (finished) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-ok-soft text-ok">
          <ChefHat className="size-8" aria-hidden />
        </span>
        <h2 className="title mt-4 text-[26px]">Bom apetite!</h2>
        <p className="mt-2 text-sm text-muted">{title} pronto.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={registerMeal} disabled={saving} className={buttonClasses("primary", "lg")}>
            <Check className="size-4" /> Registrar que comi
          </button>
          <Link href={`/nutricao/receitas/${recipeId}`} className={buttonClasses("secondary", "lg")}>
            Voltar à receita
          </Link>
        </div>
        <button type="button" onClick={() => setFinished(false)} className="mt-4 text-sm font-semibold text-muted hover:text-fg">
          Rever os passos
        </button>
      </div>
    );
  }

  return (
    // Espaço no fim da página para a barra fixa (maior quando há cronômetros na barra).
    <div className={cn("mx-auto max-w-2xl", timers.length === 0 ? "pb-40" : timers.length === 1 ? "pb-56" : "pb-72")}>
      <div className="mb-3 flex items-center gap-3">
        <p className="title text-sm text-accent-bright">
          Passo {step + 1} de {steps.length}
        </p>
        <div className="bar-track flex-1" role="progressbar" aria-label="Passos concluídos" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
          <div className="bar-fill transition-[width]" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
        <button type="button" onClick={() => setShowIngredients((v) => !v)} aria-expanded={showIngredients} className={buttonClasses("secondary", "sm")}>
          <ListChecks className="size-4" /> Ingredientes
        </button>
      </div>

      {showIngredients && (
        <section aria-label="Ingredientes" className="mb-4 rounded-card border border-card-line bg-surface p-4">
          <p className="mb-2 text-xs text-muted">
            Para {servings} {servings === 1 ? "porção" : "porções"}. Toque para marcar o que já separou.
          </p>
          <ul className="space-y-1">
            {ingredients.map((ing, i) => {
              const on = checked.has(i);
              return (
                <li key={i}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setChecked((prev) => (prev.has(i) ? new Set([...prev].filter((x) => x !== i)) : new Set(prev).add(i)))}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2"
                  >
                    <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border", on ? "border-ok bg-ok text-bg" : "border-line-strong")}>{on && <Check className="size-3.5" strokeWidth={3} />}</span>
                    <span className={cn("flex-1 text-[15px]", on ? "text-dim line-through" : "text-fg")}>
                      {ing.name}
                      {ing.optional && <span className="ml-1.5 text-xs text-dim">opcional</span>}
                    </span>
                    {ing.quantity && <span className="shrink-0 text-sm text-muted">{scaleQuantity(ing.quantity, factor)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="min-h-[9rem] text-[24px] font-medium leading-snug text-fg sm:text-[28px]" aria-live="polite">
        {current}
      </p>

      {suggestions.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button key={s.seconds} type="button" onClick={() => startTimer(s.seconds, `Passo ${step + 1} · ${s.label}`)} className={buttonClasses("soft", "md")}>
              <Timer className="size-4" /> Cronômetro {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {[1, 5, 10].map((m) => (
          <button key={m} type="button" onClick={() => startTimer(m * 60, `${m} min`)} className={buttonClasses("ghost", "sm")}>
            <Plus className="size-3.5" /> {m} min
          </button>
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] z-30 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur lg:bottom-0 lg:left-[248px]">
        <div className="mx-auto max-w-2xl space-y-2">
          {timers.length > 0 && (
            <ul className="space-y-1.5" aria-label="Cronômetros">
              {timers.map((t) => {
                const secs = left(t);
                return (
                  <li key={t.id} className={cn("flex items-center gap-2 rounded-2xl border px-3 py-1.5", t.done ? "border-leaf-line bg-ok-soft" : "border-line bg-surface")} role="timer" aria-label={t.label}>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted">{t.label}</span>
                    <span className={cn("num text-xl font-bold tabular-nums", t.done ? "text-ok" : "text-fg")}>{t.done ? "Pronto!" : formatClock(secs)}</span>
                    {!t.done && (
                      <>
                        <button
                          type="button"
                          aria-label={t.pausedLeft === null ? `Pausar ${t.label}` : `Continuar ${t.label}`}
                          onClick={() => save(timers.map((x) => (x.id !== t.id ? x : x.pausedLeft === null ? { ...x, pausedLeft: secs } : { ...x, endsAt: Date.now() + (x.pausedLeft ?? 0) * 1000, pausedLeft: null })))}
                          className={buttonClasses("ghost", "icon-sm")}
                        >
                          {t.pausedLeft === null ? <Pause className="size-4" /> : <Play className="size-4" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Mais 1 minuto em ${t.label}`}
                          onClick={() => save(timers.map((x) => (x.id !== t.id ? x : x.pausedLeft !== null ? { ...x, pausedLeft: x.pausedLeft + 60 } : { ...x, endsAt: x.endsAt + 60_000 })))}
                          className={buttonClasses("ghost", "sm", "px-2")}
                        >
                          +1
                        </button>
                      </>
                    )}
                    <button type="button" aria-label={`Remover ${t.label}`} onClick={() => save(timers.filter((x) => x.id !== t.id))} className={buttonClasses("ghost", "icon-sm")}>
                      <X className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} className={buttonClasses("secondary", "lg", "min-w-0 flex-1 px-3")}>
              <ChevronLeft className="size-5" /> Anterior
            </button>
            {step < steps.length - 1 ? (
              <button type="button" onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))} className={buttonClasses("primary", "lg", "min-w-0 flex-1 px-3")}>
                Próximo <ChevronRight className="size-5" />
              </button>
            ) : (
              <button type="button" onClick={() => setFinished(true)} className={buttonClasses("primary", "lg", "min-w-0 flex-1 px-3")}>
                <Check className="size-5" /> Concluir
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
