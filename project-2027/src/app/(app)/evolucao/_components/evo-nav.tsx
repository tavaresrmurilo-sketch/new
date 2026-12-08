import { SubNav } from "@/components/ui/sub-nav";

export function EvoNav() {
  return (
    <SubNav
      id="evolucao"
      items={[
        { href: "/evolucao", label: "Visão geral", exact: true },
        { href: "/evolucao/competicoes", label: "Competições" },
        { href: "/evolucao/saltos", label: "Saltos" },
        { href: "/evolucao/medalhas", label: "Medalhas" },
        { href: "/evolucao/recordes", label: "Recordes" },
        { href: "/evolucao/metas", label: "Metas 2027" },
        { href: "/evolucao/indices", label: "Índices" },
        { href: "/evolucao/diario", label: "Diário" },
        { href: "/evolucao/relatorio", label: "Relatório" },
      ]}
    />
  );
}
