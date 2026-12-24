import type { Ask, Thread } from "./understand";

/**
 * Próximos passos que fazem sentido depois de uma resposta (botões abaixo dela). São frases que
 * `understand` entende no contexto da conversa: o teste confere uma por uma.
 */

const START = ["Qual é meu treino de hoje?", "O que falta fazer hoje?", "O que posso comer agora?"];

function after(last: Ask, thread: Thread): string[] {
  const recipes = thread.listed?.kind === "receitas" && thread.listed.items.length > 0;
  switch (last.do) {
    case "treino":
    case "treino-e-agenda":
      return [...(thread.listed?.kind === "exercicios" ? ["Como faz o primeiro?"] : []), "Como foi meu último treino?", "E amanhã?"];
    case "proximo-treino":
      return ["Qual é meu treino de hoje?", "Como foi meu último treino?"];
    case "ultimo-treino":
      return ["Compara com o anterior", "Qual é meu próximo treino?", "Como está minha evolução?"];
    case "carga":
      return ["Evoluí nesse exercício?", "Como faz?", "Quais são meus recordes?"];
    case "evolucao-exercicio":
      return ["E nos últimos 30 dias?", "Onde eu mais evoluí?", "Como faz?"];
    case "desempenho":
      return [last.focus === "parado" ? "Onde eu mais evoluí?" : "Onde estou parado?", "Quais são meus recordes?", "Qual músculo eu mais treino?"];
    case "numeros":
      return last.of === "exercicios" ? ["Evoluí no primeiro?", "Qual músculo eu mais treino?"] : [last.span?.text === "neste mês" ? "E no mês passado?" : "E neste mês?", "Quantas horas treinei?", "Que dia eu mais treino?"];
    case "musculos":
      return last.focus === "menos" ? ["Qual músculo eu mais treino?", "Qual é meu treino de hoje?"] : ["O que estou deixando de treinar?", "Qual é meu treino de hoje?"];
    case "ultima-vez":
      return last.exercise ? ["Evoluí nesse exercício?", "Qual é meu treino de hoje?"] : ["Qual é meu treino de hoje?", "Quantos treinos fiz neste mês?"];
    case "comparar-treinos":
      return ["Onde eu mais evoluí?", "Qual é meu próximo treino?"];
    case "treinos-feitos":
      return ["Compara meu último treino com o anterior", "Quantos treinos fiz neste mês?"];
    case "recordes":
      return ["Onde eu mais evoluí?", "Quantos treinos fiz neste mês?"];
    case "dias-preferidos":
      return [last.of === "dia" ? "Que horas eu costumo treinar?" : "Que dia eu mais treino?", "Qual é meu próximo treino?"];
    case "mes":
    case "peso":
      return ["Como foi meu último treino?", "Como está minha evolução?"];
    case "exercicios-de":
      return ["Como faz o primeiro?", "Monte uma ficha de treino para mim"];
    case "exercicio":
      return last.focus === "alternativas" ? ["Como faz o primeiro?"] : ["Tem outro parecido?", "Quais os cuidados?", "Quanto peguei nesse?"];
    case "refeicao":
    case "buscar-receita":
    case "receitas-com":
      return recipes ? ["Como faz a primeira?", "Outra opção", ...(last.do === "receitas-com" || last.quick ? [] : ["Algo mais rápido"])] : ["O que tem na geladeira?"];
    case "alimento":
    case "diario":
      return ["O que posso comer agora?", "O que tem na geladeira?"];
    case "ver-receita":
      return ["Coloca o que falta na lista", "Outra opção"];
    case "geladeira":
      return ["O que posso fazer com o que tenho?", "O que falta comprar?"];
    case "compras":
      return ["O que tem na geladeira?"];
    case "agenda":
    case "evento":
      return ["O que falta fazer hoje?", "E amanhã?"];
    case "tarefas":
    case "pendencias":
      return ["Organizar meu dia", "Quais são meus compromissos?"];
    case "organizar-dia":
    case "habitos":
      return ["O que falta fazer hoje?", "E amanhã?"];
    case "semana":
      return ["E a semana passada?", "Como está minha evolução?"];
    case "evolucao":
      return ["Onde eu mais evoluí?", "Como foi minha semana?", "Como foi meu último treino?"];
    case "sono":
    case "agua":
    case "recuperacao":
      return ["Como foi minha semana?", "Qual é meu treino de hoje?"];
    case "sem-treino":
      return ["Marcar descanso", "Qual é meu próximo treino?"];
    case "criar-compromisso":
      return last.missing === "data" ? ["Hoje", "Amanhã"] : [];
    case "rotina":
      return last.missing ? ["Segunda, quarta e sexta", "Terça e quinta"] : [];
    case "orientar":
      return last.about === "doente" ? ["Marcar descanso"] : last.about === "equipamento" ? ["Monte uma ficha de treino para mim"] : [];
    case "hoje":
      return START;
    case "ajuda":
      return last.slug || last.contact ? [] : START;
    default:
      return [];
  }
}

/** Até três frases para continuar a conversa; nenhuma quando há uma proposta esperando a pessoa. */
export function nextQuestions(thread: Thread): string[] {
  if (thread.proposals.length) return [];
  if (!thread.last || thread.latest === "social" || thread.latest === "nao-sei") return START;
  return after(thread.last, thread).slice(0, 3);
}
