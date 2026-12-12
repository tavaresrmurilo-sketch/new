import { ListChecks, Plus } from "lucide-react";
import type { Metadata } from "next";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionTitle } from "@/components/ui/page-header";
import { SheetButton } from "@/components/ui/sheet";
import { getContext } from "@/lib/context";
import { getOpenTasks, getRecentCompletedTasks } from "@/lib/data/agenda";
import { addDays } from "@/lib/dates";
import type { Task } from "@/lib/db/schema";
import { AgendaNav } from "../_components/agenda-nav";
import { TaskForm } from "../_components/task-form";
import { TaskList, type TaskRowData } from "../_components/task-list";

export const metadata: Metadata = { title: "Tarefas" };

function toRow(t: Task): TaskRowData {
  return {
    id: t.id,
    title: t.title,
    notes: t.notes,
    dueDate: t.dueDate,
    dueTime: t.dueTime,
    priority: t.priority,
    category: t.category,
    repeat: t.repeat,
    completed: Boolean(t.completedAt),
    createdBy: t.createdBy,
  };
}

/** Instante de corte para "concluídas na última semana" (fora do corpo do componente). */
function weekAgo(): Date {
  return new Date(Date.now() - 7 * 86_400_000);
}

export default async function TasksPage({ searchParams }: PageProps<"/agenda/tarefas">) {
  const { user, today } = await getContext();
  const params = await searchParams;
  const [open, completed] = await Promise.all([getOpenTasks(user.id), getRecentCompletedTasks(user.id, weekAgo())]);
  const in7 = addDays(today, 7);
  const groups: Array<{ title: string; items: Task[] }> = [
    { title: "Atrasadas", items: open.filter((t) => t.dueDate && t.dueDate < today) },
    { title: "Hoje", items: open.filter((t) => t.dueDate === today) },
    { title: "Próximos 7 dias", items: open.filter((t) => t.dueDate && t.dueDate > today && t.dueDate <= in7) },
    { title: "Mais adiante", items: open.filter((t) => t.dueDate && t.dueDate > in7) },
    { title: "Sem data", items: open.filter((t) => !t.dueDate).sort((a, b) => a.priority - b.priority) },
  ];
  return (
    <div>
      <PageHeader
        eyebrow="Organização"
        title="Tarefas"
        subtitle={`${open.length} ${open.length === 1 ? "pendente" : "pendentes"}`}
        actions={
          <SheetButton title="Nova tarefa" label="Nova" icon={<Plus className="size-4" />} defaultOpen={params.nova === "1"}>
            <TaskForm />
          </SheetButton>
        }
      />
      <AgendaNav />
      {open.length === 0 && completed.length === 0 ? (
        <Card>
          <EmptyState icon={<ListChecks />} title="Nenhuma tarefa" description="Anote o que precisa fazer — compras, treino, consultas, casa. Tarefas com data aparecem também na agenda e no painel." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div>
            {groups
              .filter((g) => g.items.length > 0)
              .map((g, i) => (
                <section key={g.title}>
                  <SectionTitle className={i === 0 ? "mt-0" : undefined}>
                    {g.title} · {g.items.length}
                  </SectionTitle>
                  <Card>
                    <CardBody className="py-1">
                      <TaskList tasks={g.items.map(toRow)} today={today} />
                    </CardBody>
                  </Card>
                </section>
              ))}
            {open.length === 0 && <p className="text-sm text-muted">Nenhuma tarefa pendente.</p>}
          </div>
          <div>
            <SectionTitle className="mt-0 lg:mt-0">Concluídas nos últimos 7 dias · {completed.length}</SectionTitle>
            <Card>
              <CardBody className="py-1">
                {completed.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">Nada concluído ainda nesta semana.</p>
                ) : (
                  <TaskList tasks={[...completed].reverse().map(toRow)} today={today} />
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
