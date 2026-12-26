import type { ComponentType, ReactNode } from "react";
import { AgendaNav } from "@/app/(app)/agenda/_components/agenda-nav";
import { EvoNav } from "@/app/(app)/evolucao/_components/evo-nav";
import { NutriNav } from "@/app/(app)/nutricao/_components/nutri-nav";
import { RecNav } from "@/app/(app)/recuperacao/_components/rec-nav";
import { TreinoNav } from "@/app/(app)/treino/_components/treino-nav";
import { BackLink } from "@/components/ui/back-link";
import { PageHeader } from "@/components/ui/page-header";

type Top = { eyebrow: string; title: string; subtitle?: string; Nav?: ComponentType; back?: { href: string; label: string } };

/** As telas principais: cada uma tem a própria estrutura (route-skeleton.tsx). */
const MAIN = {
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

/** As telas de dentro com título fixo: as que mostram as abas da seção e as que começam com "‹ Voltar". */
const INNER = {
  "/agenda/rotina": { eyebrow: "Organização", title: "Rotina e hábitos", subtitle: "Horários que organizam o seu dia e os hábitos que sustentam a sua saúde.", Nav: AgendaNav },
  "/agenda/tarefas": { eyebrow: "Organização", title: "Tarefas", Nav: AgendaNav },
  "/evolucao/conquistas": { eyebrow: "Evolução", title: "Conquistas", subtitle: "Níveis, missões e medalhas que valorizam a constância — inclusive os dias de descanso. Nada aqui premia peso, dieta ou treinar todos os dias.", Nav: EvoNav },
  "/evolucao/diario": { eyebrow: "Evolução", title: "Diário", subtitle: "Escrever sobre o seu dia ajuda a enxergar padrões, celebrar conquistas e ajustar a rotina.", Nav: EvoNav },
  "/evolucao/metas": { eyebrow: "Evolução", title: "Metas", subtitle: "Metas claras, com prazo e medida, transformam intenção em hábito. Comece pequeno e ajuste quando precisar.", Nav: EvoNav },
  "/evolucao/ranking": { eyebrow: "Evolução", title: "Pontos e ranking", subtitle: "Pontos por organização e constância, contados pelos seus registros. Descansar vale o mesmo que treinar, e o dia tem um teto.", Nav: EvoNav },
  "/evolucao/recordes": { eyebrow: "Evolução", title: "Recordes", subtitle: "Suas melhores marcas: as que você registra (corrida, prancha, flexibilidade, cargas) e as calculadas dos seus treinos.", Nav: EvoNav },
  "/evolucao/relatorio": { eyebrow: "Evolução", title: "Relatório", subtitle: "Um resumo honesto do período, feito só com o que você registrou.", Nav: EvoNav },
  "/nutricao/agua": { eyebrow: "Nutrição", title: "Hidratação", subtitle: "Registre em um toque ou por voz, acompanhe a semana e ajuste a meta e os seus recipientes.", Nav: NutriNav },
  "/nutricao/compras": { eyebrow: "Nutrição", title: "Compras", subtitle: "Monte a lista à mão, com o que falta nas receitas ou a partir das refeições planejadas.", Nav: NutriNav },
  "/nutricao/diario": { eyebrow: "Nutrição", title: "Diário alimentar", Nav: NutriNav },
  "/nutricao/geladeira": { eyebrow: "Nutrição", title: "Geladeira", subtitle: "O que você tem em casa. As sugestões de refeições e a lista de compras partem daqui.", Nav: NutriNav },
  "/nutricao/historico": { eyebrow: "Alimentação", title: "Histórico de refeições", subtitle: "O que você planejou e comeu nos últimos dias. Só aparece o que você registrou.", Nav: NutriNav },
  "/nutricao/mes": { eyebrow: "Alimentação", title: "Planejamento do mês", subtitle: "Veja o mês inteiro e preencha os horários vazios com receitas variadas, sempre respeitando alergias e preferências.", Nav: NutriNav },
  "/nutricao/receitas": { eyebrow: "Nutrição", title: "Receitas", subtitle: "Práticas, variadas e pensadas para quem treina. A barra mostra quantos ingredientes você já tem.", Nav: NutriNav },
  "/recuperacao/mobilidade": { eyebrow: "Recuperação", title: "Mobilidade", subtitle: "Rotinas guiadas com cronômetro para preparar o corpo antes do treino e ajudar na recuperação. Movimentos suaves: se doer, pare.", Nav: RecNav },
  "/recuperacao/sono": { eyebrow: "Recuperação", title: "Sono", Nav: RecNav },
  "/treino/evolucao": { eyebrow: "Treino", title: "Evolução de força", subtitle: "Carga, volume e frequência a partir dos seus registros. Progrida aos poucos e com supervisão.", Nav: TreinoNav },
  "/treino/exercicios": { eyebrow: "Treino", title: "Exercícios", subtitle: "Musculação, treinos em casa, aeróbicos e alongamentos. Toque para ver a demonstração, a execução, os cuidados e as alternativas.", Nav: TreinoNav },
  "/treino/fichas": { eyebrow: "Treino", title: "Fichas", subtitle: "Cadastre exatamente o treino que você recebeu da academia ou do personal: fichas A, B, C... com séries, repetições, cargas e descanso.", Nav: TreinoNav },
  "/treino/historico": { eyebrow: "Treino", title: "Histórico", subtitle: "Todos os treinos que você registrou, mês a mês.", Nav: TreinoNav },
  "/treino/importar": { eyebrow: "Fichas", title: "Importar ficha", subtitle: "Traga o treino que você recebeu da academia ou do personal. Você confere e corrige tudo antes de salvar; nada é trocado ou gerado automaticamente.", back: { href: "/treino/fichas", label: "Fichas" } },
  "/ajuda/contato": { eyebrow: "Suporte", title: "Falar com a equipe", subtitle: "Dúvidas, problemas, sugestões ou elogios. Você acompanha a resposta em Ajuda › Minhas solicitações.", back: { href: "/ajuda", label: "Central de ajuda" } },
  "/ajuda/solicitacoes": { eyebrow: "Suporte", title: "Minhas solicitações", subtitle: "Acompanhe as respostas da equipe.", back: { href: "/ajuda", label: "Central de ajuda" } },
  "/ajustes/lembretes": { eyebrow: "Notificações", title: "Lembretes de hoje", subtitle: "Ajuste só o dia de hoje: adie ou pule um lembrete. Os horários de sempre ficam em Ajustes › Notificações.", back: { href: "/ajustes#notificacoes", label: "Ajustes" } },
} satisfies Record<string, Top>;

export type SectionPath = keyof typeof MAIN;
export type InnerPath = keyof typeof INNER;
export type TopPath = SectionPath | InnerPath;

const TOPS: Record<TopPath, Top> = { ...MAIN, ...INNER };

export function isSection(path: string): path is SectionPath {
  return Object.hasOwn(MAIN, path);
}

export function hasFixedTop(path: string): path is TopPath {
  return Object.hasOwn(TOPS, path);
}

/** Textos com um pedaço que depende da pessoa. Na estrutura, só esse pedaço fica marcado até os dados chegarem. */
export const foodDiarySubtitle = (detail: string) => `O que você comeu nos últimos 14 dias, ${detail}.`;
export const sleepSubtitle = (hours: string) =>
  `A referência para a sua idade é de ${hours} horas por noite. Dormir bem melhora a disposição, o humor, a concentração e a recuperação dos treinos.`;

/**
 * O alto de uma tela: "‹ Voltar" ou as abas internas, e o título. A tela de verdade e a estrutura que aparece enquanto
 * ela carrega (route-skeleton.tsx) usam o mesmo, então o título já chega pronto e as abas não mudam de lugar.
 */
export function SectionTop({ path, title, subtitle, actions }: { path: TopPath; title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  const { Nav, back, ...top } = TOPS[path];
  return (
    <>
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <PageHeader eyebrow={top.eyebrow} title={title ?? top.title} subtitle={subtitle ?? top.subtitle} actions={actions} />
      {Nav && <Nav />}
    </>
  );
}
