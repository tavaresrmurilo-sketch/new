/**
 * Conteúdos criados automaticamente pela primeira versão do app (de uso pessoal, voltada a
 * saltos ornamentais) e que ainda podem existir em contas antigas. O app não muda nada sozinho:
 * mostra a sugestão e a pessoa decide trocar (o histórico é mantido) ou manter como está.
 */

/** Hábitos padrão antigos → equivalente universal (mesmo ícone, histórico preservado). */
export const LEGACY_HABITS: Record<string, { name: string; icon: string }> = {
  "Visualização dos saltos": { name: "Respiração e foco (5 min)", icon: "brain" },
};

/** Foco das fichas prontas antigas → descrição universal. */
export const LEGACY_PLAN_FOCUS: Record<string, string> = {
  "Impulsão, aterrissagem e posição corporal": "Potência de pernas, equilíbrio e core",
};

/** Rótulo antigo do marco pessoal. */
export const LEGACY_RETURN_LABELS: Record<string, string> = {
  "Retorno aos treinos na piscina": "Meu marco",
};

export type LegacyItem =
  | { kind: "habito"; id: string; from: string; to: string }
  | { kind: "ficha"; id: string; from: string; to: string; planName: string }
  | { kind: "marco"; from: string; to: string };

/**
 * Termos da versão pessoal que não podem aparecer em nenhum conteúdo padrão (hábitos, fichas,
 * receitas, rotinas, textos do assistente). Exercícios como "Salto vertical" são gerais e ficam.
 */
export const PERSONAL_TERMS = /saltos? ornamenta|trampolim|plataforma de salto|visualiza[çc][ãa]o dos saltos|sul-?americano|campeonato brasileiro|treinos na piscina|mergulh/i;

export function legacyHabitReplacement(name: string): { name: string; icon: string } | null {
  return LEGACY_HABITS[name.trim()] ?? null;
}
