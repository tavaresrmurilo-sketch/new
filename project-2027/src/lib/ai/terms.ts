/** Palavras de treino e alimentação que a pessoa encontra na ficha e pergunta o que são. */

type Term = { names: string[]; title: string; text: string };

const TERMS: Term[] = [
  { names: ["serie", "series"], title: "Série", text: "Um grupo de repetições feitas sem parar. “3 × 12” quer dizer 3 séries de 12 repetições, com descanso entre elas." },
  { names: ["repeticao", "repeticoes", "rep", "reps"], title: "Repetição", text: "Uma execução completa do movimento, na ida e na volta." },
  { names: ["drop set", "dropset"], title: "Drop set", text: "Terminar a série, diminuir a carga e continuar sem descanso. Cansa bastante: use só na última série e quando já dominar o exercício." },
  { names: ["bi set", "biset", "bi sets"], title: "Bi-set", text: "Dois exercícios seguidos, sem descanso entre eles. O descanso vem só depois do segundo." },
  { names: ["tri set", "triset"], title: "Tri-set", text: "Três exercícios seguidos, com descanso só no fim dos três." },
  { names: ["superset", "super set", "super serie", "superserie"], title: "Supersérie", text: "Dois exercícios seguidos, em geral de músculos opostos (peito e costas, por exemplo), com descanso só no fim." },
  { names: ["rir", "repeticoes em reserva", "repeticoes de reserva"], title: "RIR (repetições em reserva)", text: "Quantas repetições você ainda conseguiria fazer ao parar. RIR 2 quer dizer que sobravam duas." },
  { names: ["rpe", "pse", "esforco percebido", "percepcao de esforco"], title: "Esforço percebido", text: "Uma nota de 0 a 10 para o quanto o treino pesou. 6 ou 7 é um esforço moderado; 9 ou 10, quase o máximo." },
  { names: ["1rm", "rm", "1 rm", "repeticao maxima"], title: "1RM", text: "A maior carga que daria para levantar uma única vez. O app só estima esse número pelas suas séries: não é preciso testar o máximo." },
  { names: ["hiit", "treino intervalado"], title: "HIIT", text: "Tiros curtos e fortes alternados com pausas. É puxado: comece com poucos tiros, em um ou dois dias da semana." },
  { names: ["isometria", "isometrico", "exercicio isometrico"], title: "Isometria", text: "Sustentar a posição sem se mexer, como na prancha. Conta-se em segundos." },
  { names: ["cadencia", "tempo de execucao"], title: "Cadência", text: "A velocidade do movimento. Descer devagar, em dois ou três segundos, ajuda no controle." },
  { names: ["amplitude", "amplitude de movimento"], title: "Amplitude", text: "O quanto o movimento vai de um ponto ao outro. O melhor é usar a maior amplitude que você controla sem dor." },
  { names: ["deload", "semana de descarga", "semana leve"], title: "Semana leve (deload)", text: "Uma semana com menos carga ou menos séries para o corpo se recuperar depois de semanas puxadas." },
  { names: ["hipertrofia"], title: "Hipertrofia", text: "Aumento do tamanho dos músculos, com treino de força, comida suficiente e descanso." },
  { names: ["resistencia muscular"], title: "Resistência muscular", text: "A capacidade de repetir o movimento por mais tempo. Treina-se com mais repetições e menos carga." },
  { names: ["aerobico", "exercicio aerobico", "cardio"], title: "Aeróbico", text: "Atividade contínua que acelera o coração e a respiração, como caminhar, correr, pedalar ou nadar." },
  { names: ["mobilidade"], title: "Mobilidade", text: "A capacidade de mover as articulações com controle. Há sequências guiadas em [Mobilidade](/recuperacao/mobilidade)." },
  { names: ["descanso ativo"], title: "Descanso ativo", text: "Um dia sem treino pesado, com algo leve no lugar: caminhada, alongamento, bicicleta sem pressa." },
  { names: ["falha", "falha muscular", "treinar ate a falha"], title: "Falha", text: "Fazer repetições até não conseguir completar mais uma. Não é necessário para evoluir e pede cuidado: prefira parar uma ou duas antes." },
  { names: ["progressao de carga", "sobrecarga progressiva", "progressao"], title: "Progressão de carga", text: "Aumentar aos poucos o peso ou as repetições, só quando você completa tudo com boa técnica." },
  { names: ["volume", "volume de treino"], title: "Volume", text: "O total de trabalho do treino: séries × repetições × carga. O app soma isso para comparar as semanas." },
  { names: ["prontidao"], title: "Prontidão", text: "Uma nota de 0 a 100 feita com o seu check-in (sono, dor, cansaço e estresse). Ajuda a decidir entre treinar normal, leve ou descansar. Registre em [Recuperação](/recuperacao)." },
  { names: ["macro", "macros", "macronutrientes"], title: "Macronutrientes", text: "Carboidratos, proteínas e gorduras: os três dão energia e têm lugar em uma alimentação equilibrada." },
];

const byName = new Map(TERMS.flatMap((t) => t.names.map((n) => [n, t] as const)));

/** Nome sem acentos, em minúsculas ("drop set"); null quando não é um termo conhecido. */
export const findTerm = (name: string): Term | null => byName.get(name.replace(/-/g, " ").replace(/\b(?:o|a|um|uma)\b/g, " ").replace(/\s+/g, " ").trim()) ?? null;
