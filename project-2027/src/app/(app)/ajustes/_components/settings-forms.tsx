"use client";

import { FoodPicker } from "@/components/features/food-picker";
import { GoalPicker } from "@/components/features/goal-picker";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, ChipGroup, Field, Input, Segmented, Select, Textarea, Toggle } from "@/components/ui/field";
import { APP_NAME } from "@/lib/brand";
import type { MealTimes, NotificationPrefs } from "@/lib/db/schema";
import { DEFAULT_SUMMARY_ITEMS, SUMMARY_ITEMS } from "@/lib/notification-categories";
import { COMMON_DISLIKES, COMMON_LIKES } from "@/lib/nutrition/food-options";
import { ALLERGEN_LABEL, DIET_LABEL } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { ACTIVITIES, goalsForAge, LEVELS, MAX_GOALS, PLACES } from "@/lib/profile-options";
import { THEME_OPTIONS, type ThemeChoice } from "@/lib/theme";
import { EQUIPMENT_OPTIONS } from "@/lib/training/equipment";
import {
  redeemCouponAction,
  resendGuardianEmail,
  setThemeAction,
  updateAssistant,
  updateBasics,
  updateFood,
  updateGoals,
  updateGooglePrefs,
  updateMilestone,
  updateNotificationPrefs,
  updateRoutine,
} from "../actions";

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

export function BasicsForm({
  defaults,
  minor = false,
}: {
  defaults: { name: string; email: string; birthDate: string | null; timezone: string; weightKg?: number | null; heightCm?: number | null };
  minor?: boolean;
}) {
  const zones = BR_TIMEZONES.some((z) => z.value === defaults.timezone) ? BR_TIMEZONES : [{ value: defaults.timezone, label: defaults.timezone }, ...BR_TIMEZONES];
  return (
    <ActionForm action={updateBasics} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome" htmlFor="s-name">
          <Input id="s-name" name="name" defaultValue={defaults.name} required minLength={2} maxLength={60} autoComplete="name" />
        </Field>
        <Field label="E-mail de acesso" htmlFor="s-email" hint="Usado só para entrar no app.">
          <Input id="s-email" value={defaults.email} readOnly disabled />
        </Field>
      </div>
      {defaults.birthDate && (
        <p className="text-xs text-dim">
          Data de nascimento: {defaults.birthDate.split("-").reverse().join("/")}. Para corrigir, fale com o suporte pelo contato da Política de Privacidade.
        </p>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Peso (kg) · opcional" htmlFor="s-weight">
          <Input id="s-weight" name="weightKg" inputMode="decimal" autoComplete="off" maxLength={6} defaultValue={defaults.weightKg != null ? String(defaults.weightKg).replace(".", ",") : ""} placeholder="—" />
        </Field>
        <Field label="Altura (cm) · opcional" htmlFor="s-height">
          <Input id="s-height" name="heightCm" inputMode="numeric" autoComplete="off" maxLength={3} defaultValue={defaults.heightCm ?? ""} placeholder="—" />
        </Field>
      </div>
      <p className="-mt-2 text-xs leading-relaxed text-dim">
        {minor ? "Ficam só para você. Para menores de 18 anos, o app não usa peso em metas nem comparações." : "Deixe em branco para apagar. Nada aqui é obrigatório."}
      </p>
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

export function GoalsForm({
  defaults,
  age,
}: {
  defaults: { goals: string[]; experienceLevel: string; trainingPlace: string; activities: string[]; limitations: string | null; equipment: string[] };
  age: number | null;
}) {
  return (
    <ActionForm action={updateGoals} className="space-y-5">
      <Field label={`Objetivos (até ${MAX_GOALS})`}>
        <GoalPicker options={goalsForAge(age)} defaultValue={defaults.goals} />
      </Field>
      <Field label="Nível de experiência">
        <Segmented name="experienceLevel" defaultValue={defaults.experienceLevel} options={LEVELS.map((l) => ({ value: l.value, label: l.label }))} />
      </Field>
      <Field label="Onde você treina">
        <ChipGroup name="trainingPlace" type="radio" options={PLACES} defaultValue={[defaults.trainingPlace]} />
      </Field>
      <Field
        label="Equipamentos que você tem à disposição"
        hint="Usados para sugerir substitutos e filtrar a biblioteca. Sem nenhum marcado, o app considera o seu local de treino (academia: equipamentos comuns; casa e ar livre: só o peso do corpo)."
      >
        <ChipGroup name="equipment" size="sm" options={EQUIPMENT_OPTIONS} defaultValue={defaults.equipment} />
      </Field>
      <Field label="Atividades de que você gosta">
        <ChipGroup name="activities" size="sm" options={ACTIVITIES} defaultValue={defaults.activities} />
      </Field>
      <Field label="Limitações ou cuidados (opcional)" htmlFor="s-limits" hint="O assistente e as sugestões levam isso em conta. Não substitui avaliação profissional.">
        <Textarea id="s-limits" name="limitations" rows={2} maxLength={300} defaultValue={defaults.limitations ?? ""} />
      </Field>
      <SubmitButton>Salvar objetivos</SubmitButton>
    </ActionForm>
  );
}

export function MilestoneForm({ defaults, today }: { defaults: { returnDate: string | null; returnTime: string; returnLabel: string }; today: string }) {
  return (
    <ActionForm action={updateMilestone} className="space-y-4">
      <Field label="Nome do marco" htmlFor="s-rlabel" hint="Ex.: Corrida de 5 km, Viagem de férias, Fim do 1º mês de treino.">
        <Input id="s-rlabel" name="returnLabel" defaultValue={defaults.returnLabel} required minLength={3} maxLength={80} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Data (deixe vazio para ocultar)" htmlFor="s-rdate">
          <Input id="s-rdate" name="returnDate" type="date" min={today} defaultValue={defaults.returnDate ?? ""} />
        </Field>
        <Field label="Horário" htmlFor="s-rtime">
          <Input id="s-rtime" name="returnTime" type="time" defaultValue={defaults.returnTime} required />
        </Field>
      </div>
      <SubmitButton>Salvar marco</SubmitButton>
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
      <Field label="Dias de treino" hint="Os outros dias contam como descanso e recuperação.">
        <ChipGroup name="gymDays" week options={WEEKDAYS} defaultValue={defaults.gymDays.map(String)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Horário do treino" htmlFor="s-gymtime">
          <Input id="s-gymtime" name="gymTime" type="time" defaultValue={defaults.gymTime} required />
        </Field>
        <Field label="Duração (min)" htmlFor="s-gymdur">
          <Input id="s-gymdur" name="gymDurationMin" type="number" inputMode="numeric" min={10} max={240} defaultValue={defaults.gymDurationMin} required />
        </Field>
      </div>
      <fieldset>
        <legend className="num mb-1.5 text-base font-bold text-fg">Horários das refeições</legend>
        <p className="mb-3 text-xs leading-relaxed text-dim">Pré e pós-treino aparecem apenas nos dias de treino e acompanham o horário dele, se você não escolher outro. Desative as refeições que você não faz.</p>
        <div className="divide-y divide-line rounded-2xl border border-line-strong">
          {MEAL_SLOTS.map((slot) => (
            <label key={slot} className="flex items-center gap-3 px-4 py-2.5">
              <input type="checkbox" name={`meal_${slot}_on`} defaultChecked={defaults.mealTimes[slot]?.enabled ?? true} className="tick" />
              <span className="num min-w-0 flex-1 text-base text-fg">{SLOT_LABEL[slot]}</span>
              <input
                type="time"
                name={`meal_${slot}`}
                defaultValue={defaults.mealTimes[slot]?.time ?? "12:00"}
                required
                aria-label={`Horário: ${SLOT_LABEL[slot]}`}
                className="num h-10 min-w-24 shrink-0 rounded-xl border border-line-strong bg-surface px-3 text-base text-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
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
      <Field label="Alimentos que você não gosta" hint="Receitas com eles ficam fora das sugestões e do plano da semana (você ainda pode vê-las em Receitas).">
        <FoodPicker name="dislikes" label="Alimentos que você não gosta" options={COMMON_DISLIKES} defaultValue={defaults.dislikes} />
      </Field>
      <Field label="Alimentos favoritos" hint="Ganham prioridade nas sugestões.">
        <FoodPicker name="likes" label="Alimentos favoritos" options={COMMON_LIKES} defaultValue={defaults.likes} />
      </Field>
      <Field label="Meta diária de água (ml)" htmlFor="s-water" hint="Referência ajustável. Em dias quentes e de treino, beba mais; com orientação médica, siga o seu profissional.">
        <Input id="s-water" name="hydrationGoalMl" type="number" inputMode="numeric" min={1000} max={4000} step={100} defaultValue={defaults.hydrationGoalMl} required />
      </Field>
      <SubmitButton>Salvar alimentação</SubmitButton>
    </ActionForm>
  );
}

export function GuardianEmailForm({ current }: { current: string | null }) {
  return (
    <ActionForm action={resendGuardianEmail} className="space-y-3">
      <Field label="E-mail do responsável" htmlFor="g-email" hint="Enviamos um link para a pessoa responsável confirmar a autorização.">
        <Input id="g-email" name="guardianEmail" type="email" inputMode="email" defaultValue={current ?? ""} autoComplete="off" />
      </Field>
      <SubmitButton variant="secondary" size="sm">
        Enviar pedido de autorização
      </SubmitButton>
    </ActionForm>
  );
}

export function AssistantForm({
  aiEnabled,
  configured,
  consented,
  adult,
  providerNote,
  google,
}: {
  aiEnabled: boolean;
  configured: boolean;
  consented: boolean;
  adult: boolean;
  providerNote: string | null;
  /** Eventos do Google Agenda nas respostas da IA; null sem a agenda conectada. */
  google: { allowed: boolean; possible: boolean } | null;
}) {
  if (!adult) {
    return (
      <p className="rounded-2xl border border-line bg-surface-2 p-4 text-sm leading-relaxed text-muted">
        O assistente com IA está disponível a partir de 18 anos, conforme as regras do provedor de IA. Você continua com o modo
        básico, que responde com os seus próprios dados sem enviar nada para fora do app.
      </p>
    );
  }
  if (!configured) {
    // Sem IA disponível (sem provedor ou ainda não liberada): nada para ativar nem consentir agora.
    return (
      <p className="rounded-2xl border border-line bg-surface-2 p-4 text-sm leading-relaxed text-muted">
        Quando a IA externa estiver disponível, você poderá ativá-la aqui, se quiser, depois de ler o que é enviado ao provedor. Até lá, nada sai do app.
      </p>
    );
  }
  return (
    <ActionForm action={updateAssistant} className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface-2 px-4">
        <Toggle
          name="aiEnabled"
          defaultChecked={aiEnabled && consented}
          label="Usar IA nas respostas"
          description="Quando ativo, suas mensagens e os dados necessários para responder (faixa etária, objetivos, limitações informadas, agenda, treinos, refeições, hidratação, sono, hábitos e preferências alimentares) são enviados ao provedor de IA. Seu nome, seu e-mail e sua data de nascimento não são enviados. Desativado, o assistente usa só o modo básico, sem enviar nada."
        />
        {google?.possible && (
          <Toggle
            name="aiGoogle"
            defaultChecked={google.allowed}
            label="Incluir eventos do Google Agenda"
            description="Autorização à parte: o título, o horário e o local dos eventos do período perguntado vão ao provedor de IA, só para responder a você. Desligado, eles ficam fora das respostas da IA e continuam no Hoje e na Agenda."
          />
        )}
      </div>
      {google && !google.possible && <p className="text-xs leading-relaxed text-dim">Os eventos do Google Agenda não são enviados a este provedor de IA. Eles continuam no Hoje e na Agenda.</p>}
      {providerNote && <p className="text-xs leading-relaxed text-dim">{providerNote}</p>}
      {!consented && (
        <Checkbox
          id="aiConsent"
          name="aiConsent"
          label="Li e concordo com o envio desses dados ao provedor de IA para gerar as respostas. Posso desativar quando quiser."
        />
      )}
      <SubmitButton variant="secondary">Salvar preferência</SubmitButton>
    </ActionForm>
  );
}

function TimeRow({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <label className="flex items-center justify-between gap-3 pb-3 text-sm text-muted">
      <span>{label}</span>
      <input
        type="time"
        name={name}
        defaultValue={value}
        required
        className="num h-10 w-32 shrink-0 rounded-xl border border-line-strong bg-surface px-3 text-center text-base text-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
      />
    </label>
  );
}

function MinutesSelect({ name, label, value, options }: { name: string; label: string; value: number; options: number[] }) {
  const list = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <label className="flex items-center justify-between gap-3 pb-3 pl-0 text-sm text-muted">
      <span>{label}</span>
      <span className="w-40 shrink-0">
        <Select name={name} defaultValue={String(value)} className="h-10">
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

/** Grupo de uma categoria de notificação (o mesmo nome e âncora usados pela central). */
function NotificationGroup({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset id={id} className="scroll-mt-24">
      <legend className="group-title mb-2 px-1">{title}</legend>
      {description && <p className="-mt-1 mb-2 px-1 text-xs leading-relaxed text-dim">{description}</p>}
      <div className="divide-y divide-line rounded-2xl border border-line bg-surface-2 px-4">{children}</div>
    </fieldset>
  );
}

export function NotificationPrefsForm({ prefs, wakeTime }: { prefs: NotificationPrefs; wakeTime: string }) {
  const cap = prefs.maxPerDay ?? 0;
  const capOptions = [0, 3, 5, 8, 12].includes(cap) ? [0, 3, 5, 8, 12] : [0, 3, 5, 8, 12, cap].sort((a, b) => a - b);
  const [wh, wm] = wakeTime.split(":").map(Number);
  const wakePlus5 = `${String(Math.floor((wh * 60 + wm + 5) / 60) % 24).padStart(2, "0")}:${String((wm + 5) % 60).padStart(2, "0")}`;
  return (
    <ActionForm action={updateNotificationPrefs} className="space-y-5">
      <NotificationGroup id="notif-geral" title="Geral">
        <div>
          <Toggle name="quietHours" defaultChecked={Boolean(prefs.quietHours)} label="Horário silencioso" description="Nenhum lembrete do app nesse intervalo. Compromissos e tarefas com horário que você marcou continuam avisando." />
          <TimeRow name="quietStart" label="Das" value={prefs.quietStart ?? "22:00"} />
          <TimeRow name="quietEnd" label="Até" value={prefs.quietEnd ?? "07:00"} />
        </div>
        <label className="flex items-center justify-between gap-3 py-3 text-sm">
          <span>
            <span className="block font-medium text-fg">Máximo de lembretes por dia</span>
            <span className="block text-xs text-muted">Os mais importantes saem primeiro; compromissos e tarefas não entram no limite.</span>
          </span>
          <span className="w-36 shrink-0">
            <Select name="maxPerDay" defaultValue={String(cap)} className="h-10">
              {capOptions.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "Sem limite" : `${n} por dia`}
                </option>
              ))}
            </Select>
          </span>
        </label>
      </NotificationGroup>

      <NotificationGroup id="notif-resumos" title="Resumos">
        <div className="pb-3">
          <Toggle name="dailySummary" defaultChecked={prefs.dailySummary} label="Resumo do dia" description="Um aviso só, com o que você escolher abaixo." />
          <label className="flex items-center justify-between gap-3 pb-3 text-sm text-muted">
            <span>
              Horário
              <span className="block text-xs text-dim">Em branco: {wakePlus5}, 5 min depois de acordar.</span>
            </span>
            <input
              type="time"
              name="summaryTime"
              defaultValue={prefs.summaryTime ?? ""}
              aria-label="Horário do resumo do dia"
              className="num h-10 w-32 shrink-0 rounded-xl border border-line-strong bg-surface px-3 text-center text-base text-fg focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
            />
          </label>
          <p className="mb-2 text-sm text-muted" id="summary-items-label">
            O que entra no resumo
          </p>
          <div role="group" aria-labelledby="summary-items-label">
            <ChipGroup name="summaryItems" size="sm" options={SUMMARY_ITEMS.map((i) => ({ value: i.key, label: i.label }))} defaultValue={prefs.summaryItems ?? DEFAULT_SUMMARY_ITEMS} />
          </div>
        </div>
        <Toggle name="weeklyReview" defaultChecked={prefs.weeklyReview !== false} label="Revisão da semana" description="Domingo às 18h: como foi a semana e o que ajustar na próxima." />
      </NotificationGroup>

      <NotificationGroup id="notif-treino" title="Treino e movimento">
        <div>
          <Toggle name="gym" defaultChecked={prefs.gym} label="Treino do dia" description="No horário da ficha do dia (ou no seu horário de treino), com o nome dela. Tocar no aviso abre o treino. Não avisa em dias de descanso." />
          <MinutesSelect name="gymMinutesBefore" label="Avisar antes" value={prefs.gymMinutesBefore} options={[15, 30, 45, 60, 90, 120]} />
        </div>
        <div>
          <Toggle name="movement" defaultChecked={prefs.movement} label="Movimento nos dias sem treino" description="Um convite para caminhar ou se alongar, sem cobrança." />
          <TimeRow name="movementTime" label="Horário" value={prefs.movementTime} />
        </div>
        <div>
          <Toggle name="stretch" defaultChecked={prefs.stretch} label="Alongamento" description="Lembrete diário para alongar e soltar o corpo." />
          <TimeRow name="stretchTime" label="Horário" value={prefs.stretchTime} />
        </div>
      </NotificationGroup>

      <NotificationGroup id="notif-alimentacao" title="Alimentação">
        <Toggle name="meals" defaultChecked={prefs.meals} label="Refeições" description="No horário de cada refeição ativa na sua rotina, com o que estiver planejado." />
      </NotificationGroup>

      <NotificationGroup id="notif-hidratacao" title="Hidratação">
        <div>
          <Toggle name="hydration" defaultChecked={prefs.hydration} label="Água" description="Só quando você estiver abaixo do ritmo da sua meta diária. O aviso novo substitui o anterior." />
          <MinutesSelect name="hydrationIntervalMin" label="No máximo a cada" value={prefs.hydrationIntervalMin} options={[60, 90, 120, 180, 240]} />
        </div>
      </NotificationGroup>

      <NotificationGroup id="notif-sono" title="Sono e recuperação">
        <Toggle name="checkin" defaultChecked={prefs.checkin} label="Check-in de bem-estar" description="30 min depois de acordar, se você ainda não registrou como está." />
        <div>
          <Toggle name="sleep" defaultChecked={prefs.sleep} label="Hora de dormir" description="Para começar a desacelerar e proteger as suas horas de sono." />
          <MinutesSelect name="sleepMinutesBefore" label="Avisar antes" value={prefs.sleepMinutesBefore} options={[0, 15, 30, 45, 60, 90, 120]} />
        </div>
        <Toggle name="recovery" defaultChecked={prefs.recovery !== false} label="Recuperação" description="Na manhã seguinte a um treino muito intenso (esforço 9 ou 10): sono, água e mobilidade em primeiro lugar." />
      </NotificationGroup>

      <NotificationGroup id="notif-habitos" title="Hábitos">
        <div>
          <Toggle name="habits" defaultChecked={prefs.habits} label="Hábitos do dia" description="Só se ainda houver hábitos de hoje por marcar, com os nomes deles." />
          <TimeRow name="habitsTime" label="Horário" value={prefs.habitsTime} />
        </div>
      </NotificationGroup>

      <NotificationGroup id="notif-agenda" title="Agenda">
        <Toggle name="agenda" defaultChecked={prefs.agenda} label="Compromissos" description="Com a antecedência escolhida em cada compromisso (padrão: 30 min), a qualquer hora." />
        <Toggle name="tasks" defaultChecked={prefs.tasks} label="Tarefas com horário" description="No horário marcado em cada tarefa, a qualquer hora." />
      </NotificationGroup>

      <NotificationGroup id="notif-avisos" title="Suporte, convites e comunicados" description="Sempre ficam guardados na central de notificações; aqui você escolhe se também chegam ao celular.">
        <Toggle name="support" defaultChecked={prefs.support !== false} label="Respostas do suporte" description="Quando a equipe responde uma solicitação sua na central de ajuda." />
        <Toggle name="invites" defaultChecked={prefs.invites !== false} label="Convite validado" description="Quando alguém que você convidou passa a usar o app (sem mostrar quem é)." />
        <Toggle name="announcements" defaultChecked={prefs.announcements !== false} label="Comunicados da equipe" description={`Novidades e avisos importantes do ${APP_NAME}, no máximo um por dia.`} />
      </NotificationGroup>

      <p className="text-xs leading-relaxed text-dim">No Android e no computador, cada lembrete tem o botão “Adiar 30 min”. O iPhone ainda não mostra botões em notificações de apps da web.</p>
      <SubmitButton variant="secondary">Salvar notificações</SubmitButton>
    </ActionForm>
  );
}

export function GoogleForm({ showEvents }: { showEvents: boolean }) {
  return (
    <ActionForm action={updateGooglePrefs} className="space-y-3">
      <div className="rounded-2xl border border-line bg-surface-2 px-4">
        <Toggle name="showEvents" defaultChecked={showEvents} label="Mostrar eventos do Google na agenda" description="Somente leitura: aparecem no Hoje, na Agenda e nas respostas do assistente no modo básico, montadas aqui no app." />
      </div>
      <SubmitButton variant="secondary">Salvar</SubmitButton>
    </ActionForm>
  );
}

export function ThemeForm({ current }: { current: ThemeChoice }) {
  return (
    <ActionForm action={setThemeAction} className="space-y-4">
      <Segmented name="theme" defaultValue={current} options={THEME_OPTIONS} ariaLabel="Tema do app" />
      <p className="text-xs leading-relaxed text-dim">“Automático” acompanha o modo claro ou escuro do aparelho. A escolha vale para este aparelho.</p>
      <SubmitButton variant="secondary">Salvar aparência</SubmitButton>
    </ActionForm>
  );
}

export function CouponRedeemForm() {
  return (
    <ActionForm action={redeemCouponAction} resetOnSuccess className="flex flex-wrap items-end gap-2">
      <Field label="Tenho um cupom" htmlFor="cupom" className="min-w-0 flex-1">
        <Input id="cupom" name="code" required minLength={4} maxLength={24} autoCapitalize="characters" autoComplete="off" className="uppercase" />
      </Field>
      <SubmitButton variant="secondary">Aplicar</SubmitButton>
    </ActionForm>
  );
}
