import { SubNav } from "@/components/ui/sub-nav";

export function TreinoNav() {
  return (
    <SubNav
      id="treino"
      items={[
        { href: "/treino", label: "Hoje", exact: true },
        { href: "/treino/fichas", label: "Fichas" },
        { href: "/treino/historico", label: "Histórico" },
        { href: "/treino/exercicios", label: "Exercícios" },
        { href: "/treino/evolucao", label: "Evolução" },
      ]}
    />
  );
}
