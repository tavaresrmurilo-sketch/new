import { SubNav } from "@/components/ui/sub-nav";

export function AgendaNav() {
  return (
    <SubNav
      id="agenda"
      items={[
        { href: "/agenda", label: "Calendário", exact: true },
        { href: "/agenda/tarefas", label: "Tarefas" },
        { href: "/agenda/rotina", label: "Rotina e hábitos" },
      ]}
    />
  );
}
