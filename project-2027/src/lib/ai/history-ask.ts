import { EXERCISE_LIBRARY, type MuscleGroup } from "@/lib/training/exercise-library";
import { bestExerciseMatch } from "@/lib/training/exercise-search";
import { findPastSpan, stepBack, twoMonths, type PastSpan } from "./past-span";
import type { Ask, Thread } from "./understand";

/**
 * Perguntas sobre os treinos que a pessoa já fez: a evolução num exercício, onde melhorou ou parou,
 * quantos treinos fez num período, há quanto tempo não treina um músculo, recordes, dias preferidos.
 * Funções puras, como o resto de `understand`: aqui nada é consultado.
 */
export type HistoryAsk =
  /** `sure`: o nome existe na biblioteca. Senão pode ser um exercício criado pela pessoa; se não for, vale `or`. */
  | { do: "evolucao-exercicio"; exercise: string; span: PastSpan | null; sure: boolean; or?: Ask }
  /** As marcas de todos os exercícios (ou de um grupo). `focus`: só o que subiu, parou ou caiu. */
  | { do: "desempenho"; focus: "subiu" | "parado" | "caiu" | null; group: MuscleGroup | null; span: PastSpan | null }
  /** `byMonth`: "em qual mês eu mais treinei?". */
  | { do: "numeros"; of: NumberOf; span: PastSpan | null; byMonth?: true }
  | { do: "musculos"; group: MuscleGroup | null; focus: "mais" | "menos" | null; span: PastSpan | null }
  | { do: "ultima-vez"; exercise: string | null; group: MuscleGroup | null }
  | { do: "comparar-treinos" }
  | { do: "treinos-feitos"; count: number | null; span: PastSpan | null }
  | { do: "recordes"; span: PastSpan | null }
  | { do: "dias-preferidos"; of: "dia" | "horario" };

export type NumberOf = "treinos" | "series" | "repeticoes" | "volume" | "tempo" | "exercicios";

export const MUSCLES: Array<[RegExp, MuscleGroup]> = [
  [/\b(?:gluteos?|bumbum|bunda)\b/, "gluteos"],
  [/\b(?:pernas?|coxas?|quadriceps|posterior|panturrilhas?|membros inferiores)\b/, "pernas"],
  [/\b(?:abdomen|abdominal|abdominais|barriga|core|lombar)\b/, "core"],
  [/\b(?:costas|dorsal|dorsais|trapezio)\b/, "costas"],
  [/\b(?:peito|peitoral|peitorais)\b/, "peito"],
  [/\b(?:ombros?)\b/, "ombros"],
  [/\b(?:bracos?|biceps|triceps|antebracos?)\b/, "bracos"],
  [/\b(?:cardio|aerobic\w+)\b/, "cardio"],
  [/\b(?:along\w+|mobilidade)\b/, "mobilidade"],
];

const words = (u: string) => u.split(" ").filter(Boolean);
const setOf = (text: string) => new Set(text.split(/\s+/));

/** Assuntos com resposta própria: nada aqui é sobre os treinos feitos. */
const OTHER_SUBJECT =
  /\b(?:com(?:i|er|endo|eu)|beb(?:i|er|endo|eu)|dorm\w+|sono|agua|copos?|calorias?|kcal|proteinas?|refeic\w+|receitas?|dieta|alimentac\w+|cardapio|habitos?|tarefas?|metas?|compromissos?|agenda|agendad\w+|humor|estres\w+|emagrec\w+|engord\w+|pesando|dinheiro|escola|provas?|lembret\w+|notificac\w+|lembrancas?)\b/;
/** Pede uma recomendação, não o que aconteceu ("quantas vezes devo treinar?"). */
const ADVICE = /\b(?:devo|deveria|posso|preciso|precisa|tenho que|tem que|hora (?:certa )?(?:de|para)|ideal|recomend\w+|seria|aconselh\w+|quero|queria|vou|vamos|monta\w*|cria\w*|para (?:evoluir|melhorar|aumentar|crescer|subir|ganhar))\b/;
const TRAINING = /\b(?:trein\w+|academia|musculacao|exercicios?|exercit\w+|series?|cargas?|repeticoes|reps|fichas?)\b/;

const GROWTH = /\b(?:evolu\w+|progred\w+|progress\w+|melhor(?:ei|ou|aram|ando|ar|a|o|amos)|aument\w+|sub(?:i|iu|iram|indo|ir|o)|cresc\w+|avanc(?:ei|ou|ando|aram)|ganh(?:ei|ou|ando|o)|mais (?:forte|peso|carga)|resultados?)\b/;
const STUCK = /\b(?:estagn\w+|parad[oa]s?|parou|pararam|travad[oa]s?|trav(?:ou|aram|ei|ando)|empac\w+|nao (?:saio|sai|saem|saiu) do lugar|nao (?:esta |estou |estao |consigo )?(?:evolu\w+|sub\w+|melhor\w+|progred\w+|aument\w+)|sem (?:evoluir|subir|melhorar|progredir)|mesm[oa] (?:carga|peso))\b/;
const DROPPED = /\b(?:pior(?:ei|ou|aram|ando|ar)|perd\w+ (?:a |de )?(?:forca|carga|rendimento|desempenho)|caiu|cairam|caindo|regred\w+|diminu\w+|baix(?:ei|ou|aram|ando))\b/;
const HOW_IS = /\bcomo (?:eu |e que |que )?(?:estou|esta|estao|vai|vao|vou|anda|andam|ando|tem (?:sido|ido)|foi|foram)\b|\b(?:estou|vou|ando) indo\b/;

/** Palavras das perguntas; o que sobra delas é o nome do exercício. */
const NOISE = setOf(
  `eu me meu minha meus minhas mim voce o a os as um uma uns umas e ou que qual quais quanto quantos quanta quantas como quando onde quem por no na nos nas do da dos das de em com para ao aos pela pelo pelas pelos
estou esta estao estava estavam estive ser foi fui foram era sou tem tenho tive tinha teve ha faz fazem fazia fazer fazendo fiz faco feito feita feitos feitas vai vou vao anda ando andam indo ido vem vindo
treino treinos treinar treinei treinando treinava academia musculacao exercicio exercicios movimento peguei pego pega pegar pegando pegava levantei levanto levantar levantando levantava uso usei usava usar usando consigo consegui
mostra mostrar mostre me ver veja vejo saber sabe sei quero queria diz dizer diga fala falar lembra gostaria
evolucao evolui evoluiu evoluindo evoluir evoluido evoluiram progresso progressos progredi progredindo progredir progrediu melhor melhorei melhorou melhorando melhorar melhoraram melhora melhoria aumento aumentei aumentou aumentando aumentar aumentaram subi subiu subindo subir subiram cresci cresceu crescendo crescer avancei avancou avancando ganhei ganhou ganhando ganho resultado resultados piorei piorou piorando perdi perdeu perdendo caiu cairam caindo parado parada parou pararam travei travou travado travada estagnado estagnada estagnei
historico grafico carga cargas peso pesos kg kgs quilos quilo marca marcas pessoal pessoais recorde recordes forca forte desempenho rendimento serie series repeticao repeticoes reps rep vez vezes media total maximo maxima
mais menos pior muito muita pouco pouca bem mal ja ainda agora antes depois hoje ontem ultima ultimas ultimo ultimos ultimamente sempre nunca nao sim so tambem ai la aqui entao assim mesmo realmente isso isto esse essa este esta desse dessa deste desta nesse nessa neste nesta ele ela
tempo dia dias semana semanas mes meses ano anos desde comecei comeco entre ate cada geral lugar saio sai saiu
compara compare comparar comparando comparado comparacao posso devo deveria preciso coloco colocar boto botar hora certa certo mudar progredir acrescentar vale pena sera`,
);

const ALSO_EXERCISE = /\b(?:abdominal|abdominais|panturrilhas?)\b/;

/** Um nome dito solto: exercício da biblioteca ou grupo muscular. */
function subjectIn(said: string): { exercise: string | null; group: MuscleGroup | null } {
  // "perna", "costas", "posterior de coxa": grupo. "abdominal" e "panturrilha" são exercícios da biblioteca.
  const muscle = MUSCLES.find(([re]) => re.test(said))?.[1] ?? null;
  const onlyMuscle = muscle !== null && !ALSO_EXERCISE.test(said) && !MUSCLES.reduce((rest, [re]) => rest.replace(new RegExp(re.source, "g"), " "), said).trim();
  const exercise = !onlyMuscle && words(said).length <= 6 && bestExerciseMatch(EXERCISE_LIBRARY, said) ? said : null;
  return { exercise, group: exercise ? null : muscle };
}

/** O nome do exercício ou do grupo muscular citado na frase (já sem o período). */
export function named(rest: string): { exercise: string | null; group: MuscleGroup | null; left: string } {
  const left = words(rest)
    .filter((w) => !NOISE.has(w))
    .join(" ");
  return left ? { ...subjectIn(left), left } : { exercise: null, group: null, left };
}

const groupsIn = (u: string) => MUSCLES.filter(([re]) => re.test(u)).length;
const COUNTS: Record<string, number> = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };

type Reading = { u: string; original: string; today: string; thread: Thread };

/** O exercício que está em assunto na conversa. */
export const inSubject = (last: Ask | null): string | null => (last?.do === "exercicio" ? last.name : last?.do === "carga" || last?.do === "evolucao-exercicio" || last?.do === "ultima-vez" ? last.exercise : null);

/* ------------------------- Continuação da conversa ------------------------- */

const SMALL = setOf("e a o os as de do da dos das para no na nos nas em entao tambem ja que tem por favor so mas ai com foi foram faz quanto tempo qual quais meu minha");

/** "e no mês passado?", "e no agachamento?", "e costas?": muda só o período, o exercício ou o músculo. */
export function sameHistory({ u, today, thread }: Omit<Reading, "original">): Ask | null {
  const last = thread.last;
  if (!last || words(u).length > 8) return null;
  const { span, rest } = findPastSpan(u, today);
  const left = words(rest).filter((w) => !SMALL.has(w));
  if ("span" in last) {
    if (span && !left.length) return { ...last, span };
    if (!span && left.length === 1 && /^(?:passad[oa]|anterior|retrasad[oa])$/.test(left[0]!)) {
      const back = stepBack(last.span ?? null, today);
      return back && { ...last, span: back };
    }
  }
  // "e o que menos treino?" depois de "qual músculo eu mais treino?".
  if (last.do === "musculos" && /\b(?:mais|menos)\b/.test(rest) && !left.filter((w) => !/^(?:mais|menos|trein\w+|eu|musculos?|grupos?)$/.test(w)).length) return { ...last, group: null, focus: /\bmenos\b/.test(rest) ? "menos" : "mais", span: span ?? last.span };
  if (last.do === "mes" && span?.start && !left.length) return { do: "mes", span };
  if (span || !left.length || left.length > 4 || /\b(?:como|fac[oa]|fazer|serve|treinar)\b/.test(u)) return null;
  const { exercise, group } = subjectIn(left.join(" "));
  if (!exercise && !group) return null;
  switch (last.do) {
    case "evolucao-exercicio":
    case "desempenho":
      return exercise ? { do: "evolucao-exercicio", exercise, span: last.span, sure: true } : { do: "desempenho", focus: null, group, span: last.span };
    case "carga":
    case "recordes":
      return exercise ? { do: "carga", exercise } : null;
    case "ultima-vez":
      return { do: "ultima-vez", exercise, group };
    case "musculos":
      return group ? { ...last, group, focus: null } : null;
    default:
      return null;
  }
}

/* --------------------------------- Perguntas --------------------------------- */

/** Dois treinos frente a frente: o último e o anterior da mesma ficha. */
function comparing(u: string, last: Ask | null): Ask | null {
  const two = /\bcompar\w+\b.*\btreinos?\b/.test(u) && !/\b(?:mes|meses|ano|anos|semanas)\b.*\bcom\b/.test(u);
  const better = /\b(?:treino|treinei|fui|foi|hoje)\b.*\b(?:melhor|pior|mais forte|mais pesado|render\w*|rendeu)\b.*\b(?:que|do que)\b.*\b(?:anterior|outro|passado|ultim[oa]|ontem|antes)\b/.test(u);
  const after = (last?.do === "ultimo-treino" || last?.do === "treinei" || last?.do === "treinos-feitos") && words(u).length <= 8 && (/\bcompar\w+\b/.test(u) || /\b(?:foi|fui) (?:melhor|pior)\b/.test(u));
  return two || better || after ? { do: "comparar-treinos" } : null;
}

/** "há quanto tempo não treino perna?", "quando fiz terra pela última vez?". */
function lastTime(u: string): Ask | null {
  const howLong = /\bquant[oa]s? (?:tempo|dias|semanas|meses)\b/.test(u);
  const since = (howLong || /\b(?:desde quando|que dia|quando)\b/.test(u)) && (howLong ? /\bnao (?:trein\w+|fac[oa]|fiz|vou|fui|apareco|malh\w+|exercit\w+)\b/ : /\bnao (?:trein(?:o|ei)|fac[oa]|fiz)\b/).test(u);
  const lastly = /\bultima vez\b/.test(u) && /\b(?:quando|qual|que dia|foi a)\b/.test(u) && !/\b(?:quanto|quantos|quantas|peguei|usei|levantei|carga|peso)\b/.test(u);
  if (!since && !lastly) return null;
  const { exercise, group, left } = named(u);
  if (exercise || group) return { do: "ultima-vez", exercise, group };
  return !left && /\b(?:trein\w+|academia|malh\w+|musculacao|exercit\w+|exercicios?)\b/.test(u) ? { do: "ultima-vez", exercise: null, group: null } : null;
}

/** "que dia eu mais treino?", "que horas costumo treinar?". */
function habits(u: string): Ask | null {
  if (!/\btrein\w+|\bacademia\b/.test(u)) return null;
  const usual = /\b(?:costumo|geralmente|normalmente|mais|sempre)\b/.test(u);
  if (usual && /\b(?:que horas|(?:que|qual|quais)(?: e)?(?: o| os| meu| meus)? horarios?|horario)\b/.test(u)) return { do: "dias-preferidos", of: "horario" };
  if (usual && /\b(?:que|qual|quais|em que)(?: sao)?(?: o| os)? dias?\b|\bdias? da semana\b/.test(u)) return { do: "dias-preferidos", of: "dia" };
  return null;
}

/** "qual músculo eu mais treino?", "treino pouca perna?", "quantas séries de peito fiz?". */
function muscles(u: string, rest: string, span: PastSpan | null): Ask | null {
  const { exercise, group } = named(rest);
  if (exercise) return null;
  const focus = /\b(?:menos|pouc[oa]s?|esquec\w+|deix\w+|neglig\w+|falt\w+|abandon\w+)\b/.test(rest) ? "menos" : /\bmais\b/.test(rest) ? "mais" : null;
  if (/\b(?:musculos?|grupos?|partes? do corpo)\b/.test(u)) return focus ? { do: "musculos", group: null, focus, span } : null;
  if (/\b(?:deixando|esquecendo|abandonando|negligenciando) de (?:treinar|fazer)\b|\b(?:esquecendo|negligenciando|abandonando)\b.*\btrein\w+\b/.test(u)) return { do: "musculos", group: null, focus: "menos", span };
  if (!group) return null;
  if (groupsIn(rest) > 1) return focus && /\btrein\w+|\bseries?\b/.test(u) ? { do: "musculos", group: null, focus, span } : null;
  const amount = /\b(?:quant[oa]s? (?:series?|vezes|treinos)|pouc[oa]s?|demais|muit[oa]s?|suficiente|bastante|volume)\b/.test(rest) || (focus !== null && /\btrein(?:ando|ei)\b/.test(rest));
  return amount && /\b(?:trein(?:ando|ei|o)|series?|volume|fiz|faco)\b/.test(rest) ? { do: "musculos", group, focus: null, span } : null;
}

/** "quantos treinos fiz este ano?", "quanto peso levantei?", "quantas horas treinei?". */
function numbers(u: string, rest: string, span: PastSpan | null, last: Ask | null): Ask | null {
  const kept = span ?? (last?.do === "numeros" ? last.span : null);
  const following = last?.do === "numeros" && words(u).length <= 6;
  const asks = /\b(?:quant[oa]s?|total|media|medio|volume|frequencia|duracao|soma\w*)\b/.test(u);
  const did = /\b(?:fiz|fui|trein(?:ei|ando|o|os|amos)|complet\w+|conclu\w+|marquei|levant\w+|dur\w+|tenho|foram|deu|deram|academia)\b/.test(u);
  const count = (of: NumberOf): Ask => ({ do: "numeros", of, span: kept });
  if (/\bexercicios?\b/.test(u) && /\bmais\b/.test(rest) && /\b(?:fac[oa]|fiz|treino|treinei|feitos?|repet\w+|repito)\b/.test(rest) && !GROWTH.test(rest)) return count("exercicios");
  const day = span?.start === span?.end && span ? span.start : null;
  if (asks && did && /\b(?:repeticoes|reps|series?)\b/.test(rest) && !/\b(?:faltam?|restam?)\b/.test(u)) {
    // Um dia só: a lista do treino responde melhor do que a soma.
    if (day) return { do: "ultimo-treino", date: day };
    return /\b(?:fac[oa]|faco)\b/.test(rest) && !span ? null : count(/\bseries?\b/.test(rest) ? "series" : "repeticoes");
  }
  if (/\bvolume\b/.test(rest) && (/\btrein\w+\b/.test(u) || GROWTH.test(rest) || DROPPED.test(rest) || span || following)) return count("volume");
  if (asks && /\b(?:levant\w+|carreg(?:uei|ando)|mov(?:i|imentei)|ergui)\b/.test(rest) && /\b(?:peso|kg|kgs|quilos?|toneladas?|carga)\b/.test(rest)) return count("volume");
  const hours = /\bquant[oa]s? (?:horas|minutos|tempo)\b/.test(rest) && !/\b(?:falt\w+|nao|descans\w+|entre|leva|demora)\b/.test(rest);
  if ((hours && (/\b(?:trein\w+|academia|malh\w+|musculacao)\b/.test(rest) || following)) || /\b(?:duracao|tempo medio)\b.*\btreinos?\b|\btreinos?\b.*\b(?:dura(?:m|ndo|cao)?|duraram)\b/.test(rest)) return count("tempo");
  // "quanto levantei no total esta semana?": sem um exercício, é o volume.
  if (asks && /\blevantei\b/.test(rest) && !named(rest).left) return day ? { do: "ultimo-treino", date: day } : count("volume");
  if (/\b(?:que|qual) mes\b.*\btrein\w+\b|\b(?:que|qual|quais)\b.*\bmelhor(?:es)? mes(?:es)?\b|\bmeus? melhor(?:es)? mes(?:es)?\b/.test(rest)) return { do: "numeros", of: "treinos", span: span ?? null, byMonth: true };
  const often = (/\bquant[oa]s (?:dias|vezes|treinos)\b/.test(rest) && (did || following)) || /\bfrequencia\b.*\b(?:trein\w+|academia)\b|\bminha frequencia\b/.test(rest) || /\bmedia\b.*\btreinos?\b|\btreinos?\b.*\bmedia\b/.test(rest) || /\btrein(?:ei|ando|o) (?:bem |muito )?(?:mais|menos)\b|\b(?:mais|menos) trein(?:ei|ando|os)\b/.test(rest);
  if (!often || !(/\b(?:trein\w+|academia|malh\w+|musculacao)\b/.test(u) || following)) return null;
  // Na semana, a resposta conta também os treinos planejados.
  if (kept?.report?.startsWith("periodo=semana")) return { do: "semana", date: kept.start!, focus: "treinos" };
  if (day) return { do: "ultimo-treino", date: day };
  return count("treinos");
}

/** "lista meus treinos de novembro", "quais foram meus últimos 3 treinos?". */
function listed(u: string, rest: string, span: PastSpan | null): Ask | null {
  const many = /\bultim[oa]s (?:(\d{1,2}|dois|tres|quatro|cinco|seis|sete|oito|nove|dez) )?treinos\b|\b(\d{1,2}|dois|tres|quatro|cinco|seis|sete|oito|nove|dez) ultim[oa]s treinos\b/.exec(u);
  if (many) {
    const said = many[1] ?? many[2];
    return { do: "treinos-feitos", count: said ? Math.min(20, COUNTS[said] ?? Number(said)) : null, span };
  }
  if (/^(?:meu |o )?historico de treinos?$/.test(rest)) return { do: "treinos-feitos", count: null, span };
  if (!/\b(?:quais|que|lista\w*|liste|mostr\w+|ver|todos)\b.*\btreinos\b/.test(rest)) return null;
  return /\b(?:fiz|feitos|concluid\w+|completei|terminei)\b/.test(rest) || (span && span.start !== span.end && !/\b(?:tenho|faltam?|vou|proximos)\b/.test(rest)) ? { do: "treinos-feitos", count: null, span } : null;
}

/** A evolução num exercício citado (ou no que já estava em assunto). */
function inExercise(u: string, rest: string, span: PastSpan | null, last: Ask | null): Ask | null {
  const { exercise, left } = named(rest);
  const cue =
    GROWTH.test(rest) || STUCK.test(rest) || DROPPED.test(rest) || HOW_IS.test(rest) || /\b(?:historico|graficos?|cargas|progresso)\b/.test(rest) || /\b(?:pegava|levantava|usava|fazia|compar\w+)\b/.test(rest) || (span !== null && /\bquant[oa]s?\b.*\b(?:fiz|treinei)\b/.test(rest));
  if (!cue) return null;
  if (exercise) return { do: "evolucao-exercicio", exercise, span, sure: true };
  const subject = inSubject(last);
  // "onde mais evoluí?" pergunta por todos, mesmo com um exercício em assunto.
  const general = /\b(?:onde|treinos?|(?:que|qual|quais) exercicios?|em (?:que|qual|quais))\b/.test(u);
  if (!left && subject && words(u).length <= 7 && !general) return { do: "evolucao-exercicio", exercise: subject, span, sure: true };
  // Fora da biblioteca, só quando a frase diz claramente que é um lugar de evoluir ("evoluí no pulley?").
  const own = /\b(?:evolu\w+|progred\w+|progresso|historico|melhor(?:ei|ou|ando)|aument\w+|sub(?:i|iu|indo)|estagn\w+|parad[oa]|travad[oa])\b.*\b(?:n[oa]s?|d[oa]s?)\b/.test(rest);
  return own && left && words(left).length <= 4 && !MUSCLES.some(([re]) => re.test(left)) && !groupsIn(left) ? { do: "evolucao-exercicio", exercise: left, span, sure: false } : null;
}

/** O conjunto das marcas: "onde mais evoluí?", "estou estagnado?", "minhas cargas estão subindo?". */
function marks(u: string, rest: string, span: PastSpan | null, last: Ask | null): Ask | null {
  const { group } = named(rest);
  if (/\bvolume\b/.test(rest)) return null;
  const following = last?.do === "desempenho" || last?.do === "evolucao-exercicio";
  const about = TRAINING.test(rest) || group !== null || following || /\b(?:onde|em que|em qual|em quais|alguma coisa|no que|quais)\b/.test(rest);
  const found = (focus: "subiu" | "parado" | "caiu" | null): Ask => ({ do: "desempenho", focus, group, span: span ?? (last?.do === "desempenho" ? last.span : null) });
  if (STUCK.test(rest) && about && !/\btrein\w+ parad\w+|\bparad[oa] (?:de|sem) trein\w+/.test(rest)) return found("parado");
  if (DROPPED.test(rest) && about) return found("caiu");
  const which = /\b(?:que|qual|quais|onde)\b/.test(rest) && /\bmais\b/.test(rest);
  if (which && (GROWTH.test(rest.replace(/\bmais (?:peso|carga)\b/g, " ")) || (following && /\bexercicios?\b/.test(rest)))) return found("subiu");
  const strength = /\b(?:desempenho|rendimento|performance)\b|\bmais forte\b|\bforca\b/.test(rest) && !/\bforca de vontade\b/.test(rest);
  if (strength && (GROWTH.test(rest) || HOW_IS.test(rest) || /\b(?:meu|minha)\b/.test(rest))) return found(null);
  if (GROWTH.test(rest) && (/\b(?:cargas?|treinos?|treinando|academia|musculacao|exercicios)\b/.test(rest) || group !== null)) return found(null);
  return null;
}

/** A pergunta pronta das telas de treino: "Minha evolução: Supino reto com barra" (o nome vem do app, inclusive o dos exercícios da pessoa). */
const READY = /^minha evolução: (.{2,80})$/iu;

/** Lê uma pergunta sobre os treinos já feitos; null quando a frase é de outro assunto. */
export function aboutHistory({ u, original, today, thread }: Reading): Ask | null {
  const ready = READY.exec(original)?.[1];
  if (ready) return { do: "evolucao-exercicio", exercise: ready.trim(), span: null, sure: true };
  if (OTHER_SUBJECT.test(u)) return null;
  const last = thread.last;
  const { span, rest } = findPastSpan(u, today);
  const compared = comparing(u, last);
  if (compared) return compared;
  // "compare agosto com dezembro".
  const months = /\bcompar\w+\b/.test(u) && !named(rest).exercise ? twoMonths(u, today) : null;
  if (months) return { do: "mes", span: months };
  // "compara este mês com o passado", "essa semana foi melhor que a anterior?".
  if (/\bcompar\w+\b/.test(u) && span?.report && !named(rest).exercise) {
    // "compara com o mês passado": o mês de hoje já vem ao lado do anterior.
    if (span.text === "neste mês" || span.text === "no mês passado") return { do: "mes" };
    if (!span.report.startsWith("periodo=semana")) return { do: "mes", span };
    // A semana de hoje já vem ao lado da anterior.
    if (span.report.startsWith("periodo=semana")) return { do: "semana", date: today, focus: /\btrein\w+\b/.test(u) ? "treinos" : null };
  }
  const before = lastTime(u);
  if (before) return before;
  if (ADVICE.test(u) && !/\b(?:quero|queria|preciso|posso) (?:ver|saber|entender|conferir)\b/.test(u)) return null;
  if (/\b(?:recordes?|marcas? pessoa\w+)\b/.test(rest)) {
    const { exercise } = named(rest);
    return exercise ? { do: "carga", exercise } : { do: "recordes", span };
  }
  return habits(u) ?? inExercise(u, rest, span, last) ?? marks(u, rest, span, last) ?? muscles(u, rest, span) ?? numbers(u, rest, span, last) ?? listed(u, rest, span);
}

const HISTORY = new Set<Ask["do"]>(["evolucao-exercicio", "desempenho", "numeros", "musculos", "ultima-vez", "comparar-treinos", "treinos-feitos", "recordes", "dias-preferidos"]);

/** Pede mais do que números: um motivo, um conselho, uma opinião ou outro assunto junto. */
const MORE_THAN_NUMBERS =
  /\b(?:por que|porque|motivos?|explic\w+|dicas?|suger\w+|sugest\w+|conselh\w+|recomend\w+|ajud\w+|analis\w+|avali\w+|opiniao|acha|acho|normal|ideal|dev(?:o|eria)|preciso|posso|consigo|o que (?:eu )?(?:fac[oa]|fazer|muda\w*)|como (?:eu )?(?:fac[oa]|fazer|melhor\w+|evoluir|aument\w+|sair|mudar)|(?:esta|e|ta) (?:bom|boa|ruim|pouco|suficiente|certo))\b/;

/**
 * Com a IA externa ligada, o app responde sozinho às perguntas de números sobre os treinos: sai na
 * hora, com a conta certa, e nada é enviado para fora. O resto fica com ela, que tem os mesmos dados.
 */
export function onlyNumbers(ask: Ask, plain: string): boolean {
  if (!HISTORY.has(ask.do) || ("sure" in ask && !ask.sure)) return false;
  return words(plain).length <= 14 && !MORE_THAN_NUMBERS.test(plain);
}
