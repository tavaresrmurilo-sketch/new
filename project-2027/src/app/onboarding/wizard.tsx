"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type ChangeEvent } from "react";
import { FoodPicker } from "@/components/features/food-picker";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, ChipGroup, Field, Input, Segmented, Textarea, Toggle } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { COMMON_DISLIKES, COMMON_LIKES } from "@/lib/nutrition/food-options";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import {
  ACTIVITIES,
  ADULT_AGE,
  ageGroupOf,
  ageOn,
  defaultHydrationGoal,
  goalsForAge,
  LEVELS,
  MAX_GOALS,
  PLACES,
  sleepRange,
  starterHabits,
} from "@/lib/profile-options";
import { templateSetFor } from "@/lib/training/templates";
import { completeOnboarding } from "./actions";

/** Texto salvo "a, b, c" → lista para o seletor de alimentos. */
const listFrom = (value: string | undefined) => (value ?? "").split(",").map((v) => v.trim()).filter(Boolean);

const noSubscribe = () => () => {};
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const STEPS = ["Você", "Atividade", "Rotina", "Alimentação", "Pronto"];
const WEEKDAYS = [
  { value: "1", label: "Seg" },
  { value: "2", label: "Ter" },
  { value: "3", label: "Qua" },
  { value: "4", label: "Qui" },
  { value: "5", label: "Sex" },
  { value: "6", label: "Sáb" },
  { value: "0", label: "Dom" },
];

export type OnboardingAccount = {
  name: string;
  birthDate: string | null;
  needsConsents: boolean;
  guardianConsented: boolean;
};

/** Valores já salvos (contas anteriores ao cadastro público que estão completando o perfil). */
export type OnboardingDefaults = {
  goals: string[];
  experienceLevel: string;
  trainingPlace: string;
  activities: string[];
  limitations: string;
  gymDays: string[];
  gymTime: string;
  gymDurationMin: number;
  wakeTime: string;
  sleepTime: string;
  dietaryPattern: string;
  allergies: string[];
  dislikes: string;
  likes: string;
  hydrationGoalMl: number;
};

export function OnboardingWizard({ account, defaults }: { account: OnboardingAccount; defaults?: OnboardingDefaults }) {
  const [step, setStep] = useState(0);
  const timezone = useSyncExternalStore(noSubscribe, deviceTimezone, () => "");
  const today = useSyncExternalStore(noSubscribe, deviceToday, () => "");
  const [birthDate, setBirthDate] = useState(account.birthDate ?? "");
  const [goals, setGoals] = useState<string[]>(defaults?.goals ?? []);
  const [place, setPlace] = useState(defaults?.trainingPlace ?? "academia");
  const [level, setLevel] = useState(defaults?.experienceLevel ?? "iniciante");

  const age = today ? ageOn(birthDate, today) : null;
  const group = ageGroupOf(age);
  const minor = age !== null && age < ADULT_AGE;
  const goalOptions = goalsForAge(age);
  const sleep = sleepRange(group);
  const set = templateSetFor(place, level);
  const habits = starterHabits(goals);

  // Acompanha as escolhas que mudam os textos das etapas seguintes (sem controlar o formulário inteiro).
  function onFormChange(event: ChangeEvent<HTMLDivElement>) {
    const target = event.target as unknown as HTMLInputElement;
    if (target.name === "trainingPlace") setPlace(target.value);
    if (target.name === "experienceLevel") setLevel(target.value);
    if (target.name === "goals") {
      const checked = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="goals"]:checked')).map((i) => i.value);
      setGoals(checked);
    }
  }

  function next() {
    const container = document.querySelector<HTMLDivElement>(`[data-onboarding-step="${step}"]`);
    if (container) {
      const fields = Array.from(container.querySelectorAll<HTMLInputElement>("input, select, textarea"));
      const invalid = fields.find((f) => !f.checkValidity());
      if (invalid) {
        invalid.reportValidity();
        return;
      }
      if (step === 0) {
        const chosen = container.querySelectorAll('input[name="goals"]:checked').length;
        if (chosen === 0) return window.alert("Escolha pelo menos um objetivo.");
        if (chosen > MAX_GOALS) return window.alert(`Escolha no máximo ${MAX_GOALS} objetivos para começar com foco.`);
      }
      if (step === 1 && !container.querySelector('input[name="gymDays"]:checked')) {
        return window.alert("Escolha pelo menos um dia de treino.");
      }
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <ActionForm action={completeOnboarding}>
      <input type="hidden" name="timezone" value={timezone} />
      <div onChange={onFormChange}>
        <div className="mb-8">
          <div className="flex gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s} className={cn("h-1 flex-1 rounded-full transition-colors duration-500", i <= step ? "bg-accent" : "bg-surface-3")} />
            ))}
          </div>
          <p className="label-caps mt-4">
            Etapa {step + 1} de {STEPS.length} · {STEPS[step]}
          </p>
        </div>

        <Step
          index={0}
          step={step}
          title={defaults ? "Atualize seu perfil" : "Sobre você"}
          subtitle={
            defaults
              ? "O PROJECT 2027 agora é aberto a todos e personaliza tudo pelos seus objetivos. Confirme seus dados — sua rotina e seu histórico continuam salvos."
              : "Seus objetivos personalizam o painel, os treinos, as receitas e os lembretes."
          }
        >
          <Field label="Nome" htmlFor="name">
            <Input id="name" name="name" defaultValue={account.name} required minLength={2} maxLength={60} autoComplete="given-name" />
          </Field>
          {!account.birthDate && (
            <Field label="Data de nascimento" htmlFor="birthDate" hint="Usada para adaptar as recomendações à sua idade.">
              <Input
                id="birthDate"
                name="birthDate"
                type="date"
                required
                min="1900-01-01"
                max={today || undefined}
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
              />
            </Field>
          )}
          <Field label={`Seus objetivos (até ${MAX_GOALS})`} hint={minor ? "Para menores de 18 anos, o foco é saúde, energia e bons hábitos — sem metas de peso." : undefined}>
            <ChipGroup name="goals" options={goalOptions} size="sm" defaultValue={defaults?.goals} />
          </Field>
          <Field label="Experiência com atividade física">
            <div className="grid gap-2">
              {LEVELS.map((l) => (
                <label key={l.value} className="cursor-pointer">
                  <input type="radio" name="experienceLevel" value={l.value} defaultChecked={l.value === (defaults?.experienceLevel ?? "iniciante")} className="peer sr-only" required />
                  <span className="flex min-h-14 flex-col justify-center rounded-2xl border border-line bg-surface-2 px-4 py-2.5 transition-colors peer-checked:border-accent-line peer-checked:bg-accent-soft peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                    <span className="text-[15px] font-semibold text-fg">{l.label}</span>
                    <span className="text-xs text-muted">{l.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </Field>
        </Step>

        <Step index={1} step={step} title="Atividade física" subtitle="Onde, quando e como você gosta de se movimentar. Tudo pode ser ajustado depois.">
          <Field label="Onde você vai treinar">
            <ChipGroup name="trainingPlace" type="radio" options={PLACES} defaultValue={[defaults?.trainingPlace ?? "academia"]} />
          </Field>
          <Field label="Atividades de que você gosta (opcional)">
            <ChipGroup name="activities" size="sm" options={ACTIVITIES} defaultValue={defaults?.activities} />
          </Field>
          <Field label="Dias de treino" hint="Os outros dias ficam para descanso e recuperação.">
            <ChipGroup name="gymDays" options={WEEKDAYS} defaultValue={defaults?.gymDays ?? ["1", "3", "5"]} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Horário do treino" htmlFor="gymTime">
              <Input id="gymTime" name="gymTime" type="time" defaultValue={defaults?.gymTime ?? "18:00"} required />
            </Field>
            <Field label="Duração (min)" htmlFor="gymDurationMin">
              <Input id="gymDurationMin" name="gymDurationMin" type="number" inputMode="numeric" min={10} max={240} defaultValue={defaults?.gymDurationMin ?? 50} required />
            </Field>
          </div>
          <Field
            label="Limitações ou cuidados (opcional)"
            htmlFor="limitations"
            hint="Ex.: dor no joelho, pressão alta, gestação. Com qualquer condição de saúde, converse com um profissional antes de começar."
          >
            <Textarea id="limitations" name="limitations" rows={2} maxLength={300} defaultValue={defaults?.limitations} />
          </Field>
        </Step>

        <Step index={2} step={step} title="Sua rotina" subtitle="Horários base para os lembretes de água, refeições, treino, alongamento e sono.">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Acordar" htmlFor="wakeTime">
              <Input id="wakeTime" name="wakeTime" type="time" defaultValue={defaults?.wakeTime ?? "07:00"} required />
            </Field>
            <Field label="Dormir" htmlFor="sleepTime">
              <Input id="sleepTime" name="sleepTime" type="time" defaultValue={defaults?.sleepTime ?? "23:00"} required />
            </Field>
          </div>
          <p className="-mt-1 text-xs leading-relaxed text-dim">Referência de sono para a sua idade: {sleep.text}.</p>
        </Step>

        <Step index={3} step={step} title="Alimentação" subtitle="Sugestões com comida de verdade, variada e prática — sem dietas restritivas.">
          <Field label="Padrão alimentar">
            <Segmented
              name="dietaryPattern"
              defaultValue={defaults?.dietaryPattern ?? "onivoro"}
              options={Object.entries(DIET_LABEL).map(([value, label]) => ({ value, label: label.split(" (")[0] }))}
            />
          </Field>
          <Field label="Alergias ou intolerâncias" hint="Receitas com esses itens não serão sugeridas.">
            <ChipGroup name="allergies" size="sm" options={Object.entries(ALLERGEN_LABEL).map(([value, label]) => ({ value, label }))} defaultValue={defaults?.allergies} />
          </Field>
          <Field label="Alimentos que você não come ou não gosta" hint="Toque para marcar. Receitas com eles ficam fora das sugestões.">
            <FoodPicker name="dislikes" label="Alimentos que você não come ou não gosta" options={COMMON_DISLIKES} defaultValue={listFrom(defaults?.dislikes)} />
          </Field>
          <Field label="Alimentos favoritos" hint="Ganham prioridade nas sugestões.">
            <FoodPicker name="likes" label="Alimentos favoritos" options={COMMON_LIKES} defaultValue={listFrom(defaults?.likes)} />
          </Field>
        </Step>

        <Step index={4} step={step} title="Tudo pronto" subtitle="Últimos detalhes para o app já começar útil.">
          <div className="divide-y divide-line rounded-3xl border border-line bg-surface px-4">
            <Toggle
              name="importTemplates"
              label="Usar um treino pronto (opcional)"
              description={`Tem a ficha da academia ou do personal? Deixe desligado e cadastre ou importe a sua em Treino › Fichas. Treino pronto: ${set.name} — ${set.description}`}
            />
            <Toggle
              name="createHabits"
              defaultChecked
              label="Criar hábitos iniciais"
              description={`${habits.map((h) => h.name).join(", ")}. Edite quando quiser.`}
            />
          </div>
          <Field label="Meta diária de água (ml)" htmlFor="hydrationGoalMl" hint="Referência ajustável. Em dias quentes ou de treino, beba mais.">
            <Input
              key={group ?? "sem-idade"}
              id="hydrationGoalMl"
              name="hydrationGoalMl"
              type="number"
              inputMode="numeric"
              min={1000}
              max={4000}
              step={100}
              defaultValue={defaults?.hydrationGoalMl ?? defaultHydrationGoal(group)}
              required
            />
          </Field>
          {(account.needsConsents || (minor && !account.guardianConsented)) && (
            <div className="space-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
              {account.needsConsents && (
                <>
                  <Checkbox
                    id="acceptTerms"
                    name="acceptTerms"
                    required
                    label={
                      <>
                        Li e aceito os{" "}
                        <Link href="/termos" target="_blank" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                          Termos de Uso
                        </Link>{" "}
                        e a{" "}
                        <Link href="/privacidade" target="_blank" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                          Política de Privacidade
                        </Link>
                        .
                      </>
                    }
                  />
                  <Checkbox id="healthConsent" name="healthConsent" required label="Autorizo o uso dos meus dados de saúde só para personalizar o app." />
                </>
              )}
              {minor && !account.guardianConsented && (
                <Checkbox
                  id="guardianConsent"
                  name="guardianConsent"
                  required
                  label="Tenho menos de 18 anos e meu responsável legal está ciente e de acordo com o uso do app."
                />
              )}
            </div>
          )}
          <p className="rounded-2xl border border-line bg-surface-2 p-4 text-xs leading-relaxed text-muted">
            O PROJECT 2027 organiza sua rotina e acompanha sua evolução. Ele não substitui a orientação de médicos, nutricionistas ou
            profissionais de educação física. Em caso de dor, sintomas ou condição de saúde, procure um profissional.
          </p>
        </Step>
      </div>

      <div className="mt-10 flex items-center justify-between gap-3">
        {step > 0 ? (
          <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))}>
            <ArrowLeft className="size-4" /> Voltar
          </Button>
        ) : (
          <span />
        )}
        {step < STEPS.length - 1 ? (
          <Button onClick={next} size="lg">
            Continuar <ArrowRight className="size-4" />
          </Button>
        ) : (
          <SubmitButton size="lg">Começar</SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}

function Step({ index, step, title, subtitle, children }: { index: number; step: number; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div data-onboarding-step={index} hidden={index !== step} className="animate-[stepIn_0.45s_var(--ease-out-expo)]">
      <h1 className="num text-[38px] font-bold uppercase leading-none tracking-tight">{title}</h1>
      <p className="mt-3 text-base leading-relaxed text-muted">{subtitle}</p>
      <div className="mt-8 space-y-5">{children}</div>
    </div>
  );
}
