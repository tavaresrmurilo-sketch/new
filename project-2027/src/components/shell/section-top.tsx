import type { ComponentType, ReactNode } from "react";
import { AgendaNav } from "@/app/(app)/agenda/_components/agenda-nav";
import { EvoNav } from "@/app/(app)/evolucao/_components/evo-nav";
import { NutriNav } from "@/app/(app)/nutricao/_components/nutri-nav";
import { RecNav } from "@/app/(app)/recuperacao/_components/rec-nav";
import { TreinoNav } from "@/app/(app)/treino/_components/treino-nav";
import { PageHeader } from "@/components/ui/page-header";

type Top = { eyebrow: string; title: string; subtitle?: string; Nav?: ComponentType };

const TOPS = {
  "/agenda": { eyebrow: "Organização", title: "Agenda", subtitle: "Compromissos, treinos, refeições e tarefas em um só calendário.", Nav: AgendaNav },
  "/treino": { eyebrow: "Movimento", title: "Treino", subtitle: "Força, condicionamento e mobilidade no seu ritmo — na academia, em casa ou ao ar livre.", Nav: TreinoNav },
  "/nutricao": { eyebrow: "Nutrição", title: "Alimentação", subtitle: "Comida de verdade, suficiente e variada: planeje a semana, registre o que comeu e mantenha a hidratação em dia.", Nav: NutriNav },
  "/evolucao": { eyebrow: "Evolução", title: "Sua evolução", subtitle: "Constância, metas e recordes, sempre em relação a você.", Nav: EvoNav },
  "/recuperacao": { eyebrow: "Recuperação", title: "Sono e recuperação", subtitle: "Treino bom depende de descanso bom. Registre como você está e acompanhe sono, água e dias de descanso.", Nav: RecNav },
  "/notificacoes": { eyebrow: "Central", title: "Notificações" },
  "/convites": { eyebrow: "Convites", title: "Convidar amigos" },
  "/ajuda": { eyebrow: "Ajuda", title: "Central de ajuda", subtitle: "Passo a passo de cada função, perguntas frequentes e contato com a equipe." },
  "/ajustes": { eyebrow: "Configurações", title: "Ajustes", subtitle: "Seu perfil, objetivos, rotina, preferências e segurança da conta." },
} satisfies Record<string, Top>;

export type SectionPath = keyof typeof TOPS;

export function isSection(path: string): path is SectionPath {
  return Object.hasOwn(TOPS, path);
}

/**
 * O alto de uma tela principal: título e abas internas. A tela de verdade e a estrutura que aparece enquanto ela
 * carrega (route-skeleton.tsx) usam o mesmo, então o título já chega pronto e nada muda de lugar.
 */
export function SectionTop({ path, subtitle, actions }: { path: SectionPath; subtitle?: ReactNode; actions?: ReactNode }) {
  const { Nav, ...top }: Top = TOPS[path];
  return (
    <>
      <PageHeader eyebrow={top.eyebrow} title={top.title} subtitle={subtitle ?? top.subtitle} actions={actions} />
      {Nav && <Nav />}
    </>
  );
}

/** Só as abas internas da seção, para as telas dentro dela (o título é de cada tela). */
export function SectionTabs({ path }: { path: SectionPath }) {
  const { Nav }: Top = TOPS[path];
  return Nav ? <Nav /> : null;
}
