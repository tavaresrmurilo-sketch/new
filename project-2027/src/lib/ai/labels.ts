/** Rótulos exibidos enquanto o assistente consulta os dados (compartilhado com o cliente). */
export const TOOL_LABEL: Record<string, string> = {
  ver_agenda: "Consultando a agenda",
  ver_tarefas: "Consultando as tarefas",
  ver_treino_do_dia: "Consultando o treino",
  sugerir_refeicoes: "Buscando receitas",
  receitas_com_ingredientes: "Buscando receitas",
  ver_receita: "Abrindo a receita",
  ver_geladeira: "Olhando a geladeira",
  ver_resumo_semanal: "Calculando a semana",
  ver_evolucao: "Consultando a evolução",
  ver_historico_de_treinos: "Consultando seus treinos",
  ver_evolucao_do_exercicio: "Consultando o exercício",
  ver_recuperacao: "Consultando a recuperação",
  propor_tarefa: "Preparando a tarefa",
  propor_compromisso: "Preparando o compromisso",
  propor_refeicao: "Preparando a refeição",
  propor_lista_de_compras: "Preparando a lista de compras",
  propor_itens_geladeira: "Preparando os itens",
  propor_descanso: "Preparando o descanso",
  ver_diario_alimentar: "Lendo o diário alimentar",
  buscar_exercicios: "Procurando exercícios",
  explicar_exercicio: "Abrindo o exercício",
  propor_ficha: "Montando a ficha",
  propor_rotina_treino: "Preparando a rotina de treino",
  propor_lembretes: "Preparando os lembretes",
  propor_lembranca: "Preparando a lembrança",
  propor_esquecer_lembranca: "Procurando a lembrança",
  propor_gostos: "Preparando suas preferências",
};

export type SuggestionIcon = "comida" | "cozinha" | "treino" | "agenda" | "tarefas" | "evolucao" | "exercicio" | "ficha";
export type Suggestion = { text: string; icon: SuggestionIcon };

/** As primeiras perguntas da tela do assistente. Com treinos registrados, a evolução do exercício mais feito entra no lugar do exemplo de execução. */
export function firstSuggestions(favorite: string | null): Suggestion[] {
  return [
    { text: "O que posso comer agora?", icon: "comida" },
    { text: "O que posso preparar com os ingredientes disponíveis?", icon: "cozinha" },
    { text: "Qual é meu treino de hoje?", icon: "treino" },
    { text: "Quais são meus compromissos?", icon: "agenda" },
    { text: "Como posso organizar meu dia?", icon: "tarefas" },
    { text: "Como foi minha evolução nesta semana?", icon: "evolucao" },
    favorite ? { text: `Minha evolução: ${favorite}`, icon: "evolucao" } : { text: "Como faço agachamento corretamente?", icon: "exercicio" },
    { text: "Monte uma ficha de treino para mim", icon: "ficha" },
  ];
}
