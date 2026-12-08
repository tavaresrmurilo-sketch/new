"use client";

import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Field, Input, Segmented, Select, Textarea } from "@/components/ui/field";
import { PRIORITIES, TASK_CATEGORIES, TASK_REPEAT } from "@/lib/labels";
import { createTask, updateTask } from "../actions";

export type TaskDefaults = {
  id?: string;
  title?: string;
  notes?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: number;
  category?: string;
  repeat?: string;
};

export function TaskForm({ defaults }: { defaults?: TaskDefaults }) {
  const editing = Boolean(defaults?.id);
  return (
    <ActionForm action={editing ? updateTask : createTask} className="space-y-4" resetOnSuccess={!editing}>
      {editing && <input type="hidden" name="id" value={defaults!.id} />}
      <Field label="Tarefa" htmlFor="task-title">
        <Input id="task-title" name="title" defaultValue={defaults?.title} required maxLength={160} placeholder="Ex.: Arrumar a mochila do treino" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data (opcional)" htmlFor="task-date">
          <Input id="task-date" name="dueDate" type="date" defaultValue={defaults?.dueDate ?? ""} />
        </Field>
        <Field label="Horário (opcional)" htmlFor="task-time">
          <Input id="task-time" name="dueTime" type="time" defaultValue={defaults?.dueTime ?? ""} />
        </Field>
      </div>
      <Field label="Prioridade">
        <Segmented name="priority" defaultValue={String(defaults?.priority ?? 2)} options={PRIORITIES} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoria" htmlFor="task-category">
          <Select id="task-category" name="category" defaultValue={defaults?.category ?? "pessoal"}>
            {TASK_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Repetir" htmlFor="task-repeat">
          <Select id="task-repeat" name="repeat" defaultValue={defaults?.repeat ?? "none"}>
            {TASK_REPEAT.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Notas (opcional)" htmlFor="task-notes">
        <Textarea id="task-notes" name="notes" defaultValue={defaults?.notes ?? ""} rows={2} maxLength={2000} />
      </Field>
      <SubmitButton size="lg" className="w-full">
        {editing ? "Salvar tarefa" : "Adicionar tarefa"}
      </SubmitButton>
    </ActionForm>
  );
}
