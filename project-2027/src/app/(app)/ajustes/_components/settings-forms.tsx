"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ChipGroup, Field, Input, Segmented, Select, Textarea, Toggle } from "@/components/ui/field";
import type { MealTimes, NotificationPrefs } from "@/lib/db/schema";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { DIVE_EVENTS } from "@/lib/profile-defaults";
import { changePassword, deleteAccount, updateAssistant, updateBasics, updateFood, updateGooglePrefs, updateNotificationPrefs, updatePreparation, updateRoutine } from "../actions";

const WEEKDAYS = [
  { value: "1", label: "Seg" },
  { value: "2", label: "Ter" },
  { value: "3", label: "Qua" },
  { value: "4", label: "Qui" },
  { value: "5", label: "Sex" },
  { value: "6", label: "Sáb" },
  { value: "0", label: "Dom" },
];

const BR_TIMEZONES = [
  { value: "America/Sao_Paulo", label: "Brasília (SP, RJ, MG, Sul, GO, DF, BA…)" },
  { value: "America/Fortaleza", label: "Fortaleza (CE, RN, PB, MA, PI)" },
  { value: "America/Recife", label: "Recife (PE)" },
  { value: "America/Belem", label: "Belém (PA, AP)" },
  { value: "America/Maceio", label: "Maceió (AL, SE)" },
  { value: "America/Araguaina", label: "Araguaína (TO)" },
  { value: "America/Cuiaba", label: "Cuiabá (MT)" },
  { value: "America/Campo_Grande", label: "Campo Grande (MS)" },
  { value: "America/Manaus", label: "Manaus (AM)" },
  { value: "America/Porto_Velho", label: "Porto Velho (RO)" },
  { value: "America/Boa_Vista", label: "Boa Vista (RR)" },
  { value: "America/Rio_Branco", label: "Rio Branco (AC)" },
  { value: "America/Noronha", label: "Fernando de Noronha" },
];

/** Rótulo curto do padrão alimentar para caber no controle segmentado. */
const dietShort = (label: string) => label.split(" (")[0];

export function BasicsForm({ defaults }: { defaults: { name: string; email: string; club: string | null; coachName: string | null; diveEvents: string[]; timezone: string } }) {
  const zones = BR_TIMEZONES.some((z) => z.value === defaults.timezone) ? BR_TIMEZONES : [{ value: defaults.timezone, label: defaults.timezone }, ...BR_TIMEZONES];
  return (
    <ActionForm action={updateBasics} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" htmlFor="s-name">
          <Input id="s-name" name="name" defaultValue={defaults.name} required minLength={2} maxLength={60} autoComplete="name" />
        </Field>
        <Field label="E-mail de acesso" htmlFor="s-email" hint="Usado só para entrar no app.">
          <Input id="s-email" value={defaults.email} readOnly disabled />
        </Field>
        <Field label="Clube (opcional)" htmlFor="s-club">
          <Input id="s-club" name="club" defaultValue={defaults.club ?? ""} maxLength={80} />
        </Field>
        <Field label="Técnico (opcional)" htmlFor="s-coach">
          <Input id="s-coach" name="coachName" defaultValue={defaults.coachName ?? ""} maxLength={80} />
        </Field>
      </div>
      <Field label="Provas que você disputa">
        <ChipGroup name="diveEvents" size="sm" options={[...DIVE_EVENTS]} defaultValue={defaults.diveEvents} />
      </Field>
      <Field label="Fuso horário" htmlFor="s-tz" hint="Lembretes, agenda e “hoje” seguem este fuso.">
        <Select id="s-tz" name="timezone" defaultValue={defaults.timezone}>
          {zones.map((z) => (
            <option key={z.value} value={z.value}>
              {z.label}
            </option>
          ))}
        </Select>
      </Field>
      <SubmitButton>Salvar perfil</SubmitButton>
    </ActionForm>
  );
}

export function PreparationForm({ defaults }: { defaults: { prepStartDate: string; returnDate: string | null; returnTime: string; returnLabel: string } }) {
  return (
    <ActionForm action={updatePreparation} className="space-y-4">
      <Field label="Nome da contagem regressiva" htmlFor="s-rlabel" hint="Aparece no painel Hoje.">
        <Input id="s-rlabel" name="returnLabel" defaultValue={defaults.returnLabel} required minLength={3} maxLength={80} />
      </Field>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Field label="Início da preparação" htmlFor="s-pstart">
          <Input id="s-pstart" name="prepStartDate" type="date" defaultValue={defaults.prepStartDate} required />
        </Field>
        <Field label="Data do retorno" htmlFor="s-rdate">
          <Input id="s-rdate" name="returnDate" type="date" defaultValue={defaults.returnDate ?? ""} />
        </Field>
        <Field label="Horário" htmlFor="s-rtime">
          <Input id="s-rtime" name="returnTime" type="time" defaultValue={defaults.returnTime} required />
        </Field>
      </div>
      <SubmitButton>Salvar preparação</SubmitButton>
    </ActionForm>
  );
}

export function RoutineForm({
  defaults,
}: {
  defaults: { wakeTime: string; sleepTime: string; gymDays: number[]; gymTime: string; gymDurationMin: number; mealTimes: MealTimes };
}) {
  return (
    <ActionForm action={updateRoutine} className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Acordar" htmlFor="s-wake">
          <Input id="s-wake" name="wakeTime" type="time" defaultValue={defaults.wakeTime} required />
        </Field>
        <Field label="Dormir" htmlFor="s-sleep">
          <Input id="s-sleep" name="sleepTime" type="time" defaultValue={defaults.sleepTime} required />
        </Field>
      </div>
      <Field label="Dias de academia">
        <ChipGroup name="gymDays" options={WEEKDAYS} defaultValue={defaults.gymDays.map(String)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Horário da academia" htmlFor="s-gymtime">
          <Input id="s-gymtime" name="gymTime" type="time" defaultValue={defaults.gymTime} required />
        </Field>
        <Field label="Duração (min)" htmlFor="s-gymdur">
          <Input id="s-gymdur" name="gymDurationMin" type="number" inputMode="numeric" min={20} max={240} defaultValue={defaults.gymDurationMin} required />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-fg">Horários das refeições</legend>
        <p className="mb-3 text-xs leading-relaxed text-dim">Pré e pós-treino aparecem apenas nos dias de academia. Desative as refeições que você não faz.</p>
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface-2">
          {MEAL_SLOTS.map((slot) => (
            <label key={slot} className="flex items-center gap-3 px-4 py-2.5">
              <input type="checkbox" name={`meal_${slot}_on`} defaultChecked={defaults.mealTimes[slot]?.enabled ?? true} className="size-5 shrink-0 accent-[var(--color-accent)]" />
              <span className="min-w-0 flex-1 text-sm text-fg">{SLOT_LABEL[slot]}</span>
              <input
                type="time"
                name={`meal_${slot}`}
                defaultValue={defaults.mealTimes[slot]?.time ?? "12:00"}
                required
                aria-label={`Horário: ${SLOT_LABEL[slot]}`}
                className="num h-10 w-28 rounded-xl border border-line bg-surface px-3 text-center text-[15px] text-fg focus:border-accent focus:outline-none"
              />
            </label>
          ))}
        </div>
      </fieldset>
      <SubmitButton>Salvar rotina</SubmitButton>
    </ActionForm>
  );
}

export function FoodForm({
  defaults,
}: {
  defaults: { dietaryPattern: string; allergies: string[]; dislikes: string[]; likes: string[]; hydrationGoalMl: number };
}) {
  return (
    <ActionForm action={updateFood} className="space-y-5">
      <Field label="Padrão alimentar">
        <Segmented name="dietaryPattern" defaultValue={defaults.dietaryPattern} options={Object.entries(DIET_LABEL).map(([value, label]) => ({ value, label: dietShort(label) }))} />
      </Field>
      <Field label="Alergias ou intolerâncias" hint="Receitas com esses itens nunca são sugeridas — nem como ingrediente opcional.">
        <ChipGroup name="allergies" size="sm" options={Object.entries(ALLERGEN_LABEL).map(([value, label]) => ({ value, label }))} defaultValue={defaults.allergies} />
      </Field>
      <Field label="Alimentos que você não gosta" htmlFor="s-dislikes" hint="Separe por vírgula.">
        <Textarea id="s-dislikes" name="dislikes" rows={2} maxLength={600} defaultValue={defaults.dislikes.join(", ")} />
      </Field>
      <Field label="Alimentos favoritos" htmlFor="s-likes" hint="Ganham prioridade nas sugestões.">
        <Textarea id="s-likes" name="likes" rows={2} maxLength={600} defaultValue={defaults.likes.join(", ")} />
      </Field>
      <Field label="Meta diária de água (ml)" htmlFor="s-water" hint="Combine o valor com o nutricionista ou médico. Em dias quentes e de treino, beba mais.">
        <Input id="s-water" name="hydrationGoalMl" type="number" inputMode="numeric" min={500} max={6000} step={100} defaultValue={defaults.hydrationGoalMl} required />
      </Field>
      <SubmitButton>Salvar alimentação</SubmitButton>
    </ActionForm>
  );
}

function PasswordInput({ id, name, label, autoComplete }: { id: string; name: string; label: string; autoComplete: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} htmlFor={id}>
      <div className="relative">
        <Input id={id} name={name} type={visible ? "text" : "password"} required maxLength={128} autoComplete={autoComplete} className="pr-12" />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-dim hover:text-fg"
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </Field>
  );
}

export function PasswordForm() {
  return (
    <ActionForm action={changePassword} resetOnSuccess className="space-y-4">
      <PasswordInput id="pw-current" name="current" label="Senha atual" autoComplete="current-password" />
      <div className="grid gap-4 sm:grid-cols-2">
        <PasswordInput id="pw-next" name="next" label="Nova senha" autoComplete="new-password" />
        <PasswordInput id="pw-confirm" name="confirm" label="Confirmar nova senha" autoComplete="new-password" />
      </div>
      <p className="text-xs text-dim">Mínimo de 8 caracteres, com letras e números. Os outros aparelhos serão desconectados.</p>
      <SubmitButton>Alterar senha</SubmitButton>
    </ActionForm>
  );
}

export function DeleteAccountForm() {
  return (
    <ActionForm action={deleteAccount} className="space-y-4" confirmMessage="Excluir a conta e todos os dados? Isso não pode ser desfeito.">
      <p className="text-sm leading-relaxed text-muted">
        Apaga permanentemente perfil, treinos, refeições, agenda, competições, sono e conversas com o assistente. Baixe uma cópia dos seus dados antes, se quiser guardar.
      </p>
      <Field label="Digite EXCLUIR para confirmar" htmlFor="del-confirm">
        <Input id="del-confirm" name="confirmation" required autoComplete="off" autoCapitalize="characters" />
      </Field>
      <PasswordInput id="del-password" name="password" label="Sua senha" autoComplete="current-password" />
      <SubmitButton variant="danger" className="w-full">
        Excluir minha conta
      </SubmitButton>
    </ActionForm>
  );
}


export function AssistantForm({ aiEnabled, configured }: { aiEnabled: boolean; configured: boolean }) {
  return (
    <ActionForm action={updateAssistant} className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface-2 px-4">
        <Toggle
          name="aiEnabled"
          defaultChecked={aiEnabled}
          label="Usar IA nas respostas"
          description={
            configured
              ? "Quando ativo, suas mensagens e os dados necessários para responder (agenda, treinos, refeições, sono) são enviados ao provedor de IA configurado. Desativado, o assistente usa só o modo básico, sem enviar nada."
              : "Só tem efeito quando houver uma chave de IA configurada no servidor."
          }
        />
      </div>
      <SubmitButton variant="secondary">Salvar preferência</SubmitButton>
    </ActionForm>
  );
}

function MinutesSelect({ name, label, value, options }: { name: string; label: string; value: number; options: number[] }) {
  const list = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <label className="flex items-center justify-between gap-3 pb-3 pl-0 text-sm text-muted">
      <span>{label}</span>
      <span className="w-40 shrink-0">
        <Select name={name} defaultValue={String(value)} className="h-10 text-sm">
          {list.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "Na hora" : m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`}
            </option>
          ))}
        </Select>
      </span>
    </label>
  );
}

export function NotificationPrefsForm({ prefs }: { prefs: NotificationPrefs }) {
  return (
    <ActionForm action={updateNotificationPrefs} className="space-y-4">
      <div className="divide-y divide-line rounded-2xl border border-line bg-surface-2 px-4">
        <Toggle name="dailySummary" defaultChecked={prefs.dailySummary} label="Resumo da manhã" description="Logo depois do horário de acordar: treino, compromissos e tarefas do dia." />
        <Toggle name="checkin" defaultChecked={prefs.checkin} label="Check-in de recuperação" description="30 min depois de acordar, se você ainda não registrou como está." />
        <div>
          <Toggle name="gym" defaultChecked={prefs.gym} label="Academia" description="Nos dias de treino, com o nome da ficha. Não avisa em dias de descanso." />
          <MinutesSelect name="gymMinutesBefore" label="Avisar antes" value={prefs.gymMinutesBefore} options={[15, 30, 45, 60, 90, 120]} />
        </div>
        <Toggle name="meals" defaultChecked={prefs.meals} label="Refeições" description="No horário de cada refeição ativa na sua rotina, com o que estiver planejado." />
        <Toggle name="agenda" defaultChecked={prefs.agenda} label="Compromissos" description="Com a antecedência escolhida em cada compromisso (padrão: 30 min)." />
        <Toggle name="tasks" defaultChecked={prefs.tasks} label="Tarefas com horário" description="No horário marcado em cada tarefa." />
        <div>
          <Toggle name="hydration" defaultChecked={prefs.hydration} label="Água" description="Só quando você estiver abaixo do ritmo da sua meta diária." />
          <MinutesSelect name="hydrationIntervalMin" label="No máximo a cada" value={prefs.hydrationIntervalMin} options={[60, 90, 120, 180, 240]} />
        </div>
        <div>
          <Toggle name="sleep" defaultChecked={prefs.sleep} label="Hora de dormir" description="Para começar a desacelerar e proteger as suas horas de sono." />
          <MinutesSelect name="sleepMinutesBefore" label="Avisar antes" value={prefs.sleepMinutesBefore} options={[0, 15, 30, 45, 60, 90, 120]} />
        </div>
      </div>
      <SubmitButton variant="secondary">Salvar lembretes</SubmitButton>
    </ActionForm>
  );
}

export function GoogleForm({ showEvents }: { showEvents: boolean }) {
  return (
    <ActionForm action={updateGooglePrefs} className="space-y-3">
      <div className="rounded-2xl border border-line bg-surface-2 px-4">
        <Toggle name="showEvents" defaultChecked={showEvents} label="Mostrar eventos do Google na agenda" description="Somente leitura: aparecem no Hoje, na Agenda e nas respostas do assistente." />
      </div>
      <SubmitButton variant="secondary">Salvar</SubmitButton>
    </ActionForm>
  );
}
