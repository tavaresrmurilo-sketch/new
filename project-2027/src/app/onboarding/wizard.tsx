"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { ChipGroup, Field, Input, Segmented, Textarea, Toggle } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { DEFAULT_PREP_START, DIVE_EVENTS } from "@/lib/profile-defaults";
import { completeOnboarding } from "./actions";

const STEPS = ["Você", "Preparação", "Rotina", "Alimentação", "Pronto"];
const WEEKDAYS = [
  { value: "1", label: "Seg" },
  { value: "2", label: "Ter" },
  { value: "3", label: "Qua" },
  { value: "4", label: "Qui" },
  { value: "5", label: "Sex" },
  { value: "6", label: "Sáb" },
  { value: "0", label: "Dom" },
];

export function OnboardingWizard({ defaultName }: { defaultName: string }) {
  const [step, setStep] = useState(0);
  const [timezone, setTimezone] = useState("");
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
  }, []);

  function next() {
    const container = stepRefs.current[step];
    if (container) {
      const fields = Array.from(container.querySelectorAll<HTMLInputElement>("input, select, textarea"));
      const invalid = fields.find((f) => !f.checkValidity());
      if (invalid) {
        invalid.reportValidity();
        return;
      }
      if (step === 2 && !container.querySelector('input[name="gymDays"]:checked')) {
        window.alert("Escolha pelo menos um dia de academia.");
        return;
      }
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <ActionForm action={completeOnboarding}>
      <input type="hidden" name="timezone" value={timezone} />
      <div className="mb-8">
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span
              key={s}
              className={cn("h-1 flex-1 rounded-full transition-colors duration-500", i <= step ? "bg-accent" : "bg-surface-3")}
            />
          ))}
        </div>
        <p className="label-caps mt-4">
          Etapa {step + 1} de {STEPS.length} · {STEPS[step]}
        </p>
      </div>

      <Step index={0} step={step} refs={stepRefs} title="Quem é o atleta" subtitle="Isso personaliza a saudação, o painel e o assistente.">
        <Field label="Nome" htmlFor="name">
          <Input id="name" name="name" defaultValue={defaultName} required minLength={2} maxLength={60} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Clube (opcional)" htmlFor="club">
            <Input id="club" name="club" maxLength={80} />
          </Field>
          <Field label="Técnico (opcional)" htmlFor="coachName">
            <Input id="coachName" name="coachName" maxLength={80} />
          </Field>
        </div>
        <Field label="Provas que você salta">
          <ChipGroup name="diveEvents" options={DIVE_EVENTS.map((e) => ({ value: e.value, label: e.label }))} />
        </Field>
      </Step>

      <Step
        index={1}
        step={step}
        refs={stepRefs}
        title="Linha do tempo"
        subtitle="A contagem regressiva do painel usa a data de retorno. Se ainda não souber, defina depois em Ajustes."
      >
        <Field label="Início da preparação" htmlFor="prepStartDate">
          <Input id="prepStartDate" name="prepStartDate" type="date" defaultValue={DEFAULT_PREP_START} required />
        </Field>
        <Field label="Retorno aos treinos na piscina (opcional)" htmlFor="returnDate">
          <Input id="returnDate" name="returnDate" type="date" min="2026-12-05" />
        </Field>
        <Field label="Nome do marco" htmlFor="returnLabel" hint="Aparece na contagem regressiva.">
          <Input id="returnLabel" name="returnLabel" defaultValue="Retorno aos treinos na piscina" maxLength={80} />
        </Field>
      </Step>

      <Step
        index={2}
        step={step}
        refs={stepRefs}
        title="Sua rotina"
        subtitle="Horários base para lembretes, refeições e sugestões do dia. Tudo pode ser ajustado depois."
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="Acordar" htmlFor="wakeTime">
            <Input id="wakeTime" name="wakeTime" type="time" defaultValue="07:00" required />
          </Field>
          <Field label="Dormir" htmlFor="sleepTime">
            <Input id="sleepTime" name="sleepTime" type="time" defaultValue="22:30" required />
          </Field>
        </div>
        <p className="-mt-1 text-xs leading-relaxed text-dim">
          Referência para adolescentes de 13 a 18 anos: 8 a 10 horas de sono por noite (Academia Americana de Medicina do
          Sono).
        </p>
        <Field label="Dias de academia">
          <ChipGroup name="gymDays" options={WEEKDAYS} defaultValue={["1", "3", "5"]} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Horário da academia" htmlFor="gymTime">
            <Input id="gymTime" name="gymTime" type="time" defaultValue="16:00" required />
          </Field>
          <Field label="Duração (min)" htmlFor="gymDurationMin">
            <Input id="gymDurationMin" name="gymDurationMin" type="number" inputMode="numeric" min={20} max={240} defaultValue={75} required />
          </Field>
        </div>
      </Step>

      <Step
        index={3}
        step={step}
        refs={stepRefs}
        title="Alimentação"
        subtitle="As sugestões priorizam comida suficiente, variada e prática para quem treina e está em crescimento."
      >
        <Field label="Padrão alimentar">
          <Segmented
            name="dietaryPattern"
            defaultValue="onivoro"
            options={Object.entries(DIET_LABEL).map(([value, label]) => ({ value, label }))}
          />
        </Field>
        <Field label="Alergias ou intolerâncias" hint="Receitas com esses itens não serão sugeridas.">
          <ChipGroup name="allergies" size="sm" options={Object.entries(ALLERGEN_LABEL).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label="Alimentos que você não gosta" htmlFor="dislikes" hint="Separe por vírgula. Ex.: beterraba, berinjela">
          <Textarea id="dislikes" name="dislikes" rows={2} maxLength={600} />
        </Field>
        <Field label="Alimentos favoritos" htmlFor="likes" hint="Ganham prioridade nas sugestões.">
          <Textarea id="likes" name="likes" rows={2} maxLength={600} />
        </Field>
      </Step>

      <Step index={4} step={step} refs={stepRefs} title="Tudo pronto" subtitle="Últimos detalhes para o app já começar útil.">
        <div className="divide-y divide-line rounded-3xl border border-line bg-surface px-4">
          <Toggle
            name="importTemplates"
            defaultChecked
            label="Criar fichas de academia sugeridas"
            description="Três fichas (A, B e C) com foco em saltos ornamentais, sem cargas definidas — ajuste com seu instrutor."
          />
          <Toggle
            name="createHabits"
            defaultChecked
            label="Criar hábitos iniciais"
            description="Mobilidade, visualização dos saltos, horário de sono e café da manhã. Edite quando quiser."
          />
        </div>
        <Field label="Meta diária de água (ml)" htmlFor="hydrationGoalMl" hint="Valor de referência ajustável. Combine com seu nutricionista.">
          <Input id="hydrationGoalMl" name="hydrationGoalMl" type="number" inputMode="numeric" min={500} max={6000} step={100} defaultValue={2000} required />
        </Field>
        <p className="rounded-2xl border border-line bg-surface-2 p-4 text-xs leading-relaxed text-muted">
          O PROJECT 2027 organiza sua rotina e registra sua evolução. Ele não substitui o acompanhamento do seu técnico,
          instrutor, nutricionista ou médico. Em caso de dor, pare e procure um profissional.
        </p>
      </Step>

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
          <SubmitButton size="lg">Começar a preparação</SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}

function Step({
  index,
  step,
  refs,
  title,
  subtitle,
  children,
}: {
  index: number;
  step: number;
  refs: React.RefObject<Array<HTMLDivElement | null>>;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={(el) => {
        refs.current[index] = el;
      }}
      hidden={index !== step}
      className="animate-[stepIn_0.45s_var(--ease-out-expo)]"
    >
      <h1 className="num text-[38px] font-bold uppercase leading-none tracking-tight">{title}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">{subtitle}</p>
      <div className="mt-8 space-y-5">{children}</div>
    </div>
  );
}
