"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { ChipGroup, Field, Input, Select, Textarea, Toggle } from "@/components/ui/field";
import { useSheet } from "@/components/ui/sheet";
import { EVENT_CATEGORIES, REMINDER_OPTIONS, WEEKDAY_OPTIONS } from "@/lib/labels";
import { RECURRENCE_LABEL } from "@/lib/recurrence";
import { createEvent, deleteEvent, updateEvent } from "../actions";

export type EventDefaults = {
  id?: string;
  title?: string;
  category?: string;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  location?: string | null;
  notes?: string | null;
  recurrence?: string;
  recurrenceDays?: number[];
  recurrenceUntil?: string | null;
  reminderMinutes?: number | null;
  syncGoogle?: boolean;
};

export function EventForm({ defaults, googleConnected, occurrence }: { defaults: EventDefaults; googleConnected: boolean; occurrence?: string }) {
  const [allDay, setAllDay] = useState(Boolean(defaults.allDay));
  const [recurrence, setRecurrence] = useState(defaults.recurrence ?? "none");
  const [pending, startTransition] = useTransition();
  const sheet = useSheet();
  const editing = Boolean(defaults.id);

  const remove = (onlyThis: boolean) =>
    startTransition(async () => {
      const result = await deleteEvent(defaults.id!, onlyThis ? occurrence : undefined);
      if (!result.ok) toast.error(result.error);
      else {
        if (result.message) toast.success(result.message);
        sheet?.close();
      }
    });

  return (
    <ActionForm action={editing ? updateEvent : createEvent} className="space-y-4">
      {editing && <input type="hidden" name="id" value={defaults.id} />}
      <Field label="Título" htmlFor="ev-title">
        <Input id="ev-title" name="title" defaultValue={defaults.title} required maxLength={120} placeholder="Ex.: Prova de matemática" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoria" htmlFor="ev-category">
          <Select id="ev-category" name="category" defaultValue={defaults.category ?? "pessoal"}>
            {EVENT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Data" htmlFor="ev-date">
          <Input id="ev-date" name="date" type="date" defaultValue={defaults.date} required />
        </Field>
      </div>
      <label className="flex items-center gap-3 text-sm text-fg">
        <input type="checkbox" name="allDay" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="tick" />
        Dia inteiro
      </label>
      {!allDay && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Início" htmlFor="ev-start">
            <Input id="ev-start" name="startTime" type="time" defaultValue={defaults.startTime ?? ""} required />
          </Field>
          <Field label="Fim (opcional)" htmlFor="ev-end">
            <Input id="ev-end" name="endTime" type="time" defaultValue={defaults.endTime ?? ""} />
          </Field>
        </div>
      )}
      <Field label="Local (opcional)" htmlFor="ev-location">
        <Input id="ev-location" name="location" defaultValue={defaults.location ?? ""} maxLength={160} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Repetir" htmlFor="ev-recurrence">
          <Select id="ev-recurrence" name="recurrence" value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
            {Object.entries(RECURRENCE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {allDay ? (
          // O aviso depende do horário; ao editar, a escolha já guardada não se perde.
          <input type="hidden" name="reminderMinutes" value={defaults.reminderMinutes ?? ""} />
        ) : (
          <Field label="Lembrete" htmlFor="ev-reminder">
            <Select id="ev-reminder" name="reminderMinutes" defaultValue={String(defaults.reminderMinutes ?? 30)}>
              {REMINDER_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {recurrence === "weekly" && (
        <Field label="Dias da semana" hint="Sem seleção, repete no mesmo dia da semana da data inicial.">
          <ChipGroup name="recurrenceDays" week options={WEEKDAY_OPTIONS} defaultValue={(defaults.recurrenceDays ?? []).map(String)} />
        </Field>
      )}
      {recurrence !== "none" && (
        <Field label="Repetir até (opcional)" htmlFor="ev-until">
          <Input id="ev-until" name="recurrenceUntil" type="date" defaultValue={defaults.recurrenceUntil ?? ""} />
        </Field>
      )}
      <Field label="Observações (opcional)" htmlFor="ev-notes">
        <Textarea id="ev-notes" name="notes" defaultValue={defaults.notes ?? ""} rows={2} maxLength={2000} />
      </Field>
      {googleConnected && (
        <div className="rounded-2xl border border-line bg-surface-2 px-4">
          <Toggle name="syncGoogle" defaultChecked={defaults.syncGoogle} label="Enviar para o Google Agenda" description="Cria e mantém este compromisso atualizado na sua agenda do Google." />
        </div>
      )}
      <p className="text-xs leading-relaxed text-dim">Lembretes chegam como notificação quando elas estão ativadas em Ajustes.</p>
      <SubmitButton size="lg" className="w-full">
        {editing ? "Salvar alterações" : "Criar compromisso"}
      </SubmitButton>
      {editing && (
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {defaults.recurrence && defaults.recurrence !== "none" && occurrence && (
            <Button variant="danger" size="sm" disabled={pending} onClick={() => remove(true)}>
              Excluir só este dia
            </Button>
          )}
          <Button variant="danger" size="sm" disabled={pending} onClick={() => remove(false)}>
            {defaults.recurrence && defaults.recurrence !== "none" ? "Excluir todas as repetições" : "Excluir compromisso"}
          </Button>
        </div>
      )}
    </ActionForm>
  );
}
