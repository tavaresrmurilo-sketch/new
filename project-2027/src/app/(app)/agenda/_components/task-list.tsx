"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { TaskCheckbox, type TaskLite } from "@/components/features/task-item";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Sheet } from "@/components/ui/sheet";
import { deleteTask } from "../actions";
import { TaskForm, type TaskDefaults } from "./task-form";

export type TaskRowData = TaskLite & { notes: string | null };

export function TaskList({ tasks, today }: { tasks: TaskRowData[]; today: string }) {
  const [editing, setEditing] = useState<TaskDefaults | null>(null);
  return (
    <>
      <div className="divide-y divide-line">
        {tasks.map((t) => (
          <TaskCheckbox key={t.id} task={t} today={today}>
            <div className="flex shrink-0 items-center">
              {!t.completed && (
                <button
                  type="button"
                  onClick={() => setEditing({ id: t.id, title: t.title, notes: t.notes, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, category: t.category, repeat: t.repeat })}
                  className="flex size-9 items-center justify-center rounded-xl text-dim hover:bg-surface-2 hover:text-fg"
                  aria-label={`Editar: ${t.title}`}
                >
                  <Pencil className="size-4" />
                </button>
              )}
              <ConfirmButton action={() => deleteTask(t.id)} size="icon-sm" ariaLabel={`Excluir: ${t.title}`} confirmLabel="Excluir?" className="w-auto min-w-9 px-2">
                <Trash2 className="size-4" />
              </ConfirmButton>
            </div>
          </TaskCheckbox>
        ))}
      </div>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Editar tarefa">
        {editing && <TaskForm defaults={editing} />}
      </Sheet>
    </>
  );
}
