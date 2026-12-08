"use client";

import { useMemo, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { COMPETITION_LEVELS, COMPETITION_STATUS, GOAL_CATEGORIES, MEDALS, PR_CATEGORIES } from "@/lib/labels";
import { DIVE_EVENTS } from "@/lib/profile-defaults";
import { computeDiveTotal, formatScore, isValidJudgeScore, normalizeDiveCode, parseDiveCode } from "@/lib/sports/dive";
import { addResult, createCompetition, createGoal, createRecord, createStandard, logDive, saveJournal, updateCompetition, updateGoal, updateGoalProgress, updateStandard } from "../actions";

function Options({ items }: { items: ReadonlyArray<{ value: string; label: string }> }) {
  return (
    <>
      {items.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </>
  );
}

function Pills<T extends string>({ name, value, onChange, options }: { name: string; value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string }> }) {
  return (
    <div className="flex rounded-2xl border border-line bg-surface-2 p-1" role="radiogroup">
      {options.map((o) => (
        <label key={o.value} className="flex-1 cursor-pointer">
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="peer sr-only" />
          <span className="flex h-10 items-center justify-center rounded-xl px-2 text-center text-[13px] font-semibold text-muted transition-colors peer-checked:bg-surface-4 peer-checked:text-fg peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/* ------------------------------- Competição ------------------------------- */

export type CompetitionDefaults = {
  id: string;
  name: string;
  location: string | null;
  startDate: string;
  endDate: string | null;
  level: string;
  status: string;
  notes: string | null;
};

export function CompetitionForm({ defaults, today }: { defaults?: CompetitionDefaults; today: string }) {
  return (
    <ActionForm action={defaults ? updateCompetition : createCompetition} className="space-y-4">
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      <Field label="Competição" htmlFor="cf-name">
        <Input id="cf-name" name="name" defaultValue={defaults?.name} required maxLength={120} placeholder="Ex.: Campeonato Brasileiro Infantojuvenil" />
      </Field>
      <Field label="Local (opcional)" htmlFor="cf-loc">
        <Input id="cf-loc" name="location" defaultValue={defaults?.location ?? ""} maxLength={120} placeholder="Cidade / parque aquático" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Início" htmlFor="cf-start">
          <Input id="cf-start" name="startDate" type="date" defaultValue={defaults?.startDate ?? today} required />
        </Field>
        <Field label="Fim (opcional)" htmlFor="cf-end">
          <Input id="cf-end" name="endDate" type="date" defaultValue={defaults?.endDate ?? ""} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nível" htmlFor="cf-level">
          <Select id="cf-level" name="level" defaultValue={defaults?.level ?? "nacional"}>
            <Options items={COMPETITION_LEVELS} />
          </Select>
        </Field>
        <Field label="Situação" htmlFor="cf-status">
          <Select id="cf-status" name="status" defaultValue={defaults?.status ?? "planejada"}>
            <Options items={COMPETITION_STATUS} />
          </Select>
        </Field>
      </div>
      <Field label="Observações (opcional)" htmlFor="cf-notes">
        <Textarea id="cf-notes" name="notes" defaultValue={defaults?.notes ?? ""} rows={3} maxLength={1000} placeholder="Provas, horários, o que levar…" />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {defaults ? "Salvar alterações" : "Cadastrar competição"}
      </SubmitButton>
    </ActionForm>
  );
}

export function ResultForm({ competitionId, defaultEvent }: { competitionId: string; defaultEvent?: string }) {
  return (
    <ActionForm action={addResult} className="space-y-4">
      <input type="hidden" name="competitionId" value={competitionId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prova" htmlFor="rf-event">
          <Select id="rf-event" name="event" defaultValue={defaultEvent ?? "trampolim_3m"}>
            <Options items={DIVE_EVENTS} />
          </Select>
        </Field>
        <Field label="Categoria (opcional)" htmlFor="rf-age">
          <Input id="rf-age" name="ageGroup" maxLength={40} placeholder="Ex.: Juvenil A" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Colocação" htmlFor="rf-place">
          <Input id="rf-place" name="placement" type="number" inputMode="numeric" min={1} max={500} placeholder="Ex.: 2" />
        </Field>
        <Field label="Nota total" htmlFor="rf-total">
          <Input id="rf-total" name="totalScore" inputMode="decimal" placeholder="Ex.: 312,45" />
        </Field>
      </div>
      <Field label="Medalha" htmlFor="rf-medal">
        <Select id="rf-medal" name="medal" defaultValue="">
          <Options items={MEDALS} />
        </Select>
      </Field>
      <Field label="Observações (opcional)" htmlFor="rf-notes">
        <Textarea id="rf-notes" name="notes" rows={2} maxLength={500} placeholder="Como foi a prova, o que ajustar…" />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Registrar resultado
      </SubmitButton>
    </ActionForm>
  );
}

/* ---------------------------------- Salto --------------------------------- */

export function DiveForm({
  today,
  defaultEvent,
  competitions,
  lastDifficulty,
}: {
  today: string;
  defaultEvent: string;
  competitions: Array<{ id: string; name: string; startDate: string }>;
  /** Último GD informado por prova+código ("trampolim_3m:105B" → 2.4). */
  lastDifficulty: Record<string, number>;
}) {
  const [event, setEvent] = useState(defaultEvent);
  const [context, setContext] = useState<"treino" | "simulado" | "competicao">("treino");
  const [code, setCode] = useState("");
  const [dd, setDd] = useState("");
  const [ddTouched, setDdTouched] = useState(false);
  const [mode, setMode] = useState<"arbitros" | "total">("arbitros");
  const [count, setCount] = useState<"3" | "5" | "7">("5");
  const [judges, setJudges] = useState<string[]>(Array(7).fill(""));

  const parsed = useMemo(() => (code.trim().length >= 3 ? parseDiveCode(code) : null), [code]);
  const suggestedDd = parsed ? lastDifficulty[`${event}:${parsed.code}`] : undefined;
  const ddValue = ddTouched ? dd : dd || (suggestedDd !== undefined ? String(suggestedDd).replace(".", ",") : "");
  const ddNumber = Number(ddValue.replace(",", "."));
  const scores = judges.slice(0, Number(count)).map((j) => (j.trim() === "" ? Number.NaN : Number(j.replace(",", "."))));
  const result = mode === "arbitros" && scores.every((s) => !Number.isNaN(s)) ? computeDiveTotal(scores, ddNumber) : null;
  const invalidJudge = scores.some((s) => !Number.isNaN(s) && !isValidJudgeScore(s));

  return (
    <ActionForm
      action={logDive}
      resetOnSuccess
      keepOpen
      onSuccess={() => {
        setCode("");
        setDd("");
        setDdTouched(false);
        setJudges(Array(7).fill(""));
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data" htmlFor="df-date">
          <Input id="df-date" name="date" type="date" defaultValue={today} max={today} required />
        </Field>
        <Field label="Prova" htmlFor="df-event">
          <Select id="df-event" name="event" value={event} onChange={(e) => setEvent(e.target.value)}>
            <Options items={DIVE_EVENTS} />
          </Select>
        </Field>
      </div>
      <Pills
        name="context"
        value={context}
        onChange={setContext}
        options={[
          { value: "treino", label: "Treino" },
          { value: "simulado", label: "Simulado" },
          { value: "competicao", label: "Competição" },
        ]}
      />
      {context === "competicao" && competitions.length > 0 && (
        <Field label="Competição" htmlFor="df-comp">
          <Select id="df-comp" name="competitionId" defaultValue={competitions[0]?.id}>
            <option value="">Nenhuma</option>
            {competitions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Field label="Código do salto" htmlFor="df-code">
          <Input
            id="df-code"
            name="diveCode"
            value={code}
            onChange={(e) => setCode(normalizeDiveCode(e.target.value).slice(0, 6))}
            required
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="Ex.: 105B"
            className="num text-lg font-semibold uppercase tracking-wider"
          />
        </Field>
        <Field label="GD" htmlFor="df-dd">
          <Input
            id="df-dd"
            name="difficulty"
            inputMode="decimal"
            value={ddValue}
            onChange={(e) => {
              setDdTouched(true);
              setDd(e.target.value.replace(/[^\d.,]/g, "").slice(0, 4));
            }}
            required
            placeholder="2,4"
            className="num text-lg font-semibold"
          />
        </Field>
      </div>
      <p className={cn("-mt-2 min-h-5 text-xs", parsed ? "text-accent-bright" : code.length >= 3 ? "text-warn" : "text-dim")}>
        {parsed
          ? `${parsed.description}${suggestedDd !== undefined && !ddTouched ? " · GD da última vez" : ""}`
          : code.length >= 3
            ? "Código não reconhecido. Ex.: 105B, 203C, 5132D, 612B."
            : "Use a numeração oficial. O GD vem da tabela da World Aquatics para a sua prova."}
      </p>

      <Pills
        name="mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: "arbitros", label: "Notas dos árbitros" },
          { value: "total", label: "Só a nota total" },
        ]}
      />
      {mode === "arbitros" ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-[13px] font-semibold text-fg">Árbitros</span>
            <div className="flex-1">
              <Pills
                name="judgesCount"
                value={count}
                onChange={setCount}
                options={[
                  { value: "3", label: "3" },
                  { value: "5", label: "5" },
                  { value: "7", label: "7" },
                ]}
              />
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: Number(count) }, (_, i) => (
              <input
                key={i}
                name="judges"
                aria-label={`Nota do árbitro ${i + 1}`}
                inputMode="decimal"
                value={judges[i]}
                onChange={(e) => {
                  const next = [...judges];
                  next[i] = e.target.value.replace(/[^\d.,]/g, "").slice(0, 4);
                  setJudges(next);
                }}
                placeholder="—"
                className={cn(
                  "num h-12 w-full min-w-0 rounded-xl border bg-surface-2 text-center text-lg font-semibold text-fg placeholder:text-dim focus:border-accent focus:outline-none",
                  result && result.dropped.includes(scores[i]) ? "border-line text-dim line-through" : "border-line",
                )}
              />
            ))}
          </div>
          <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
            {invalidJudge ? (
              <p className="text-sm text-warn">Notas vão de 0 a 10, de meio em meio ponto.</p>
            ) : result ? (
              <div className="flex items-end justify-between gap-3">
                <p className="text-xs leading-relaxed text-muted">
                  {count === "3" ? "Soma das 3 notas" : `Descarta ${count === "5" ? "a maior e a menor" : "as 2 maiores e as 2 menores"}`}: {formatScore(result.sum)} × GD{" "}
                  {formatScore(ddNumber)}
                </p>
                <p className="num shrink-0 text-3xl font-bold text-fg">{formatScore(result.total)}</p>
              </div>
            ) : (
              <p className="text-sm text-dim">Preencha o GD e as {count} notas para ver o total.</p>
            )}
          </div>
        </div>
      ) : (
        <Field label="Nota total do salto" htmlFor="df-total" hint="Use para saltos sincronizados ou quando só souber o total.">
          <Input id="df-total" name="totalScore" inputMode="decimal" required placeholder="Ex.: 58,50" className="num text-lg font-semibold" />
        </Field>
      )}
      <Field label="Observações (opcional)" htmlFor="df-notes">
        <Textarea id="df-notes" name="notes" rows={2} maxLength={500} placeholder="Entrada na água, altura, o que o técnico falou…" />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Registrar salto
      </SubmitButton>
    </ActionForm>
  );
}

/* -------------------------------- Recordes -------------------------------- */

export function RecordForm({ today }: { today: string }) {
  const [category, setCategory] = useState("salto");
  const unit = category === "salto" ? "pontos" : category === "forca" ? "kg" : "";
  return (
    <ActionForm action={createRecord} resetOnSuccess className="space-y-4">
      <Field label="Marca" htmlFor="pr-name">
        <Input id="pr-name" name="name" required maxLength={80} placeholder="Ex.: Lista de saltos 3 m, Impulsão vertical, Prancha" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo" htmlFor="pr-cat">
          <Select id="pr-cat" name="category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <Options items={PR_CATEGORIES} />
          </Select>
        </Field>
        <Field label="Data" htmlFor="pr-date">
          <Input id="pr-date" name="date" type="date" defaultValue={today} max={today} required />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor" htmlFor="pr-value">
          <Input id="pr-value" name="value" inputMode="decimal" required placeholder="Ex.: 312,45" />
        </Field>
        <Field label="Unidade" htmlFor="pr-unit">
          <Input id="pr-unit" name="unit" key={unit} defaultValue={unit} required maxLength={20} placeholder="cm, s, pontos…" />
        </Field>
      </div>
      <Field label="Melhor quando" htmlFor="pr-dir">
        <Select id="pr-dir" name="betterDirection" defaultValue="maior">
          <option value="maior">Maior é melhor</option>
          <option value="menor">Menor é melhor (tempo)</option>
        </Select>
      </Field>
      <Field label="Observações (opcional)" htmlFor="pr-notes">
        <Textarea id="pr-notes" name="notes" rows={2} maxLength={500} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Registrar marca
      </SubmitButton>
    </ActionForm>
  );
}

/* ---------------------------------- Metas --------------------------------- */

export type GoalDefaults = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  targetValue: number | null;
  currentValue: number | null;
  unit: string | null;
  targetDate: string | null;
};

const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v).replace(".", ","));

export function GoalForm({ defaults }: { defaults?: GoalDefaults }) {
  return (
    <ActionForm action={defaults ? updateGoal : createGoal} resetOnSuccess={!defaults} className="space-y-4">
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      <Field label="Meta" htmlFor={`gf-title-${defaults?.id ?? "new"}`}>
        <Input id={`gf-title-${defaults?.id ?? "new"}`} name="title" defaultValue={defaults?.title} required maxLength={120} placeholder="Ex.: Medalha no Brasileiro 2027" />
      </Field>
      <Field label="Detalhes (opcional)" htmlFor={`gf-desc-${defaults?.id ?? "new"}`}>
        <Textarea id={`gf-desc-${defaults?.id ?? "new"}`} name="description" defaultValue={defaults?.description ?? ""} rows={2} maxLength={1000} placeholder="Por que ela importa e como chegar lá" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo" htmlFor={`gf-cat-${defaults?.id ?? "new"}`}>
          <Select id={`gf-cat-${defaults?.id ?? "new"}`} name="category" defaultValue={defaults?.category ?? "esportiva"}>
            <Options items={GOAL_CATEGORIES} />
          </Select>
        </Field>
        <Field label="Prazo (opcional)" htmlFor={`gf-date-${defaults?.id ?? "new"}`}>
          <Input id={`gf-date-${defaults?.id ?? "new"}`} name="targetDate" type="date" defaultValue={defaults?.targetDate ?? ""} />
        </Field>
      </div>
      <p className="text-xs text-dim">Meta mensurável? Informe o valor atual, o alvo e a unidade para acompanhar o progresso.</p>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Atual" htmlFor={`gf-cur-${defaults?.id ?? "new"}`}>
          <Input id={`gf-cur-${defaults?.id ?? "new"}`} name="currentValue" inputMode="decimal" defaultValue={num(defaults?.currentValue)} />
        </Field>
        <Field label="Alvo" htmlFor={`gf-target-${defaults?.id ?? "new"}`}>
          <Input id={`gf-target-${defaults?.id ?? "new"}`} name="targetValue" inputMode="decimal" defaultValue={num(defaults?.targetValue)} />
        </Field>
        <Field label="Unidade" htmlFor={`gf-unit-${defaults?.id ?? "new"}`}>
          <Input id={`gf-unit-${defaults?.id ?? "new"}`} name="unit" defaultValue={defaults?.unit ?? ""} maxLength={20} placeholder="pontos" />
        </Field>
      </div>
      <SubmitButton size="lg" className="w-full">
        {defaults ? "Salvar meta" : "Criar meta"}
      </SubmitButton>
    </ActionForm>
  );
}

export function GoalProgressForm({ id, currentValue, unit }: { id: string; currentValue: number | null; unit: string | null }) {
  return (
    <ActionForm action={updateGoalProgress} keepOpen className="flex items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <Field label={`Valor atual${unit ? ` (${unit})` : ""}`} htmlFor={`gp-${id}`} className="flex-1">
        <Input id={`gp-${id}`} name="currentValue" inputMode="decimal" defaultValue={num(currentValue)} className="h-10" />
      </Field>
      <SubmitButton variant="secondary" size="sm" className="h-10">
        Atualizar
      </SubmitButton>
    </ActionForm>
  );
}

/* --------------------------------- Índices -------------------------------- */

export type StandardDefaults = {
  id: string;
  competition: string;
  event: string;
  ageGroup: string | null;
  requiredScore: number;
  validFrom: string | null;
  deadline: string | null;
  source: string | null;
  notes: string | null;
};

export function StandardForm({ defaults, defaultEvent }: { defaults?: StandardDefaults; defaultEvent?: string }) {
  const k = defaults?.id ?? "new";
  return (
    <ActionForm action={defaults ? updateStandard : createStandard} resetOnSuccess={!defaults} className="space-y-4">
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      <Field label="Competição / seletiva" htmlFor={`sf-comp-${k}`}>
        <Input id={`sf-comp-${k}`} name="competition" defaultValue={defaults?.competition} required maxLength={120} placeholder="Ex.: Campeonato Sul-Americano Juvenil 2027" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prova" htmlFor={`sf-event-${k}`}>
          <Select id={`sf-event-${k}`} name="event" defaultValue={defaults?.event ?? defaultEvent ?? "trampolim_3m"}>
            <Options items={DIVE_EVENTS} />
          </Select>
        </Field>
        <Field label="Categoria (opcional)" htmlFor={`sf-age-${k}`}>
          <Input id={`sf-age-${k}`} name="ageGroup" defaultValue={defaults?.ageGroup ?? ""} maxLength={40} placeholder="Ex.: 16–18 anos" />
        </Field>
      </div>
      <Field label="Pontuação exigida" htmlFor={`sf-score-${k}`} hint="Copie o valor exatamente como publicado no documento oficial.">
        <Input id={`sf-score-${k}`} name="requiredScore" inputMode="decimal" defaultValue={num(defaults?.requiredScore)} required className="num text-lg font-semibold" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Válido a partir de" htmlFor={`sf-from-${k}`}>
          <Input id={`sf-from-${k}`} name="validFrom" type="date" defaultValue={defaults?.validFrom ?? ""} />
        </Field>
        <Field label="Prazo para obter" htmlFor={`sf-deadline-${k}`}>
          <Input id={`sf-deadline-${k}`} name="deadline" type="date" defaultValue={defaults?.deadline ?? ""} />
        </Field>
      </div>
      <Field label="Fonte oficial" htmlFor={`sf-source-${k}`} hint="Link ou nome do documento (CBDA, World Aquatics, federação).">
        <Input id={`sf-source-${k}`} name="source" defaultValue={defaults?.source ?? ""} maxLength={300} placeholder="https://…" />
      </Field>
      <Field label="Observações (opcional)" htmlFor={`sf-notes-${k}`}>
        <Textarea id={`sf-notes-${k}`} name="notes" defaultValue={defaults?.notes ?? ""} rows={2} maxLength={500} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {defaults ? "Salvar índice" : "Cadastrar índice"}
      </SubmitButton>
    </ActionForm>
  );
}

/* --------------------------------- Diário --------------------------------- */

export type JournalDefaults = { id: string; date: string; title: string | null; content: string; mood: number | null; energy: number | null; tags: string[] };

function MiniScale({ name, defaultValue, label, hint }: { name: string; defaultValue: number | null; label: string; hint: [string, string] }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-semibold text-fg">{label}</legend>
      <div className="grid grid-cols-5 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer">
            <input type="radio" name={name} value={n} defaultChecked={defaultValue === n} className="peer sr-only" />
            <span className="num flex h-10 items-center justify-center rounded-xl border border-line bg-surface-2 text-lg font-bold text-muted peer-checked:border-accent-line peer-checked:bg-accent-soft peer-checked:text-accent-bright peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
              {n}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] text-dim">
        <span>{hint[0]}</span>
        <span>{hint[1]}</span>
      </div>
    </fieldset>
  );
}

export function JournalForm({ defaults, today }: { defaults?: JournalDefaults; today: string }) {
  const k = defaults?.id ?? "new";
  return (
    <ActionForm action={saveJournal} resetOnSuccess={!defaults} className="space-y-4">
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      <div className="grid grid-cols-[9.5rem_1fr] gap-3">
        <Field label="Data" htmlFor={`jf-date-${k}`}>
          <Input id={`jf-date-${k}`} name="date" type="date" defaultValue={defaults?.date ?? today} max={today} required />
        </Field>
        <Field label="Título (opcional)" htmlFor={`jf-title-${k}`}>
          <Input id={`jf-title-${k}`} name="title" defaultValue={defaults?.title ?? ""} maxLength={120} placeholder="Ex.: Primeiro dia de academia" />
        </Field>
      </div>
      <Field label="Como foi?" htmlFor={`jf-content-${k}`}>
        <Textarea
          id={`jf-content-${k}`}
          name="content"
          defaultValue={defaults?.content}
          rows={6}
          required
          maxLength={5000}
          placeholder="O que treinou, o que sentiu, o que aprendeu e o que quer melhorar amanhã."
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <MiniScale name="mood" label="Humor" defaultValue={defaults?.mood ?? null} hint={["Pra baixo", "Ótimo"]} />
        <MiniScale name="energy" label="Energia" defaultValue={defaults?.energy ?? null} hint={["Sem energia", "Elétrico"]} />
      </div>
      <Field label="Etiquetas (opcional)" htmlFor={`jf-tags-${k}`} hint="Separe por vírgula. Ex.: técnica, academia, confiança">
        <Input id={`jf-tags-${k}`} name="tags" defaultValue={defaults?.tags.join(", ") ?? ""} maxLength={200} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {defaults ? "Salvar alterações" : "Salvar no diário"}
      </SubmitButton>
    </ActionForm>
  );
}
