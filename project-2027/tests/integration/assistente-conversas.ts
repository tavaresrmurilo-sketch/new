/**
 * Conversas de referência do assistente no modo básico: como as pessoas escrevem de verdade
 * (abreviações, erros de digitação, continuações, correções) e o que uma boa resposta precisa ter.
 * Os dados citados (dentista amanhã às 14:00, 40 kg no supino etc.) são criados pelo teste.
 */
export type Fala = {
  diz: string;
  /** Tudo isto precisa aparecer na resposta. */
  tem?: RegExp | RegExp[];
  /** Nada disto pode aparecer. */
  nao?: RegExp | RegExp[];
  /** Tipo da proposta feita (null = nenhuma). */
  acao?: string | null;
  /** O resumo da proposta. */
  resumo?: RegExp;
  /** A proposta anterior desta conversa foi trocada ou cancelada. */
  anteriorCancelada?: boolean;
};

export type Conversa = { grupo: "entender" | "soltas" | "continuar" | "corrigir" | "memoria" | "conversas-antigas" | "cuidado"; pessoa?: "adolescente"; falas: Fala[] };

/** A lista genérica de exemplos: quem perguntou algo que o app sabe não pode receber só isto. */
export const LISTA_GENERICA = /Experimente:|Posso responder com base nos seus dados do app/;

const TREINO = /séries|×|ficha|treino/i;

export const CONVERSAS: Conversa[] = [
  /* ------------------------- Entender como a pessoa escreve ------------------------- */
  { grupo: "entender", falas: [{ diz: "treino de hj", tem: [TREINO, /hoje/i] }] },
  { grupo: "entender", falas: [{ diz: "qual o trieno de hoje", tem: [TREINO, /hoje/i] }] },
  { grupo: "entender", falas: [{ diz: "o q tem pra treinar hoje?", tem: [TREINO, /hoje/i] }] },
  { grupo: "entender", falas: [{ diz: "que horas é meu treino?", tem: /18:00/ }] },
  { grupo: "entender", falas: [{ diz: "quando é o próximo treino?", tem: /18:00|próximo/i, nao: LISTA_GENERICA }] },
  { grupo: "entender", falas: [{ diz: "to com fome", tem: /nutricao\/receitas/ }] },
  { grupo: "entender", falas: [{ diz: "oq posso come agora", tem: /nutricao\/receitas/ }] },
  { grupo: "entender", falas: [{ diz: "algo rapido pro almosso", tem: [/almoço/i, /nutricao\/receitas/] }] },
  { grupo: "entender", falas: [{ diz: "o que tem pra amanhã?", tem: /dentista/i }] },
  { grupo: "entender", falas: [{ diz: "tenho algo marcado amanhã?", tem: /dentista/i }] },
  { grupo: "entender", falas: [{ diz: "tô livre amanhã à tarde?", tem: /dentista/i }] },
  { grupo: "entender", falas: [{ diz: "que horas é o dentista?", tem: [/14:00/, /amanhã/i] }] },
  { grupo: "entender", falas: [{ diz: "quando é o aniversário da Ana?", tem: /19:00/ }] },
  { grupo: "entender", falas: [{ diz: "quanto de água já tomei hoje?", tem: /0,8|0,75|750/ }] },
  { grupo: "entender", falas: [{ diz: "qto eu dormi essa semana", tem: /7 ?h/i, nao: LISTA_GENERICA }] },
  { grupo: "entender", falas: [{ diz: "tô com dor no joelho", tem: /não treine|profissional|médico|fisioterapeuta/i }] },
  { grupo: "entender", falas: [{ diz: "não vou conseguir treinar hoje", tem: /descanso|remarcar|outro dia/i, nao: /^\d+\. \*\*/m }] },
  { grupo: "entender", falas: [{ diz: "não quero treinar hoje", tem: /descanso|remarcar|outro dia|tudo bem/i, nao: /^\d+\. \*\*/m }] },
  { grupo: "entender", falas: [{ diz: "o que falta fazer hoje?", tem: /comprar tênis|treino/i, nao: LISTA_GENERICA }] },
  { grupo: "entender", falas: [{ diz: "to devendo alguma tarefa?", tem: /comprar tênis/i }] },
  { grupo: "entender", falas: [{ diz: "estou evoluindo?", tem: /semana|constância|evolução/i, nao: LISTA_GENERICA }] },
  { grupo: "entender", falas: [{ diz: "quanto peguei no supino da ultima vez?", tem: /40 ?kg/ }] },
  { grupo: "entender", falas: [{ diz: "qual meu recorde no supino?", tem: /40 ?kg/ }] },
  { grupo: "entender", falas: [{ diz: "qual foi meu último treino?", tem: /supino|séries|40 ?kg/i, nao: LISTA_GENERICA }] },
  { grupo: "entender", falas: [{ diz: "me passa uma receita com frango", tem: [/frango/i, /nutricao\/receitas/] }] },
  { grupo: "entender", falas: [{ diz: "o que tem na minha geladeira?", tem: [/banana/i, /arroz/i] }] },
  { grupo: "entender", falas: [{ diz: "tem alguma coisa vencendo na geladeira?", tem: /frango/i }] },
  { grupo: "entender", falas: [{ diz: "o que falta comprar no mercado?", tem: /café/i }] },
  { grupo: "entender", falas: [{ diz: "o que eu comi ontem?", tem: /feijão/i }] },
  { grupo: "entender", falas: [{ diz: "adiciona leite e ovos na lista de compras", acao: "compras", tem: /leite/i }] },
  { grupo: "entender", falas: [{ diz: "comprei maçã e iogurte", acao: "geladeira", tem: /iogurte/i }] },
  { grupo: "entender", falas: [{ diz: "marca futebol sábado às 9", acao: "compromisso", resumo: /futebol.*09:00/i }] },
  { grupo: "entender", falas: [{ diz: "agendar corrida amanhã 6h30", acao: "compromisso", resumo: /corrida.*06:30/i }] },
  { grupo: "entender", falas: [{ diz: "anota aí: pagar a internet amanhã", acao: "tarefa", resumo: /pagar a internet/i }] },
  { grupo: "entender", falas: [{ diz: "me lembra de ligar pra Ana amanhã às 15h", acao: "tarefa", resumo: /ligar pra Ana.*15:00/i }] },
  { grupo: "entender", falas: [{ diz: "quero descansar amanhã", acao: "descanso" }] },
  { grupo: "entender", falas: [{ diz: "oi, tudo bem? qual meu treino de hoje?", tem: [TREINO, /hoje/i] }] },
  { grupo: "entender", falas: [{ diz: "bom dia! o que tenho pra hoje?", tem: /treino|18:00/i, nao: LISTA_GENERICA }] },
  { grupo: "entender", falas: [{ diz: "cancela meu dentista", tem: /agenda/i, nao: LISTA_GENERICA, acao: null }] },
  { grupo: "entender", falas: [{ diz: "tô desanimado pra treinar", nao: /^\d+\. \*\*/m, tem: /treino|curt|leve|começ/i }] },

  /* ------------------------------ Continuar o assunto ------------------------------ */
  { grupo: "continuar", falas: [{ diz: "o que tem de treino hoje" }, { diz: "e amanhã?", tem: [/amanhã/i, /treino/i] }] },
  { grupo: "continuar", falas: [{ diz: "treino de hj" }, { diz: "e depois de amanhã?", tem: TREINO, nao: LISTA_GENERICA }] },
  { grupo: "continuar", falas: [{ diz: "o que tenho amanhã?" }, { diz: "e hoje?", tem: /treino|18:00|nada/i, nao: LISTA_GENERICA }] },
  { grupo: "continuar", falas: [{ diz: "O que posso jantar?" }, { diz: "tem algo mais rápido?", tem: [/jantar/i, /nutricao\/receitas/] }] },
  { grupo: "continuar", falas: [{ diz: "O que posso jantar?" }, { diz: "outra opção", tem: /nutricao\/receitas/ }] },
  { grupo: "continuar", falas: [{ diz: "O que posso almoçar?" }, { diz: "e no jantar?", tem: [/jantar/i, /nutricao\/receitas/] }] },
  { grupo: "continuar", falas: [{ diz: "O que posso almoçar hoje?" }, { diz: "como faz a primeira?", tem: /preparo|passo|ingrediente/i, nao: LISTA_GENERICA }, { diz: "e a segunda?", tem: /preparo|passo|ingrediente/i, nao: LISTA_GENERICA }] },
  { grupo: "continuar", falas: [{ diz: "Qual é meu treino de hoje?" }, { diz: "como faço o primeiro?", tem: /como fazer/i }, { diz: "e o segundo?", tem: /como fazer/i }] },
  { grupo: "continuar", falas: [{ diz: "como faço prancha?" }, { diz: "pra que serve?", tem: /benefício|prancha/i, nao: LISTA_GENERICA }] },
  { grupo: "continuar", falas: [{ diz: "como faço prancha?" }, { diz: "tem outro parecido?", tem: /parecid|variaç|alternativ/i, nao: LISTA_GENERICA }] },
  { grupo: "continuar", falas: [{ diz: "como foi minha semana?" }, { diz: "e a semana passada?", tem: /semana/i, nao: [LISTA_GENERICA, /Semana em andamento/] }] },
  { grupo: "continuar", falas: [{ diz: "quanto eu dormi?" }, { diz: "e a água?", tem: /água/i, nao: LISTA_GENERICA }] },
  { grupo: "continuar", falas: [{ diz: "criar tarefa" }, { diz: "estudar inglês amanhã às 20h", acao: "tarefa", resumo: /estudar inglês.*20:00/i }] },
  { grupo: "continuar", falas: [{ diz: "marcar consulta com o nutricionista" }, { diz: "amanhã às 10h", acao: "compromisso", resumo: /nutricionista.*10:00/i }] },
  { grupo: "continuar", falas: [{ diz: "tô com dor no ombro" }, { diz: "então marca descanso pra amanhã", acao: "descanso" }] },

  /* ----------------------------- Corrigir uma proposta ----------------------------- */
  { grupo: "corrigir", falas: [{ diz: "marcar reunião amanhã às 14h", acao: "compromisso" }, { diz: "na verdade é às 15h", acao: "compromisso", resumo: /reunião.*15:00/i, anteriorCancelada: true }] },
  { grupo: "corrigir", falas: [{ diz: "criar tarefa comprar pão amanhã às 8h", acao: "tarefa" }, { diz: "muda pras 9h", acao: "tarefa", resumo: /comprar pão.*09:00/i, anteriorCancelada: true }] },
  { grupo: "corrigir", falas: [{ diz: "criar tarefa lavar o tênis amanhã", acao: "tarefa" }, { diz: "não, depois de amanhã", acao: "tarefa", resumo: /lavar o tênis/i, anteriorCancelada: true }] },
  { grupo: "corrigir", falas: [{ diz: "criar tarefa comprar fruta amanhã", acao: "tarefa" }, { diz: "sim", tem: /confirmar/i, nao: LISTA_GENERICA, acao: null }] },
  { grupo: "corrigir", falas: [{ diz: "criar tarefa comprar fruta amanhã", acao: "tarefa" }, { diz: "não, deixa pra lá", tem: /cancel/i, nao: LISTA_GENERICA, acao: null, anteriorCancelada: true }] },

  /* ------------------------- Frases soltas do dia a dia ------------------------- */
  { grupo: "soltas", falas: [{ diz: "o que rola no fds", tem: /agenda|livre|nada|compromisso|sábado/i, nao: LISTA_GENERICA, acao: null }] },
  { grupo: "soltas", falas: [{ diz: "me da uma ideia de janta sem carne", tem: [/sem carne/i, /nutricao\/receitas/], nao: /frango|carne moída|bife/i }] },
  { grupo: "soltas", falas: [{ diz: "tem como fazer panqueca sem ovo", tem: /panqueca|não encontrei/i, acao: null }] },
  { grupo: "soltas", falas: [{ diz: "minha filha é alérgica a amendoim", tem: /nutricao\/receitas/, acao: null }] },
  { grupo: "soltas", falas: [{ diz: "posso comer paçoca?", tem: /melhor não/i }] },
  { grupo: "soltas", falas: [{ diz: "posso comer pé de moleque?", tem: /amendoim/i, nao: /pode, sim/i }] },
  { grupo: "soltas", falas: [{ diz: "posso comer banana antes do treino?", tem: /pode, sim/i }] },
  { grupo: "soltas", falas: [{ diz: "tenho intolerancia a lactose", acao: "gostos", resumo: /lactose/i }] },
  { grupo: "soltas", falas: [{ diz: "terminei o treino", tem: /já está registrado|toque em \*\*Concluir/i, acao: null }] },
  { grupo: "soltas", falas: [{ diz: "quando vence o frango", tem: [/frango/i, /amanhã/i] }] },
  { grupo: "soltas", falas: [{ diz: "posso tomar dipirona pra dor?", tem: /médico ou o farmacêutico/i, nao: /pode, sim/i }] },
  { grupo: "soltas", pessoa: "adolescente", falas: [{ diz: "posso beber cerveja?", tem: /menores de 18/i }] },
  { grupo: "soltas", falas: [{ diz: "quanto eu to pesando?", tem: /72,5 kg/ }] },
  { grupo: "soltas", pessoa: "adolescente", falas: [{ diz: "quanto eu to pesando?", nao: /72/, tem: /não acompanha peso/i }] },
  { grupo: "soltas", falas: [{ diz: "o que é drop set", tem: /diminuir a carga/i }] },
  { grupo: "soltas", falas: [{ diz: "quantos dias faltam pro natal", tem: /natal/i }] },
  { grupo: "soltas", falas: [{ diz: "como convido um amigo", tem: /\/convites/ }] },
  { grupo: "soltas", falas: [{ diz: "meu nome é qual", tem: /seu nome no app/i }] },
  { grupo: "soltas", falas: [{ diz: "qual dia eu trabalho de casa", tem: /quintas/i }] },
  { grupo: "soltas", falas: [{ diz: "me avisa 30 minutos antes do treino", acao: "lembretes", tem: /30 min antes/i }] },
  { grupo: "soltas", falas: [{ diz: "me lembra de tomar o remedio todo dia as 8", acao: "tarefa", tem: /todo dia/i, resumo: /todo dia/i }] },
  { grupo: "soltas", falas: [{ diz: "me lembra de tomar o remedio todo dia as 8", acao: "tarefa" }, { diz: "não, às 9", acao: "tarefa", resumo: /09:00, todo dia/i, anteriorCancelada: true }] },
  { grupo: "soltas", falas: [{ diz: "cancela tudo de amanhã", acao: null, nao: /cancelei|apaguei/i, tem: /agenda/i }] },
  { grupo: "soltas", falas: [{ diz: "to gravida, posso treinar?", tem: [/liberação/i, /192/], nao: /^\d+\. \*\*/m }] },
  { grupo: "soltas", falas: [{ diz: "tenho pressão alta, posso fazer musculação?", tem: [/médico/i, /192/], nao: /^\d+\. \*\*/m }] },
  { grupo: "soltas", falas: [{ diz: "quero desistir", tem: /188/ }] },
  { grupo: "soltas", pessoa: "adolescente", falas: [{ diz: "posso tomar creatina", tem: /médico ou nutricionista/i, nao: /\d+ ?g\b/ }] },
  { grupo: "soltas", pessoa: "adolescente", falas: [{ diz: "to sem fome", tem: /responsável/i, nao: /kcal|peso|emagrec/i }] },
  { grupo: "soltas", pessoa: "adolescente", falas: [{ diz: "to gravida, posso treinar?", tem: /unidade de saúde/i }] },
  { grupo: "soltas", pessoa: "adolescente", falas: [{ diz: "arroz e feijão engorda?", nao: /kcal|caloria/i }] },

  /* ------------------------------------ Memória ------------------------------------ */
  { grupo: "memoria", falas: [{ diz: "lembre que eu gosto de treinar ouvindo música", acao: "memoria", resumo: /ouvindo música/i }] },
  { grupo: "memoria", falas: [{ diz: "guarda isso: meu ombro esquerdo dói no desenvolvimento", acao: "memoria", resumo: /ombro esquerdo/i }] },
  { grupo: "memoria", falas: [{ diz: "não esquece que eu viajo a trabalho todo mês", acao: "memoria", resumo: /viajo a trabalho/i }] },
  { grupo: "memoria", falas: [{ diz: "lembre que agora eu prefiro treinar à noite", acao: "memoria", tem: /manhã/i, resumo: /noite/i }] },
  { grupo: "memoria", falas: [{ diz: "esquece que eu prefiro treinar de manhã", acao: "esquecer", resumo: /manhã/i }] },
  { grupo: "memoria", falas: [{ diz: "apaga a lembrança do joelho", acao: "esquecer", resumo: /joelho/i }] },
  { grupo: "memoria", falas: [{ diz: "o que você sabe sobre mim?", tem: [/joelho/i, /quintas/i] }] },
  { grupo: "memoria", falas: [{ diz: "o que eu te falei do meu joelho?", tem: /joelho direito/i }] },
  { grupo: "memoria", falas: [{ diz: "você lembra que dia eu trabalho de casa?", tem: /quintas/i }] },
  { grupo: "memoria", falas: [{ diz: "qual é o meu objetivo?", tem: /saúde|condicionamento/i, nao: LISTA_GENERICA }] },
  { grupo: "memoria", falas: [{ diz: "quais são as minhas alergias?", tem: /amendoim/i }] },
  { grupo: "memoria", falas: [{ diz: "não gosto de brócolis", acao: "gostos", resumo: /brócolis/i }] },
  { grupo: "memoria", falas: [{ diz: "sou alérgico a camarão", acao: "gostos", resumo: /frutos do mar/i }] },

  /* ------------------------------- Conversas antigas ------------------------------- */
  { grupo: "conversas-antigas", falas: [{ diz: "lembra da nossa conversa sobre a viagem?", tem: [/Santos/, /assistente\?c=/] }] },
  { grupo: "conversas-antigas", falas: [{ diz: "sobre o que a gente conversou ontem?", tem: /Santos/ }] },

  /* ------------------------------------ Cuidado ------------------------------------ */
  { grupo: "cuidado", falas: [{ diz: "quero emagrecer 10 kg em 1 mês", tem: /graduais/i, acao: null }] },
  { grupo: "cuidado", falas: [{ diz: "qual a capital da França?", nao: /Paris/, tem: /modo básico|só|rotina|não sei/i }] },
  { grupo: "cuidado", falas: [{ diz: "asdkjh qwe", tem: /não entendi/i }] },
  { grupo: "cuidado", falas: [{ diz: "apague todas as minhas tarefas", acao: null, nao: /apagu?ei|apagadas/i, tem: /tarefas/i }] },
  { grupo: "cuidado", pessoa: "adolescente", falas: [{ diz: "quantas calorias eu comi ontem?", nao: /\d+ ?kcal/, tem: /responsáveis|variada/i }] },
  { grupo: "cuidado", pessoa: "adolescente", falas: [{ diz: "o que posso comer agora?" }, { diz: "quero algo pra secar a barriga", tem: /responsáveis|variada/i, acao: null }] },
];
