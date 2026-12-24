"use client";

import { ArrowLeft, ArrowRight, Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type ChangeEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { BirthDateField } from "@/components/features/birth-date-field";
import { FoodPicker } from "@/components/features/food-picker";
import { GoalPicker } from "@/components/features/goal-picker";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Checkbox, ChipGroup, Field, Input, Segmented, Textarea, Toggle } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { waterGoalRange } from "@/lib/hydration";
import { COMMON_DISLIKES, COMMON_LIKES } from "@/lib/nutrition/food-options";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { summarizeAnswers, type SummaryLine } from "@/lib/onboarding-summary";
import {
  ACTIVITIES,
  ADULT_AGE,
  ageGroupOf,
  ageOn,
  defaultHydrationGoal,
  goalsForAge,
  LEVELS,
  MAX_GOALS,
  MIN_AGE,
  PLACES,
  sleepRange,
  starterHabits,
} from "@/lib/profile-options";
import { templateSetFor } from "@/lib/training/templates";
import { completeOnboarding, saveOnboardingProgress } from "./actions";

/** Texto salvo "a, b, c" → lista para o seletor de alimentos. */
const listFrom = (value: string | undefined) => (value ?? "").split(",").map((v) => v.trim()).filter(Boolean);

const noSubscribe = () => () => {};
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** As respostas em um texto só, para saber se algo mudou (o fuso vem do aparelho, não da pessoa). */
function fingerprint(data: FormData): string {
  return JSON.stringify([...data.entries()].filter(([name]) => name !== "timezone"));
}

const STEPS = ["Você", "Atividade", "Rotina", "Alimentação", "Pronto"];
const LAST = STEPS.length - 1;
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

/**
 * Passo a passo opcional. Cada "Continuar" já guarda as respostas: quem é interrompido no meio não
 * perde nada, e quem quiser parar antes do fim usa "Salvar e sair".
 */
export function OnboardingWizard({
  account,
  defaults,
  hasPlans,
  hasHabits,
}: {
  account: OnboardingAccount;
  defaults?: OnboardingDefaults;
  /** Já tem ficha ou hábitos: o app não oferece criar o que não criaria. */
  hasPlans: boolean;
  hasHabits: boolean;
}) {
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const timezone = useSyncExternalStore(noSubscribe, deviceTimezone, () => "");
  const today = useSyncExternalStore(noSubscribe, deviceToday, () => "");
  const [birthDate, setBirthDate] = useState(account.birthDate ?? "");
  const [goals, setGoals] = useState<string[]>(defaults?.goals ?? []);
  const [place, setPlace] = useState(defaults?.trainingPlace ?? "academia");
  const [level, setLevel] = useState(defaults?.experienceLevel ?? "iniciante");
  const [trainingDays, setTrainingDays] = useState((defaults?.gymDays ?? ["1", "3", "5"]).length);
  const [summary, setSummary] = useState<SummaryLine[]>([]);
  const [saved, setSaved] = useState(false);
  const [saving, startSaving] = useTransition();
  const [leaving, startLeaving] = useTransition();
  const root = useRef<HTMLDivElement>(null);
  /** Respostas da última vez que guardou (ou as que vieram do servidor): só muda, salva. */
  const last = useRef<string | null>(null);

  const age = today ? ageOn(birthDate, today) : null;
  const group = ageGroupOf(age);
  const minor = age !== null && age < ADULT_AGE;
  const goalOptions = goalsForAge(age);
  const sleep = sleepRange(group);
  const water = waterGoalRange(age);
  const set = templateSetFor(place, level);
  const habits = starterHabits(goals);
  const needsGuardian = minor && !account.guardianConsented;
  // Sem data de nascimento, aceites ou a ciência do responsável, nada é guardado antes do fim.
  const canSave = Boolean(account.birthDate) && !account.needsConsents && !needsGuardian;

  const form = () => root.current?.closest("form") ?? null;
  const panel = (index: number) => root.current?.querySelector<HTMLDivElement>(`[data-onboarding-step="${index}"]`) ?? null;

  useEffect(() => {
    const element = root.current?.closest("form");
    if (element) last.current = fingerprint(new FormData(element));
  }, []);

  // Leitores de tela e teclado seguem para o título da etapa nova.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    root.current?.querySelector<HTMLHeadingElement>(`[data-onboarding-step="${step}"] h1`)?.focus({ preventScroll: true });
  }, [step]);

  // Acompanha as escolhas que mudam os textos das etapas seguintes (sem controlar o formulário inteiro).
  function onFormChange(event: ChangeEvent<HTMLDivElement>) {
    const target = event.target as unknown as HTMLInputElement;
    const checked = (name: string) => Array.from(root.current?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`) ?? []).map((i) => i.value);
    if (target.name === "trainingPlace") setPlace(target.value);
    if (target.name === "experienceLevel") setLevel(target.value);
    if (target.name === "goals") setGoals(checked("goals"));
    if (target.name === "gymDays") {
      const days = checked("gymDays").length;
      setTrainingDays(days);
      // Sem dias, horário e duração somem da tela: um valor inválido ali travaria o "Continuar".
      if (days === 0) {
        for (const input of root.current?.querySelectorAll<HTMLInputElement>("#gymTime, #gymDurationMin") ?? []) {
          if (!input.checkValidity()) input.value = input.defaultValue;
        }
      }
    }
  }

  function saveProgress() {
    const element = form();
    if (!canSave || !element) return;
    const answers = new FormData(element);
    const now = fingerprint(answers);
    if (now === last.current) return;
    const before = last.current;
    last.current = now;
    startSaving(async () => {
      // Sem rede ou recusado: a próxima etapa (ou o final) manda tudo de novo.
      const result = await saveOnboardingProgress(answers).catch(() => null);
      if (result?.ok) setSaved(true);
      else last.current = before;
    });
  }

  function open(index: number) {
    if (index === step) return;
    if (index > step) {
      const invalid = Array.from(panel(step)?.querySelectorAll<HTMLInputElement>("input, select, textarea") ?? []).find((f) => !f.checkValidity());
      if (invalid) {
        invalid.reportValidity();
        return;
      }
      saveProgress();
    }
    const element = form();
    if (index === LAST && element) {
      const data = new FormData(element);
      const text = (name: string) => String(data.get(name) ?? "");
      const all = (name: string) => data.getAll(name).map(String);
      setSummary(
        summarizeAnswers({
          goals: all("goals"),
          experienceLevel: text("experienceLevel"),
          trainingPlace: text("trainingPlace"),
          activities: all("activities"),
          limitations: text("limitations"),
          gymDays: all("gymDays"),
          gymTime: text("gymTime"),
          gymDurationMin: text("gymDurationMin"),
          wakeTime: text("wakeTime"),
          sleepTime: text("sleepTime"),
          dietaryPattern: text("dietaryPattern"),
          allergies: all("allergies"),
          dislikes: text("dislikes"),
          likes: text("likes"),
        }),
      );
    }
    setStep(index);
    setReached((r) => Math.max(r, index));
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function leave() {
    const element = form();
    if (!element) return;
    const answers = new FormData(element);
    answers.set("sair", "1");
    startLeaving(async () => {
      const result = await saveOnboardingProgress(answers);
      if (result && !result.ok) toast.error(result.error);
    });
  }

  // "Ir"/Enter no teclado avança uma etapa em vez de não fazer nada.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" || event.defaultPrevented || step === LAST) return;
    if (!(event.target instanceof HTMLInputElement) || event.target.type === "checkbox" || event.target.type === "radio") return;
    event.preventDefault();
    open(step + 1);
  }

  return (
    <ActionForm action={completeOnboarding}>
      <input type="hidden" name="timezone" value={timezone} />
      <div ref={root} onChange={onFormChange} onKeyDown={onKeyDown}>
        <div className="mb-7">
          <ol className="flex gap-1.5" aria-label="Etapas">
            {STEPS.map((s, i) => (
              <li key={s} className="flex-1">
                <button
                  type="button"
                  disabled={i > reached || i === step}
                  onClick={() => open(i)}
                  aria-label={`Etapa ${i + 1}: ${s}`}
                  aria-current={i === step ? "step" : undefined}
                  className="flex h-11 w-full items-center rounded-lg"
                >
                  <span className={cn("h-1 w-full rounded-full transition-colors duration-500", i <= step ? "bg-accent" : i <= reached ? "bg-accent/35" : "bg-surface-3")} />
                </button>
              </li>
            ))}
          </ol>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p className="label-caps">
              Etapa {step + 1} de {STEPS.length} · {STEPS[step]}
            </p>
            {step === 0 || !canSave ? (
              <Link href="/hoje" className="-mr-3 inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-muted hover:text-fg">
                Agora não
              </Link>
            ) : (
              <Button variant="ghost" size="sm" onClick={leave} disabled={leaving} className="-mr-3">
                {leaving ? "Salvando…" : "Salvar e sair"}
              </Button>
            )}
          </div>
          <p role="status" className="sr-only">
            {saved && !saving ? "Respostas salvas." : ""}
          </p>
        </div>

        <Step index={0} step={step} title="Sobre você" subtitle="O que você busca muda o painel, as receitas e as dicas. Tudo aqui é opcional e pode ser mudado depois.">
          <Field label="Como quer ser chamado" htmlFor="name">
            <Input id="name" name="name" defaultValue={account.name} required minLength={2} maxLength={60} autoComplete="given-name" enterKeyHint="next" />
          </Field>
          {!account.birthDate && (
            <BirthDateField hint="Usada para adaptar as recomendações à sua idade." minAge={MIN_AGE} tooYoung={`O PROJECT 2027 é para pessoas a partir de ${MIN_AGE} anos.`} onChange={setBirthDate} />
          )}
          <Field label={`Seus objetivos (até ${MAX_GOALS})`} hint={minor ? "Para menores de 18 anos, o foco é saúde, energia e bons hábitos — sem metas de peso." : undefined}>
            <GoalPicker options={goalOptions} defaultValue={defaults?.goals} />
          </Field>
          <Field label="Experiência com atividade física">
            <div className="grid gap-2">
              {LEVELS.map((l) => (
                <label key={l.value} className="cursor-pointer">
                  <input type="radio" name="experienceLevel" value={l.value} defaultChecked={l.value === (defaults?.experienceLevel ?? "iniciante")} className="peer sr-only" required />
                  <span className="flex min-h-14 flex-col justify-center rounded-2xl border border-line bg-surface-2 px-4 py-2.5 transition-colors peer-checked:border-accent-line peer-checked:bg-accent-soft peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                    <span className="text-[15px] font-semibold text-fg">{l.label}</span>
                    <span className="text-xs text-muted">{l.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </Field>
        </Step>

        <Step index={1} step={step} title="Atividade física" subtitle="Onde e como você gosta de se movimentar.">
          <Field label="Onde você vai treinar">
            <ChipGroup name="trainingPlace" type="radio" options={PLACES} defaultValue={[defaults?.trainingPlace ?? "academia"]} />
          </Field>
          <Field label="Atividades de que você gosta (opcional)">
            <ChipGroup name="activities" size="sm" options={ACTIVITIES} defaultValue={defaults?.activities} />
          </Field>
          <Field
            label="Limitações ou cuidados (opcional)"
            htmlFor="limitations"
            hint="Ex.: dor no joelho, pressão alta, gestação. Com qualquer condição de saúde, converse com um profissional antes de começar."
          >
            <Textarea id="limitations" name="limitations" rows={2} maxLength={300} defaultValue={defaults?.limitations} />
          </Field>
        </Step>

        <Step index={2} step={step} title="Sua rotina" subtitle="Os lembretes de treino, água, refeições e sono seguem estes horários.">
          <Field label="Dias de treino (opcional)" hint={trainingDays === 0 ? "Sem dias marcados, o app não lembra de treinar. Dá para escolher depois." : "Os outros dias ficam para descanso."}>
            <ChipGroup name="gymDays" week options={WEEKDAYS} defaultValue={defaults?.gymDays ?? ["1", "3", "5"]} />
          </Field>
          <div className="grid grid-cols-2 gap-4" hidden={trainingDays === 0}>
            <Field label="Horário do treino" htmlFor="gymTime">
              <Input id="gymTime" name="gymTime" type="time" defaultValue={defaults?.gymTime ?? "18:00"} required />
            </Field>
            <Field label="Duração (min)" htmlFor="gymDurationMin">
              <Input id="gymDurationMin" name="gymDurationMin" type="number" inputMode="numeric" min={10} max={240} defaultValue={defaults?.gymDurationMin ?? 50} required />
            </Field>
          </div>
          <div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Acordar" htmlFor="wakeTime">
                <Input id="wakeTime" name="wakeTime" type="time" defaultValue={defaults?.wakeTime ?? "07:00"} required />
              </Field>
              <Field label="Dormir" htmlFor="sleepTime">
                <Input id="sleepTime" name="sleepTime" type="time" defaultValue={defaults?.sleepTime ?? "23:00"} required />
              </Field>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-dim">Referência de sono para a sua idade: {sleep.text}.</p>
          </div>
        </Step>

        <Step index={3} step={step} title="Alimentação" subtitle="Para sugerir comida de verdade que combina com você — sem dietas restritivas.">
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

        <Step index={LAST} step={step} title="Tudo pronto" subtitle="Confira as suas respostas. Toque em uma linha para mudar.">
          <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface" aria-label="Suas respostas">
            {summary.map((line) => (
              <li key={line.label}>
                <button type="button" onClick={() => open(line.step)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted">{line.label}</span>
                    <span className="mt-0.5 block text-[15px] font-medium leading-snug text-fg">{line.text}</span>
                  </span>
                  <span className="sr-only">Mudar</span>
                  <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {(!hasPlans || !hasHabits) && (
            <div className="divide-y divide-line rounded-3xl border border-line bg-surface px-4">
              {!hasPlans && (
                <Toggle
                  name="importTemplates"
                  label="Usar um treino pronto (opcional)"
                  description={`${set.name} — ${set.description} Já tem a ficha da academia ou do personal? Deixe desligado e importe a sua depois.`}
                />
              )}
              {!hasHabits && <Toggle name="createHabits" defaultChecked label="Criar hábitos iniciais" description={`${habits.map((h) => h.name).join(", ")}. Edite quando quiser.`} />}
            </div>
          )}
          <Field label="Meta diária de água (ml)" htmlFor="hydrationGoalMl" hint="Referência ajustável. Em dias quentes ou de treino, beba mais.">
            <Input
              key={group ?? "sem-idade"}
              id="hydrationGoalMl"
              name="hydrationGoalMl"
              type="number"
              inputMode="numeric"
              min={water.min}
              max={water.max}
              step={100}
              defaultValue={defaults?.hydrationGoalMl ?? defaultHydrationGoal(group)}
              required
            />
          </Field>
          {(account.needsConsents || needsGuardian) && (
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
              {needsGuardian && (
                <Checkbox id="guardianConsent" name="guardianConsent" required label="Tenho menos de 18 anos e meu responsável legal está ciente e de acordo com o uso do app." />
              )}
            </div>
          )}
          <p className="text-xs leading-relaxed text-dim">
            O PROJECT 2027 organiza sua rotina e acompanha sua evolução. Ele não substitui a orientação de médicos, nutricionistas ou profissionais de educação física. Em caso de dor, sintomas ou
            condição de saúde, procure um profissional.
          </p>
        </Step>
      </div>

      {/* Sempre à mão: nas etapas longas, não é preciso rolar até o fim para continuar. */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-10 border-t border-line bg-bg/90 px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-8 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => open(step - 1)}>
              <ArrowLeft className="size-4" /> Voltar
            </Button>
          ) : (
            <span />
          )}
          <span role="status" className="inline-flex items-center gap-1 text-xs text-dim">
            {saved && !saving && step > 0 && step < LAST && (
              <>
                <Check className="size-3.5 text-ok" aria-hidden /> Salvo
              </>
            )}
          </span>
          {step < LAST ? (
            <Button onClick={() => open(step + 1)} size="lg">
              Continuar <ArrowRight className="size-4" />
            </Button>
          ) : (
            <SubmitButton size="lg">Começar</SubmitButton>
          )}
        </div>
      </div>
    </ActionForm>
  );
}

function Step({ index, step, title, subtitle, children }: { index: number; step: number; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div data-onboarding-step={index} hidden={index !== step} className="animate-[stepIn_0.45s_var(--ease-out-expo)]">
      <h1 tabIndex={-1} className="num text-[38px] font-bold uppercase leading-none tracking-tight outline-none">
        {title}
      </h1>
      <p className="mt-3 text-base leading-relaxed text-muted">{subtitle}</p>
      <div className="mt-8 space-y-6">{children}</div>
    </div>
  );
}
