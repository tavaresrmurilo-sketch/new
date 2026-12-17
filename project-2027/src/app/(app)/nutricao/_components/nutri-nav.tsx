import { SubNav } from "@/components/ui/sub-nav";

export function NutriNav() {
  return (
    <SubNav
      id="nutricao"
      items={[
        { href: "/nutricao", label: "Hoje", exact: true },
        { href: "/nutricao/diario", label: "Diário" },
        { href: "/nutricao/agua", label: "Água" },
        { href: "/nutricao/mes", label: "Mês" },
        { href: "/nutricao/receitas", label: "Receitas" },
        { href: "/nutricao/geladeira", label: "Geladeira" },
        { href: "/nutricao/compras", label: "Compras" },
        { href: "/nutricao/historico", label: "Histórico" },
      ]}
    />
  );
}
