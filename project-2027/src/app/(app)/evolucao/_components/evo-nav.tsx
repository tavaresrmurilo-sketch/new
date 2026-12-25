import { SubNav } from "@/components/ui/sub-nav";

export function EvoNav() {
  return (
    <SubNav
      id="evolucao"
      items={[
        { href: "/evolucao", label: "Visão geral", exact: true },
        { href: "/evolucao/ranking", label: "Pontos e ranking" },
        { href: "/evolucao/conquistas", label: "Conquistas" },
        { href: "/evolucao/metas", label: "Metas" },
        { href: "/evolucao/recordes", label: "Recordes" },
        { href: "/evolucao/diario", label: "Diário" },
        { href: "/evolucao/relatorio", label: "Relatório" },
      ]}
    />
  );
}
