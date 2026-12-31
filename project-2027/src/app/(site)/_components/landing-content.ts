import { APP_NAME, FORMER_NAME, SHOW_FORMER_NAME } from "@/lib/brand";
import type { TourItem } from "./feature-tour";

/**
 * Textos da página inicial. Tudo aqui descreve funções que já existem no app: nada de depoimentos,
 * avaliações ou números inventados. As telas são capturas reais do app com dados de exemplo.
 */

export const SLOGAN = "Sua melhor versão começa hoje.";

export const DESCRIPTION =
  "Treinos no seu nível, alimentação saudável, hidratação, sono e hábitos organizados num só app, com lembretes na hora certa. Grátis, no iPhone, no Android e no computador.";

export const TOUR: TourItem[] = [
  {
    id: "hoje",
    tab: "Hoje",
    title: "Seu dia em uma tela",
    text: "Água e alimentação no alto da tela e a sua rotina por horário: treino, compromissos, tarefas e a próxima refeição. O dia inteiro fica a um toque.",
    points: ["Toque num horário para abrir os detalhes, iniciar o treino ou registrar a refeição", "Água em um toque e ações rápidas: refeição, check-in, tarefa e compromisso", "Painel personalizável: mostre só o que importa"],
    image: { src: "/landing/tela-hoje.webp", alt: `Tela Hoje do ${APP_NAME} com água, alimentação e a rotina do dia (dados de exemplo)` },
  },
  {
    id: "treino",
    tab: "Treino",
    title: "A ficha do seu instrutor, no seu celular",
    text: "Cadastre exatamente o treino que você recebeu da academia ou do personal (fichas A, B, C... com séries, repetições e cargas) ou importe de outro app, foto, captura de tela ou PDF. Treinos prontos são só uma opção.",
    points: ["Importação por texto, foto, captura de tela ou PDF, com revisão antes de salvar", "Carga planejada e realizada em cada série, com descanso automático", "Recordes, evolução de cada exercício e lembrete com a ficha do dia"],
    image: { src: "/landing/tela-treino.webp", alt: `Tela Treino do ${APP_NAME} com a ficha da semana e os exercícios (dados de exemplo)` },
  },
  {
    id: "alimentacao",
    tab: "Alimentação",
    title: "Comer bem sem complicar",
    text: "Plano da semana em um toque, com mais de 200 receitas saudáveis. Filtre por rápidas, baratas ou sem fogão e troque qualquer refeição por outra opção.",
    points: ["Respeita alergias e os alimentos que você não come", "Lista de compras automática do plano da semana", "Diário alimentar com a tabela TACO e controle de hidratação"],
    image: { src: "/landing/tela-alimentacao.webp", alt: `Tela de receitas do ${APP_NAME} com filtros e sugestões saudáveis (dados de exemplo)` },
  },
  {
    id: "lembretes",
    tab: "Lembretes",
    title: "Lembretes na hora certa",
    text: "Água, refeições, treino, alongamento, sono e hábitos, mesmo com o app fechado. Pule ou adie um lembrete só por hoje.",
    points: ["Notificações no iPhone e no Android com o app instalado", "Lembretes de hoje: pular ou adiar em um toque", "Horário silencioso e limite de lembretes por dia"],
    image: { src: "/landing/tela-lembretes.webp", alt: `Tela Lembretes de hoje do ${APP_NAME} com opções de pular e adiar (dados de exemplo)` },
  },
  {
    id: "evolucao",
    tab: "Evolução",
    title: "Veja a sua constância crescer",
    text: "Relatórios, metas e recordes mostram o quanto você já avançou. Os pontos valorizam a organização e a constância, inclusive nos dias de descanso.",
    points: ["Relatórios da semana e do mês, com PDF", "Metas, recordes pessoais e conquistas", "Ranking opcional, só para adultos: aparece um apelido sorteado, nunca o seu nome"],
    image: { src: "/landing/tela-evolucao.webp", alt: `Tela Evolução do ${APP_NAME} com constância, metas e conquistas (dados de exemplo)` },
  },
  {
    id: "assistente",
    tab: "Assistente",
    title: "Ajuda quando você precisar",
    text: "Pergunte sobre o seu treino, a sua alimentação e a sua rotina. O assistente responde com base nos dados do app.",
    points: ["Respostas a partir do seu plano e dos seus registros", "Só cria uma tarefa depois que você confirma", "Segue as regras de idade e de segurança do app"],
    image: { src: "/landing/tela-assistente.webp", alt: `Tela do assistente do ${APP_NAME} respondendo sobre o treino do dia (dados de exemplo)` },
  },
];

export const STEPS = [
  { title: "Crie sua conta em 1 minuto", text: "Só e-mail e data de nascimento. Você entra com um código enviado ao e-mail, sem senha para lembrar." },
  { title: "Comece pelo que importa", text: "Registre água, treinos, refeições e sono desde o primeiro dia. Objetivos, rotina e preferências você conta quando quiser." },
  { title: "Veja a evolução", text: "Lembretes na hora certa, relatórios da semana e conquistas mostram o quanto você já avançou." },
];

/** Planos. O Premium ainda não está à venda: nenhuma cobrança é feita (ver `lib/plans`). */
export const PRICING = {
  free: {
    name: "Free",
    price: "R$ 0",
    period: "para sempre",
    points: [
      "Treinos e fichas do seu instrutor, com importação por foto ou PDF",
      "Plano alimentar da semana, 200+ receitas e lista de compras",
      "Hidratação, sono, hábitos e lembretes no celular",
      "Evolução, relatórios da semana e do mês e conquistas",
      "Assistente no modo básico, com os seus dados do app",
    ],
  },
  premium: {
    name: "Premium",
    price: "R$ 19,90",
    period: "por mês (previsto)",
    status: "Em breve · ainda sem cobrança",
    points: [
      "Tudo do Free",
      "Personalização avançada",
      "IA avançada no assistente, com limite diário de uso e só para maiores de 18 anos",
      "Relatórios completos",
      "Automações inteligentes",
      "Integrações avançadas",
    ],
    note: "O Premium ainda não está à venda. Quando estiver, avisaremos antes, e nada do que é gratuito hoje deixa de ser.",
  },
} as const;

export type Faq = { q: string; a: string };

export const FAQ: Faq[] = [
  { q: `O ${APP_NAME} é gratuito?`, a: "Sim. Criar a conta e usar o app é gratuito e sem anúncios." },
  {
    q: "Vai existir um plano pago?",
    a: "Está previsto o Premium, por R$ 19,90 por mês, com recursos extras. Ele ainda não está à venda e nenhuma cobrança é feita. Quando for lançado, avisaremos antes, e tudo o que é gratuito hoje continua gratuito.",
  },
  {
    q: "Como eu entro no app?",
    a: "Com o seu e-mail: enviamos um código de 6 dígitos, válido por 10 minutos e de uso único. Não há senha para lembrar. Também dá para entrar com o Google.",
  },
  {
    q: "Preciso baixar na App Store ou no Google Play?",
    a: `Não. O ${APP_NAME} funciona direto no navegador e pode ser instalado na tela inicial do celular, como um aplicativo. Instalado, ele abre em tela cheia e pode enviar lembretes.`,
  },
  {
    q: "Os lembretes chegam com o app fechado?",
    a: "Sim, depois de instalar o app e permitir as notificações em Ajustes › Lembretes. No iPhone, as notificações funcionam com o app instalado na Tela de Início (iOS 16.4 ou mais recente). Você escolhe o que recebe e pode definir um horário silencioso.",
  },
  {
    q: "Posso usar a ficha que recebi da minha academia ou do personal?",
    a: "Sim, e esse é o jeito principal de usar o app. Cadastre os exercícios, séries, repetições, cargas, descanso e observações exatamente como estão na sua ficha, ou importe de outro aplicativo, de uma foto, de uma captura de tela ou de um PDF. Você confere tudo antes de salvar, e o app não troca nem gera treinos no lugar da ficha do seu instrutor.",
  },
  {
    q: "Preciso de academia?",
    a: "Não. Há planos para academia, para treinar em casa sem equipamento, aeróbicos ao ar livre, alongamento e mobilidade, do nível iniciante ao avançado.",
  },
  {
    q: "Quem pode usar?",
    a: "Pessoas a partir de 13 anos. De 13 a 17 anos, o cadastro pede a autorização do responsável legal, que pode acompanhar a conta pelo painel da família, e o app segue regras próprias para a idade: nada de dietas restritivas, contagem de calorias ou metas de emagrecimento.",
  },
  {
    q: "Como os meus dados de saúde são protegidos?",
    a: "Cada conta é isolada e só você acessa os seus registros. O acesso é por código de uso único enviado ao seu e-mail, o banco de dados fica no Brasil (São Paulo) e não há anúncios nem venda de dados. Em Ajustes › Seus dados, você baixa uma cópia de tudo ou exclui a conta quando quiser.",
  },
  // O Google pede que a página inicial explique para que o app acessa a conta de quem o conecta.
  {
    q: "Para que serve conectar a minha conta Google?",
    a: "É opcional. Entrar com o Google usa o seu nome e o seu e-mail para abrir a sua conta, sem digitar código. Conectar o Google Agenda, à parte, mostra os seus eventos ao lado dos treinos e das refeições e envia para lá só os compromissos que você escolher. Esses dados não vão para anúncios, e você desconecta quando quiser em Ajustes. Os detalhes estão na seção 6 da Política de Privacidade.",
  },
  {
    q: "O app substitui médico, nutricionista ou profissional de educação física?",
    a: `Não. O ${APP_NAME} oferece orientações gerais de bem-estar e ajuda a organizar a rotina. Em caso de dor, sintomas ou condições de saúde, procure um profissional.`,
  },
  ...(SHOW_FORMER_NAME
    ? [{ q: `O ${FORMER_NAME} mudou de nome?`, a: `Sim. O ${FORMER_NAME} agora é ${APP_NAME}: o mesmo app, no mesmo endereço, com as mesmas contas e o mesmo histórico. Quem já usa entra do mesmo jeito e não precisa refazer nada.` }]
    : []),
  { q: "Posso usar no computador?", a: "Sim. Funciona em qualquer navegador atualizado. No Chrome e no Edge, também dá para instalar no computador." },
];

/** Dados estruturados (schema.org) para buscadores: o app gratuito e as perguntas frequentes. */
export function structuredData(baseUrl: string) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: APP_NAME,
      ...(SHOW_FORMER_NAME && { alternateName: FORMER_NAME }),
      url: baseUrl,
      description: DESCRIPTION,
      applicationCategory: "HealthApplication",
      operatingSystem: "iOS, Android, Windows, macOS, Linux (navegador)",
      inLanguage: "pt-BR",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "BRL" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
    },
  ];
}
