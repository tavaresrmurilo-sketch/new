import { APP_NAME, FORMER_NAME } from "@/lib/brand";

/**
 * Central de ajuda: artigos passo a passo e perguntas frequentes (módulo puro). Os textos
 * descrevem só o que o app faz de verdade; cada artigo leva à tela certa ("Ir para a tela").
 */

export const HELP_CATEGORIES = {
  primeiros: "Primeiros passos",
  treino: "Treino",
  alimentacao: "Alimentação",
  recuperacao: "Água, sono e recuperação",
  notificacoes: "Notificações e lembretes",
  conta: "Conta, privacidade e segurança",
} as const;

export type HelpCategory = keyof typeof HELP_CATEGORIES;

export type HelpArticle = {
  slug: string;
  category: HelpCategory;
  title: string;
  summary: string;
  /** Passo a passo, na ordem. */
  steps: string[];
  tips?: string[];
  /** Botão para abrir a tela de que o artigo fala. */
  action?: { href: string; label: string };
  /** Palavras extras para a busca. */
  keywords?: string;
};

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: "instalar-no-iphone",
    category: "primeiros",
    title: "Instalar o app no iPhone",
    summary: `Coloque o ${APP_NAME} na Tela de Início para abrir em tela cheia e receber notificações.`,
    steps: [
      `Abra o ${APP_NAME} no Safari.`,
      "Toque em Compartilhar (o quadrado com a seta para cima).",
      "Escolha “Adicionar à Tela de Início” e confirme.",
      "Abra o app pelo novo ícone e entre na sua conta.",
    ],
    tips: [
      "As notificações no iPhone só funcionam no app aberto pela Tela de Início, com iOS 16.4 ou mais novo.",
      "Se você instalar duas vezes no mesmo aparelho, cada instalação com notificações ativas recebe os lembretes. Para receber uma vez só, desative as notificações em uma delas.",
    ],
    keywords: "ios safari tela de inicio atalho icone instalar pwa",
  },
  {
    slug: "instalar-no-android",
    category: "primeiros",
    title: "Instalar o app no Android",
    summary: "Instale pelo Chrome para abrir em tela cheia, como um app comum.",
    steps: [
      `Abra o ${APP_NAME} no Chrome.`,
      "Toque em “Instalar agora” na página inicial ou, no menu ⋮, em “Instalar app” (ou “Adicionar à tela inicial”).",
      "Confirme. O ícone aparece na tela inicial e na gaveta de apps.",
    ],
    tips: ["Se o Chrome não oferecer a instalação, atualize o navegador e tente de novo."],
    keywords: "android chrome instalar app tela inicial pwa",
  },
  {
    slug: "nome-novo",
    category: "primeiros",
    title: `O ${FORMER_NAME} agora é ${APP_NAME}`,
    summary: "É o mesmo app, no mesmo endereço. Sua conta, sua forma de entrar, seu histórico, suas preferências e seus pontos não mudam. O passo a passo é só para trocar o ícone no iPhone, se você quiser.",
    steps: [
      "Com internet, abra o app pelo ícone antigo e confira se tudo o que você registrou aparece.",
      "No Safari, abra o mesmo endereço, toque em Compartilhar e em “Adicionar à Tela de Início”.",
      "Abra pelo ícone novo, entre na sua conta e ative as notificações em Ajustes › Notificações.",
      "Apague o ícone antigo.",
    ],
    tips: [
      "No Android e no computador não é preciso fazer nada: o navegador troca o nome e o ícone depois que você abre o app. Se aparecer um pedido para atualizar o app, confirme.",
      "No iPhone, a troca é opcional: com o ícone antigo, o app e os lembretes funcionam do mesmo jeito, só com o nome anterior embaixo dele.",
      "Enquanto os dois ícones tiverem as notificações ativas, cada lembrete chega duas vezes.",
    ],
    keywords: "nome antigo mudou mudanca marca nexvita project 2027 icone logo atualizar iphone android antigo novo",
  },
  {
    slug: "personalizar-o-app",
    category: "primeiros",
    title: "Personalizar o app em 1 minuto",
    summary: "Conte seus objetivos, dias de treino e preferências de alimentação num passo a passo opcional.",
    steps: [
      "Em Ajustes, toque em “Personalizar em 1 minuto” (nos primeiros dias, o atalho também aparece na tela Hoje).",
      "Escolha até 3 objetivos, onde e quando você treina e o que gosta ou não de comer. Nada é obrigatório.",
      "Toque em “Continuar”: cada etapa fica salva. Para parar no meio, use “Salvar e sair”.",
      "No fim, confira o resumo, toque em uma linha se quiser mudar e depois em “Começar”.",
    ],
    tips: ["As respostas mudam as sugestões de refeição, os treinos prontos e os horários dos lembretes. Dá para refazer quando quiser, e nada do seu histórico é apagado."],
    action: { href: "/personalizar", label: "Personalizar agora" },
    keywords: "configuracao inicial objetivos preferencias rotina comecar onboarding",
  },
  {
    slug: "personalizar-o-painel",
    category: "primeiros",
    title: "Personalizar a tela Hoje",
    summary: "Água e alimentação no alto, a rotina do dia por horário e, embaixo, o acompanhamento que você escolher.",
    steps: [
      "No fim da tela Hoje, toque em “Personalizar o painel”.",
      "Ligue ou desligue o que quiser ver: água, alimentação, treino, sono, compromissos, tarefas, hábitos e os outros cartões.",
      "Em “Acompanhamento”, use as setas para mudar a ordem. Depois, salve.",
    ],
    tips: [
      "Na rotina, toque em um item para abrir os detalhes e as ações: iniciar o treino, registrar a refeição, concluir a tarefa.",
      "À vista ficam os seus compromissos e a próxima refeição. “Ver o dia inteiro” mostra tudo, do acordar ao dormir.",
      "O que está escondido não carrega dados, e a tela abre mais rápido.",
    ],
    action: { href: "/hoje", label: "Abrir a tela Hoje" },
    keywords: "painel cartoes dashboard ordem esconder rotina linha do tempo horario",
  },
  {
    slug: "pontos-e-ranking",
    category: "primeiros",
    title: "Pontos e ranking",
    summary: "Como os pontos são contados e o que aparece no ranking opcional.",
    steps: [
      "Na tela Hoje, toque nos seus pontos (o símbolo dourado) ou abra Evolução › Pontos.",
      "Veja de onde vêm: treino ou descanso, água, refeições, hábitos e tarefas, sono e check-in, e o dia planejado. Cada dia vale até 100.",
      "Acompanhe a semana, que soma os seus cinco melhores dias: dois dias de folga não mudam nada.",
      "Se tiver 18 anos ou mais e quiser comparar, toque em “Participar do ranking”. O app sorteia um apelido, e você pode sortear outro ou sair quando quiser.",
    ],
    tips: [
      "Descansar vale o mesmo que treinar. Peso, medidas, cargas e calorias nunca contam pontos.",
      "No ranking aparecem só o apelido, a posição e os pontos. Quem tem menos de 18 anos acompanha a própria pontuação e não entra no ranking.",
    ],
    action: { href: "/evolucao/ranking", label: "Ver meus pontos" },
    keywords: "pontuacao xp nivel ranking posicao apelido classificacao comparar simbolo dourado",
  },
  {
    slug: "cadastrar-ficha",
    category: "treino",
    title: "Cadastrar a ficha da academia",
    summary: "Monte o treino exatamente como recebeu do instrutor ou personal: fichas A, B, C… com séries, cargas e observações.",
    steps: [
      "Abra Treino › Fichas e toque em “Nova”.",
      "Dê um nome (ex.: Treino A), escolha os dias da semana e, se quiser, um horário próprio para essa ficha.",
      "Toque em “Adicionar exercício” e escreva o nome como está na sua ficha (o app sugere exercícios da biblioteca).",
      "Informe séries, repetições, carga em kg e descanso. Se cada série for diferente (ex.: 12/10/8 com 20/22,5/25 kg), marque “Diferente em cada série”.",
      "Anote as observações do instrutor e salve. Depois, use as setas para reorganizar ou o botão de duplicar para repetir um exercício.",
    ],
    tips: [
      "Quando o nome corresponde a um exercício da biblioteca, a demonstração aparece sem trocar o nome da sua ficha.",
      "O app nunca troca nem gera a ficha do seu instrutor sozinho.",
    ],
    action: { href: "/treino/fichas", label: "Abrir minhas fichas" },
    keywords: "ficha treino abc personal instrutor series repeticoes carga kg exercicio",
  },
  {
    slug: "importar-ficha",
    category: "treino",
    title: "Importar uma ficha (texto, foto, captura ou PDF)",
    summary: "Traga a ficha de outro app ou do papel e confira tudo antes de salvar.",
    steps: [
      "Abra Treino › Fichas › Importar.",
      "Escolha a origem: colar o texto, foto ou captura de tela (uma ou várias), arquivo PDF, ou começar do zero.",
      "Confira o que foi encontrado. O sinal verde é leitura segura; o laranja pede a sua conferência e mostra o trecho da foto. Toque num exercício para corrigir nome, séries, repetições, carga, descanso e observações.",
      "Exercícios e fichas repetidos são apontados: você decide se junta as séries, remove ou deixa assim.",
      "Toque em “Salvar” para criar as fichas.",
    ],
    tips: [
      "A foto e o PDF são lidos no próprio celular (sem enviar o arquivo para ninguém), inclusive o PDF digitalizado. Folha inteira, de frente e com boa luz dá o melhor resultado.",
      "Nada é salvo antes da sua revisão. Se precisar parar no meio, ela fica guardada só neste aparelho por três dias.",
      "Com o assistente de IA ativo e permitido para você, também dá para pedir a leitura por IA.",
    ],
    action: { href: "/treino/importar", label: "Importar ficha" },
    keywords: "importar ocr foto print captura pdf texto outro app digitalizado escaneado scanner repetido duplicado duvida",
  },
  {
    slug: "treino-ao-vivo",
    category: "treino",
    title: "Fazer o treino com a ficha",
    summary: "Siga a ficha série por série, com o planejado ao lado do que você fez.",
    steps: [
      "Em Treino, toque em “Começar treino” (na página da ficha, “Iniciar”).",
      "O exercício atual aparece como “Agora”. A coluna “Meta” mostra a carga e as repetições planejadas, e “Última vez” mostra o que você fez antes.",
      "Ajuste a carga e as repetições digitando ou com − e +. A carga vale também para as séries seguintes. Toque em ✓ para concluir a série: o descanso começa sozinho e mostra o próximo passo.",
      "Aparelho ocupado? Marque uma série de outro exercício: “Agora” passa a ser ele, e o que ficou para trás volta no fim.",
      "Séries por tempo (como prancha) têm “Contar”: alguns segundos para se posicionar e a contagem na tela.",
      "Use a pausa se precisar parar e toque em “Concluir” no fim. O resumo compara cada exercício com a última vez.",
      "Se quiser levar as cargas de hoje para a ficha, marque “Atualizar a ficha com as cargas de hoje” ao concluir.",
    ],
    tips: ["Mudar a carga durante o treino não altera a ficha, a não ser que você peça ao concluir."],
    action: { href: "/treino", label: "Abrir o treino" },
    keywords: "sessao treino ao vivo series descanso cronometro concluir carga",
  },
  {
    slug: "evolucao-e-relatorios",
    category: "treino",
    title: "Ver a sua evolução e os relatórios",
    summary: "Gráficos de cargas, repetições, frequência e desempenho, por exercício e por período.",
    steps: [
      "Em Treino › Evolução, escolha o período: 12 semanas, 6 meses, 1 ano ou tudo.",
      "Escolha um exercício para ver a carga e as repetições treino a treino. Toque no gráfico para ler os valores.",
      "Em Evolução › Relatório, veja a semana, o mês, 3 meses ou o ano, com treinos, água, sono e hábitos, e baixe em PDF se quiser.",
      "Prefere perguntar? No Assistente, escreva “evoluí no supino?”, “quantos treinos fiz este mês?” ou “há quanto tempo não treino perna?”.",
    ],
    tips: [
      "Só entram as séries que você marcou como feitas em treinos concluídos.",
      "“1RM estimado” é um cálculo a partir da carga e das repetições: serve para comparar, não é um peso para tentar.",
    ],
    action: { href: "/treino/evolucao", label: "Ver a evolução" },
    keywords: "evolucao progresso grafico relatorio pdf carga repeticoes frequencia desempenho recorde mes ano semana",
  },
  {
    slug: "lembrete-da-ficha",
    category: "treino",
    title: "Lembrete no horário de cada ficha",
    summary: "Receba o aviso do treino no dia e no horário da ficha e abra o treino com um toque.",
    steps: [
      "Na ficha, escolha os dias da semana e, se quiser, um horário próprio.",
      "Em Ajustes › Notificações › Treino e movimento, deixe “Treino do dia” ligado e escolha com quanta antecedência avisar.",
      "No dia, toque na notificação: ela abre direto o treino da ficha.",
    ],
    tips: ["Os dias de academia da sua rotina seguem os dias das fichas ativas."],
    action: { href: "/ajustes#notif-treino", label: "Ajustar o lembrete do treino" },
    keywords: "lembrete treino horario ficha notificacao academia",
  },
  {
    slug: "link-do-profissional",
    category: "treino",
    title: "Dar acesso ao seu personal trainer",
    summary: "Um link seguro para o profissional ver e ajustar as suas fichas, sem precisar de conta.",
    steps: [
      "Abra Ajustes › Acesso do profissional e gere um link.",
      "Envie o link ao seu personal ou professor.",
      "Para encerrar o acesso, revogue o link na mesma tela.",
    ],
    tips: [
      "O profissional vê apenas o seu nome, as fichas e o histórico de treinos — nada de alimentação, agenda, sono ou conversas.",
      "As observações que você escreve ao concluir um treino aparecem para ele. As de menores de 18 anos, não.",
    ],
    action: { href: "/ajustes#profissional", label: "Abrir o acesso do profissional" },
    keywords: "personal professor instrutor link compartilhar ficha",
  },
  {
    slug: "planejar-a-semana",
    category: "alimentacao",
    title: "Planejar as refeições da semana",
    summary: "Monte a semana com receitas variadas que respeitam alergias e preferências.",
    steps: [
      "Abra Nutrição e toque em “Planejar a semana”.",
      "O app preenche só os horários vazios, sem repetir pratos em dias seguidos.",
      "Para trocar uma refeição, toque nela e escolha uma das alternativas.",
    ],
    tips: ["Cadastre alergias e alimentos que você não gosta em Ajustes › Alimentação: eles ficam fora das sugestões."],
    action: { href: "/nutricao", label: "Abrir Nutrição" },
    keywords: "cardapio plano refeicoes semana receitas alergia",
  },
  {
    slug: "diario-alimentar",
    category: "alimentacao",
    title: "Registrar o que você comeu",
    summary: "Diário alimentar com a tabela brasileira de alimentos, medidas caseiras e código de barras.",
    steps: [
      "Abra Nutrição › Diário.",
      "Busque o alimento pelo nome, leia o código de barras da embalagem ou registre à mão.",
      "Escolha a medida (colher, xícara, unidade…) e a refeição.",
    ],
    tips: ["Para menores de 18 anos, o app não mostra calorias."],
    action: { href: "/nutricao/diario", label: "Abrir o diário" },
    keywords: "diario alimentar taco codigo de barras calorias registrar comida",
  },
  {
    slug: "lista-de-compras",
    category: "alimentacao",
    title: "Lista de compras e “com o que tenho”",
    summary: "A lista nasce do seu plano, e a geladeira sugere o que preparar com o que você já tem.",
    steps: [
      "Abra Nutrição › Lista de compras para ver os ingredientes do plano da semana.",
      "Marque o que já comprou ou acrescente itens.",
      "Em Nutrição › Minha geladeira, cadastre o que tem em casa e veja receitas possíveis.",
    ],
    action: { href: "/nutricao/compras", label: "Abrir a lista de compras" },
    keywords: "lista compras mercado geladeira armario ingredientes",
  },
  {
    slug: "registrar-agua",
    category: "recuperacao",
    title: "Registrar a água do dia",
    summary: "Um toque por copo ou garrafa, com meta ajustada à sua idade.",
    steps: [
      "Na tela Hoje, toque em “Registrar” no cartão Água: ele soma o copo de sempre. Tocar no alto do cartão abre as outras quantidades e o registro por voz.",
      "Errou? Use “Desfazer”, no aviso que aparece ou nas outras quantidades.",
      "Para mudar a meta ou os recipientes, abra Nutrição › Água.",
    ],
    tips: ["Sem internet, o registro fica guardado no aparelho e sincroniza sozinho quando a conexão volta."],
    action: { href: "/nutricao/agua", label: "Abrir a água" },
    keywords: "agua hidratacao copo garrafa meta",
  },
  {
    slug: "sono-e-check-in",
    category: "recuperacao",
    title: "Sono e check-in de bem-estar",
    summary: "Registre como dormiu e como acordou para acompanhar a sua recuperação.",
    steps: [
      "Abra Recuperação.",
      "Registre o horário em que dormiu e acordou.",
      "Faça o check-in: energia, dor muscular, humor e estresse (leva uns 20 segundos).",
    ],
    tips: ["A referência de horas de sono muda conforme a idade."],
    action: { href: "/recuperacao", label: "Abrir Recuperação" },
    keywords: "sono dormir check-in disposicao recuperacao prontidao",
  },
  {
    slug: "ativar-notificacoes",
    category: "notificacoes",
    title: "Ativar as notificações",
    summary: "Receba os lembretes no celular mesmo com o app fechado.",
    steps: [
      "Abra Ajustes › Notificações.",
      "Toque em “Ativar notificações neste aparelho” e permita quando o aparelho perguntar.",
      "Toque em “Enviar teste” para conferir.",
    ],
    tips: [
      "No iPhone, abra o app pela Tela de Início (iOS 16.4 ou mais novo); no Safari comum não há notificações.",
      `Se você bloqueou sem querer: no Android, Configurações › Apps › Chrome (ou ${APP_NAME}) › Notificações; no iPhone, Ajustes › Notificações › ${APP_NAME}.`,
    ],
    action: { href: "/ajustes#notificacoes", label: "Abrir as notificações" },
    keywords: "notificacao push permitir ativar bloqueada nao chega",
  },
  {
    slug: "escolher-lembretes",
    category: "notificacoes",
    title: "Escolher lembretes e o resumo do dia",
    summary: "Ligue só o que faz sentido para você, com horário silencioso e limite por dia.",
    steps: [
      "Abra Ajustes › Notificações e role até “O que lembrar”.",
      "Em cada categoria (Treino, Alimentação, Hidratação, Sono, Hábitos, Agenda…), ligue ou desligue e ajuste os horários.",
      "Em Resumos, escolha o horário do resumo do dia e o que entra nele.",
      "Se quiser, ligue o horário silencioso e um limite de lembretes por dia. Salve.",
    ],
    tips: ["Para mudar só o dia de hoje, use “Lembretes de hoje”: dá para adiar ou pular um lembrete."],
    action: { href: "/ajustes#notif-resumos", label: "Ajustar os lembretes" },
    keywords: "lembretes resumo horario silencioso limite categorias",
  },
  {
    slug: "central-de-notificacoes",
    category: "notificacoes",
    title: "Central de notificações",
    summary: "Veja o histórico do que o app avisou, com lidas e não lidas.",
    steps: [
      "Abra Mais › Notificações (no computador, no menu ao lado). Um ponto verde em “Mais” avisa que há não lidas.",
      "Toque num aviso para abrir a tela dele; ele passa a contar como lido.",
      "Filtre por categoria ou por não lidas, e use “Marcar todas como lidas” quando quiser.",
    ],
    tips: ["O histórico fica guardado por até 90 dias. Um aviso repetido, como o da água, substitui o anterior ainda não lido."],
    action: { href: "/notificacoes", label: "Abrir a central" },
    keywords: "central notificacoes sino historico lidas nao lidas",
  },
  {
    slug: "seus-dados",
    category: "conta",
    title: "Exportar ou excluir os seus dados",
    summary: "Leve tudo com você ou apague a conta quando quiser.",
    steps: [
      "Abra Ajustes › Seus dados.",
      "“Exportar” baixa um arquivo com todos os seus registros.",
      "“Excluir conta” apaga a conta e todos os dados, depois da confirmação.",
    ],
    action: { href: "/ajustes#dados", label: "Abrir Seus dados" },
    keywords: "exportar excluir apagar conta lgpd dados",
  },
  {
    slug: "google-agenda",
    category: "conta",
    title: "Conectar ou desconectar o Google Agenda",
    summary: "O que o app lê do seu Google, como esconder os eventos e como retirar o acesso.",
    steps: [
      "Abra Ajustes › Integrações, confira o que o app vai ler e toque em “Conectar Google Agenda”.",
      "Escolha a conta e, na tela do Google, marque a permissão da agenda.",
      "Os eventos da sua agenda principal passam a aparecer em Hoje e na Agenda. Eles são lidos na hora e não ficam guardados no app.",
      "Para mandar um compromisso do app para o Google, ligue “Enviar para o Google Agenda” ao criá-lo.",
      "Para esconder os eventos sem desconectar, desligue “Mostrar eventos do Google na agenda” em Ajustes › Integrações.",
      "Para retirar o acesso, toque em “Desconectar Google Agenda”. Ele é cancelado no Google, e o e-mail e as credenciais são apagados daqui.",
    ],
    tips: [
      "Os compromissos que o app já criou continuam no seu Google Agenda. Apague-os por lá, se quiser.",
      "Os eventos não vão para a IA sem a sua autorização, em Ajustes › Assistente.",
      "Entrar com o Google é à parte: vincule ou desvincule a conta em Ajustes › Segurança. Também dá para retirar qualquer acesso em myaccount.google.com/permissions.",
      "Quem tem menos de 18 anos pode precisar da autorização do responsável, no painel da família.",
    ],
    action: { href: "/ajustes#integracoes", label: "Abrir Integrações" },
    keywords: "google agenda calendario conectar desconectar eventos compromissos permissao revogar apagar dados sincronizar",
  },
  {
    slug: "senha-e-aparelhos",
    category: "conta",
    title: "Acesso, senha e aparelhos conectados",
    summary: "Entre com o código enviado ao e-mail, crie uma senha se quiser e encerre o acesso em aparelhos que você não usa mais.",
    steps: [
      "Para entrar, digite seu e-mail em Entrar e use o código de 6 dígitos que chega na hora (vale 10 minutos).",
      "Quer uma senha também? Abra Ajustes › Segurança e crie ou troque a senha.",
      "Na lista de aparelhos, desconecte o que não reconhecer, ou saia de todos de uma vez.",
    ],
    tips: ["O código não chegou? Confira o spam e toque em “Reenviar código” depois de alguns segundos.", "Tem senha e esqueceu? Em Entrar, abra “Prefere entrar com a sua senha?” e toque em “Esqueci minha senha”."],
    action: { href: "/ajustes#seguranca", label: "Abrir Segurança" },
    keywords: "senha trocar esqueci aparelhos sessoes sair codigo acesso entrar email",
  },
  {
    slug: "privacidade",
    category: "conta",
    title: "Quem vê os seus dados",
    summary: "Seus registros são seus: veja o que cada pessoa ou serviço pode acessar.",
    steps: [
      "Só você vê seus treinos, refeições, sono, agenda e conversas com o assistente.",
      "O link do profissional mostra apenas fichas e histórico de treinos.",
      "A equipe do app só vê o que você escrever numa solicitação de suporte, além dos dados da conta (nome, e-mail e plano).",
      "O assistente com IA externa só é usado com o seu consentimento, em Ajustes › Assistente.",
    ],
    action: { href: "/privacidade", label: "Ler a Política de Privacidade" },
    keywords: "privacidade lgpd seguranca dados saude quem ve",
  },
  {
    slug: "assistente",
    category: "conta",
    title: "Usar o assistente",
    summary: "Pergunte do seu jeito sobre o dia, o treino e a alimentação; ele só cria ou muda algo depois que você confirma.",
    steps: [
      "Abra Assistente (ou o botão redondo no canto da tela).",
      "Escreva ou dite a pergunta, como “Qual é meu treino de hoje?” ou “O que posso comer agora?”.",
      "Pergunte também sobre os treinos que você já fez: “evoluí no supino?”, “onde estou parado?”, “quantos treinos fiz este mês?”.",
      "Continue a conversa sem repetir tudo: “e amanhã?”, “e no agachamento?”, “outra opção”, “como faz a primeira?”.",
      "Quando ele sugerir criar ou mudar algo, confira e toque em confirmar. Para corrigir antes, diga “não, às 16h”.",
    ],
    tips: [
      "Para ele guardar algo sobre você, diga “lembre que eu prefiro treinar de manhã”; para apagar, “esquece que eu prefiro treinar de manhã”.",
      "A memória do assistente pode ser vista, apagada e exportada em Ajustes › Assistente.",
      "Se a resposta falhar, toque em “Tentar de novo”: sua mensagem não se perde.",
    ],
    action: { href: "/assistente", label: "Abrir o assistente" },
    keywords: "assistente ia chat perguntar memoria voz evolucao historico",
  },
];

export type HelpFaq = { q: string; a: string };

export const HELP_FAQ: HelpFaq[] = [
  { q: `O ${APP_NAME} é gratuito?`, a: "Sim. Hoje todas as funções do app são gratuitas, sem cobrança." },
  {
    q: "O app substitui meu instrutor, médico ou nutricionista?",
    a: "Não. O app organiza a sua rotina e o que o profissional passou para você. Para dor, lesão ou qualquer condição de saúde, procure um profissional.",
  },
  { q: "Preciso de internet?", a: "Para abrir telas novas, sim. O que você registrar numa tela aberta (como séries do treino e água) é guardado e enviado sozinho quando a conexão volta." },
  { q: "Por que não vejo calorias?", a: "Para menores de 18 anos, o app não mostra calorias nem metas de peso, por cuidado com a saúde." },
  {
    q: "Não recebo notificações no iPhone. O que faço?",
    a: `Abra o app pelo ícone da Tela de Início (iOS 16.4 ou mais novo), ative em Ajustes › Notificações e permita. Confira também Ajustes do iPhone › Notificações › ${APP_NAME}.`,
  },
  {
    q: "Recebi o mesmo lembrete duas vezes.",
    a: "Cada lembrete sai uma única vez por aparelho com notificações ativas. Se o app está instalado duas vezes no mesmo celular, as duas instalações recebem: desative as notificações em uma delas.",
  },
  { q: "Mudei a carga durante o treino. A ficha muda?", a: "Não. A ficha só muda se, ao concluir o treino, você marcar “Atualizar a ficha com as cargas de hoje”." },
  { q: "A foto da minha ficha vai para algum servidor?", a: "Não. A leitura da foto é feita no próprio celular. Só o texto que você revisar e salvar fica na sua conta." },
  { q: "Como entro no app?", a: "Digite seu e-mail em Entrar e use o código de 6 dígitos que enviamos. Sem senha. Também dá para entrar com o Google." },
  { q: "Esqueci a senha.", a: "Você não precisa dela: entre com o código enviado ao e-mail. Para criar uma nova senha, use “Esqueci minha senha” em Entrar › “Prefere entrar com a sua senha?”." },
  { q: "Como apago minha conta?", a: "Em Ajustes › Seus dados › Excluir conta. Todos os seus dados são apagados." },
  { q: "Posso usar no computador?", a: "Sim, pelo navegador. No computador, o menu fica na lateral." },
];

/** Busca sem acentos nem maiúsculas em títulos, resumos, passos e palavras-chave. */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function searchHelp(query: string): { articles: HelpArticle[]; faq: HelpFaq[] } {
  const terms = normalizeSearch(query).split(" ").filter((t) => t.length >= 2);
  if (terms.length === 0) return { articles: [], faq: [] };
  const matches = (text: string) => {
    const hay = normalizeSearch(text);
    return terms.every((t) => hay.includes(t));
  };
  return {
    articles: HELP_ARTICLES.filter((a) => matches([a.title, a.summary, ...a.steps, ...(a.tips ?? []), a.keywords ?? ""].join(" "))),
    faq: HELP_FAQ.filter((f) => matches(`${f.q} ${f.a}`)),
  };
}

export function helpArticle(slug: string): HelpArticle | undefined {
  return HELP_ARTICLES.find((a) => a.slug === slug);
}

const HELP_STOP = new Set("como eu me o a os as um uma de da do das dos e em no na nos nas para pra que faco fazer faz posso consigo quero queria preciso onde qual quais quando app aplicativo nexvita project 2027 meu minha meus minhas seu sua isso aqui ajuda ajudar vejo ver fica ficam acho encontro mudo mudar usar uso".split(" "));
const helpTerms = (text: string) => normalizeSearch(text).split(" ").filter((t) => t.length >= 3 && !HELP_STOP.has(t));
/** Começo da palavra, para "importo", "importar" e "importação" contarem como a mesma. */
const helpStem = (t: string) => t.slice(0, Math.max(4, Math.min(6, t.length - 2)));

/** O artigo que mais combina com uma pergunta em texto livre, ou null quando nenhum fala disso. */
export function bestHelpArticle(question: string): HelpArticle | null {
  const terms = [...new Set(helpTerms(question).map(helpStem))];
  if (!terms.length) return null;
  const has = (text: string, stem: string) => normalizeSearch(text).split(" ").some((w) => w.startsWith(stem));
  let best: { article: HelpArticle; score: number } | null = null;
  for (const article of HELP_ARTICLES) {
    const score = terms.reduce((sum, t) => sum + (has(article.title, t) ? 3 : has(article.keywords ?? "", t) ? 2 : has(article.summary, t) ? 1 : 0), 0);
    if (score >= Math.max(2, terms.length) && (!best || score > best.score)) best = { article, score };
  }
  return best?.article ?? null;
}
