/**
 * Planos Free e Premium (arquitetura pronta para monetização futura). Por enquanto NENHUMA
 * funcionalidade é bloqueada: `PREMIUM_ENFORCED` é false e `hasFeature` libera tudo para todos.
 * Quando houver cobrança, basta ligar a verificação e integrar o meio de pagamento.
 */

export type PlanKey = "free" | "premium";

export type Entitlement =
  | "treinos_basicos"
  | "hidratacao"
  | "habitos"
  | "receitas"
  | "lembretes"
  | "historico_basico"
  | "personalizacao_avancada"
  | "ia_avancada"
  | "relatorios_completos"
  | "automacoes"
  | "integracoes_avancadas";

export const ENTITLEMENT_LABEL: Record<Entitlement, string> = {
  treinos_basicos: "Treinos e fichas",
  hidratacao: "Hidratação",
  habitos: "Hábitos",
  receitas: "Receitas e plano alimentar",
  lembretes: "Lembretes",
  historico_basico: "Histórico básico",
  personalizacao_avancada: "Personalização avançada",
  ia_avancada: "IA avançada",
  relatorios_completos: "Relatórios completos",
  automacoes: "Automações inteligentes",
  integracoes_avancadas: "Integrações avançadas",
};

export const PLANS: Record<PlanKey, { label: string; description: string; entitlements: Entitlement[] }> = {
  free: {
    label: "Free",
    description: "Tudo o que é essencial para cuidar da rotina.",
    entitlements: ["treinos_basicos", "hidratacao", "habitos", "receitas", "lembretes", "historico_basico"],
  },
  premium: {
    label: "Premium",
    description: "Recursos avançados por R$ 19,90/mês (em breve; cobrança ainda não ativada).",
    entitlements: [
      "treinos_basicos",
      "hidratacao",
      "habitos",
      "receitas",
      "lembretes",
      "historico_basico",
      "personalizacao_avancada",
      "ia_avancada",
      "relatorios_completos",
      "automacoes",
      "integracoes_avancadas",
    ],
  },
};

/** Preço previsto do Premium, só para exibição: não há meio de pagamento integrado. */
export const PREMIUM_PRICE_LABEL = "R$ 19,90/mês";

/** Enquanto não houver cobrança, nada é restringido. */
export const PREMIUM_ENFORCED = false;

export function isPlan(value: string): value is PlanKey {
  return value === "free" || value === "premium";
}

/** A pessoa tem acesso à funcionalidade? (Hoje: sempre sim.) */
export function hasFeature(plan: string, entitlement: Entitlement): boolean {
  if (!PREMIUM_ENFORCED) return true;
  return PLANS[isPlan(plan) ? plan : "free"].entitlements.includes(entitlement);
}
