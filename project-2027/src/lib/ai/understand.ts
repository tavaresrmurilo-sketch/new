import { addDays, startOfWeek, weekdayOf } from "@/lib/dates";
import type { MealSlot } from "@/lib/db/schema";
import { detectAllergensInText, resolveIngredientKey, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { bestHelpArticle } from "@/lib/help/content";
import { EXERCISE_LIBRARY, type MuscleGroup } from "@/lib/training/exercise-library";
import { bestExerciseMatch } from "@/lib/training/exercise-search";
import { aboutHistory, inSubject, MUSCLES, named, sameHistory, type HistoryAsk } from "./history-ask";
import { findPastSpan, type PastSpan } from "./past-span";
import { combinedRoutineQuery, isMemoryListQuestion, localSocialReply, recallQuery } from "./recall";
import { findTerm } from "./terms";
import { findDate, findDelay, findTime, findTimeRange, normalizeMessage, parseWeekdays, type Span } from "./text-parse";
import { plainWords } from "./words";

/**
 * O que a pessoa pediu, no modo básico: lê a mensagem (mesmo abreviada, com erros ou incompleta) e
 * a conversa até aqui, e devolve um pedido completo. Funções puras: não consultam nem gravam nada.
 */

export type DayPart = "manha" | "tarde" | "noite";

export type Ask =
  | { do: "social"; reply: string }
  // Consultas
  | { do: "treino"; date: string }
  /** `group`: "quando treino pernas?". */
  | { do: "proximo-treino"; group?: MuscleGroup }
  /** "terminei o treino". */
  | { do: "treinei" }
  | { do: "ultimo-treino"; date: string | null }
  | { do: "carga"; exercise: string }
  // Os treinos já feitos: evolução, totais, recordes, músculos (history-ask.ts)
  | HistoryAsk
  | { do: "treino-e-agenda"; date: string }
  | { do: "exercicios-de"; group: MuscleGroup }
  /** `free`: a pessoa quer saber se tem tempo livre. */
  | { do: "agenda"; start: string; days: number; part: DayPart | null; free: boolean }
  | { do: "evento"; query: string }
  | { do: "horario"; of: MealSlot | "dormir" | "acordar" }
  /** `date`: "quais tarefas tenho amanhã?". */
  | { do: "tarefas"; date?: string }
  | { do: "pendencias" }
  | { do: "organizar-dia" }
  | { do: "refeicao"; slot: MealSlot | null; date: string | null; quick: boolean; more: boolean }
  /** `query` vazia: qualquer receita, menos com o que está em `avoid` ("janta sem carne"). */
  | { do: "buscar-receita"; query: string; avoid: string[]; slot: MealSlot | null; quick: boolean; more: boolean }
  | { do: "receitas-com"; ingredients: string[]; slot: MealSlot | null }
  | { do: "ver-receita"; id: string; title: string }
  /** `item`: "tem ovo em casa?". */
  | { do: "geladeira"; expiring: boolean; item: string | null }
  | { do: "compras" }
  | { do: "diario"; date: string }
  | { do: "alimento"; name: string }
  /** "posso comer camarão?", "banana engorda?". */
  | { do: "posso-comer"; foods: string[] }
  | { do: "termo"; name: string }
  | { do: "exercicio"; name: string; focus: ExerciseFocus; sure: boolean; or?: Ask }
  | { do: "agua" }
  | { do: "sono" }
  | { do: "recuperacao"; pain: boolean; tired: boolean }
  | { do: "semana"; date: string; focus: "treinos" | null }
  /** `span`: outro período que não o mês de hoje ("resumo de novembro", "como foi meu ano?"). */
  | { do: "mes"; span?: PastSpan }
  | { do: "evolucao" }
  | { do: "habitos" }
  | { do: "peso" }
  | { do: "hoje" }
  /** "quantos dias faltam para o Natal?". */
  | { do: "contagem"; date: string; name: string }
  | { do: "perfil"; what: ProfileTopic }
  | { do: "orientar"; about: GuidanceTopic }
  /** `slug`: artigo da Central de ajuda; null quando a pessoa só pediu ajuda ou quer falar com a equipe. */
  | { do: "ajuda"; slug: string | null; contact: boolean }
  | { do: "tela"; screen: ScreenKey }
  | { do: "sem-treino"; date: string; mood: boolean }
  // Memória e conversas
  | { do: "lembrancas" }
  | { do: "recordar"; query: string }
  | { do: "conversas"; query: string; date: string | null }
  | { do: "acao-passada"; terms: string[]; query: string }
  | { do: "lembrar"; text: string; implicit: boolean }
  | { do: "esquecer"; query: string; all: boolean }
  | { do: "gostos"; likes: string[]; dislikes: string[]; allergies: Allergen[]; diet: DietaryPattern | null; unknownAllergy: string | null }
  // Propostas (nada é gravado sem a pessoa confirmar)
  /** `more`: outra pergunta na mesma mensagem ("… e me diga o que posso comer"). */
  | { do: "criar-tarefa"; text: string; more?: string }
  | { do: "criar-compromisso"; text: string; missing: "data" | "titulo" | "um-dia" | null; more?: string }
  /** Duas ou mais coisas para criar na mesma frase: um cartão para cada uma. */
  | { do: "criar-varios"; asks: CreateAsk[] }
  | { do: "descanso"; date: string; type: "total" | "ativo" }
  /** `missing`: falta dizer os dias da semana. */
  | { do: "rotina"; text: string; missing: boolean }
  | { do: "ficha" }
  | { do: "lembretes"; text: string }
  | { do: "compras-adicionar"; items: string[] }
  | { do: "compras-da-receita"; id: string; title: string }
  | { do: "geladeira-adicionar"; items: string[] }
  | { do: "proposta-sim" }
  /** `clear`: desistiu com todas as letras ("cancela", "deixa pra lá"), não só com "não". */
  | { do: "proposta-nao"; clear: boolean }
  | { do: "proposta-mudar"; date: string | null; time: string | null }
  | { do: "proposta-duvida"; date: string | null; time: string | null }
  | { do: "mexer-agenda"; what: "tarefa" | "compromisso"; verb: "cancelar" | "mudar" | "concluir"; query: string }
  // Sem resposta pronta
  | { do: "fora-da-lista"; size: number }
  | { do: "nao-sei"; confused: boolean; text: string };

export type CreateAsk = Extract<Ask, { do: "criar-tarefa" | "criar-compromisso" }>;

export type GuidanceTopic = "emagrecer" | "massa" | "culpa" | "registrar-comida" | "registrar-agua" | "doente" | "triste" | "aquecer" | "equipamento" | "trocar-exercicio" | "frequencia" | "cardapio" | "tirar-da-lista" | "suplementos" | "sem-fome" | "ajustar-carga" | "trocar-ficha" | "despertador" | "gestante" | "menstruacao" | "pouco-tempo" | "series" | "faltei" | "mudar-horario" | "condicao" | "remedio" | "alcool" | "cafeina";
export type ExerciseFocus = "como" | "serve" | "alternativas" | "seguranca";
export type ProfileTopic = "objetivos" | "restricoes" | "treino" | "agua" | "eu";
/** Telas que a pessoa procura pelo nome ("como convido um amigo?", "onde vejo meus pontos?"). */
export type ScreenKey = "convites" | "pontos" | "conquistas" | "relatorio" | "metas" | "recordes" | "historico" | "fichas" | "receitas" | "lembretes" | "ajustes" | "aparencia" | "plano";

/** O que já se sabe da conversa (montado por readThread). */
export type Thread = {
  /** Último pedido, já completo. */
  last: Ask | null;
  /** Última lista mostrada, na ordem da tela. */
  listed: { kind: "receitas"; items: Array<{ id: string; title: string }> } | { kind: "exercicios"; items: string[] } | null;
  /** Receitas já sugeridas nesta conversa (para "outra opção" não repetir). */
  seen: string[];
  /** Propostas da última resposta que ainda esperam confirmação. */
  proposals: Array<{ id: string; type: string }>;
  /** O que a pessoa escreveu antes nesta conversa. */
  said: string[];
  /** Tipo do pedido mais recente, mesmo quando ele não muda o assunto. */
  latest: Ask["do"] | null;
};

export const NEW_THREAD: Thread = { last: null, listed: null, seen: [], proposals: [], said: [], latest: null };

type Reading = {
  /** Texto original, sem a saudação do começo. */
  original: string;
  /** O mesmo texto em minúsculas e sem acentos, com o mesmo comprimento (para recortar o original). */
  n: string;
  /** Texto para entender: abreviações e erros de digitação resolvidos, sem pontuação. */
  u: string;
  question: boolean;
  today: string;
  thread: Thread;
};

/* --------------------------------- Apoio --------------------------------- */

const SLOT_WORDS: Array<[RegExp, MealSlot]> = [
  [/\bcafe da manha\b|\bdesjejum\b|\bno cafe\b/, "cafe_da_manha"],
  [/\blanche da manha\b/, "lanche_manha"],
  [/\balmoc\w*\b/, "almoco"],
  [/\blanche da tarde\b|\bcafe da tarde\b/, "lanche_tarde"],
  [/\bpre[- ]?treino\b|\bantes d[aeo] (?:treino|treinar|corrida|correr|academia|jogo|natacao|pedalar|aula)\b|\bvou treinar (?:agora|ja|daqui|mais tarde)\b/, "pre_treino"],
  [/\bpos[- ]?treino\b|\bdepois d[aeo] (?:treino|treinar|corrida|correr|academia|jogo|natacao|pedalar)\b|\bacabei de treinar\b|\b(?:terminei|acabei) (?:o |meu )?treino\b|\b(?:voltei|cheguei|sai) d[ao] (?:academia|treino)\b/, "pos_treino"],
  [/\bjant\w*\b/, "jantar"],
  [/\bceia\b/, "ceia"],
];
const slotIn = (u: string): MealSlot | null => SLOT_WORDS.find(([re]) => re.test(u))?.[1] ?? null;
const QUICK = /\b(rapid\w*|pratic\w*|facil|faceis|simples|sem trabalho|pouco tempo|menos tempo|correndo|com pressa|(?:5|10|15|20) minutos)\b/;

const EVENT_NOUN =
  /\b(compromisso|evento|consulta|dentista|medic\w*|dermatologista|cardiologista|ortopedista|oftalmologista|psicolog\w*|terapia|fisioterapia|nutricionista|exame|aula|reuniao|prova|aniversario|festa|casamento|viagem|voo|entrevista|show|cinema|teatro|jogo|futebol|volei|basquete|natacao|cabeleireiro|manicure|barbeiro|vacina|encontro|audiencia|formatura|batizado|curso|palestra|passeio)\b/;

/** Comidas comuns que não estão no catálogo de ingredientes das receitas. */
const OTHER_FOODS =
  /\b(berinjela|jilo|quiabo|figado|beterraba|chuchu|rabanete|pimentao|coentro|azeitona|cebolinha|salsinha|repolho|couve flor|ervilha|vagem|abacaxi|melancia|melao|uva|pera|ameixa|goiaba|maracuja|kiwi|coco|pipoca|chocolate|bolo|pizza|hamburguer|linguica|salsicha|bacon|presunto|peru|porco|lula|polvo|lagosta|marisco|mexilhao|ostra|siri|caranguejo|cogumelo|palmito|rucula|chia|linhaca|whey|panqueca|omelete|vitamina|salada|sopa|sanduiche|crepioca|mingau|lasanha|risoto|torta|escondidinho|wrap|smoothie|estrogonofe|strogonoff|farofa|pure|bolinho|cookie|muffin|waffle|iscas|moqueca|feijoada)\b/;
export const isFood = (text: string) => resolveIngredientKey(text) !== null || OTHER_FOODS.test(normalizeMessage(text).replace(/-/g, " "));

const wordsOf = (u: string) => u.split(" ").filter(Boolean);
const onlyWords = (u: string, allowed: Set<string>) => wordsOf(u).every((w) => allowed.has(w));
const set = (text: string) => new Set(text.split(/\s+/));

/** O texto sem os trechos indicados. */
export function cutSpans(text: string, spans: Span[]): string {
  let out = text;
  for (const s of [...spans].sort((a, b) => b.start - a.start)) out = `${out.slice(0, s.start)} ${out.slice(s.end)}`;
  return out.replace(/\s+/g, " ").trim();
}

/** Itens de uma lista falada: "leite, ovos e um pão" → ["leite", "ovos", "pão"]. */
export function splitItems(text: string): string[] {
  return text
    .replace(/[?.!]+\s*$/g, "")
    .split(/,|;|\n|\s+e\s+(?:mais\s+)?|\s+ou\s+|\s+nem\s+/i)
    .map((s) => s.trim().replace(/^(?:(?:um|uma|uns|umas|o|a|os|as|de|do|da|dos|das|meu|minha|algum|alguns|alguma|algumas|pouco|mais|também|tambem)\s+)+/i, "").trim())
    .filter((s) => s.length >= 2 && s.length <= 60)
    .slice(0, 30);
}

/** O fim do texto original depois do trecho reconhecido por `re` (aplicada ao texto sem acentos). */
function tailOf(r: Reading, re: RegExp): string | null {
  const m = re.exec(r.n);
  return m ? r.original.slice(m.index + m[0].length).trim() : null;
}

const WEEKDAY: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

/** Dia já passado: "ontem", "anteontem", "na segunda" (a última). */
function pastDate(u: string, today: string): string | null {
  if (/\banteontem\b/.test(u)) return addDays(today, -2);
  if (/\bontem\b/.test(u)) return addDays(today, -1);
  if (/\bhoje\b/.test(u)) return today;
  const m = /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.exec(u);
  return m ? addDays(today, -((weekdayOf(today) - WEEKDAY[m[1]] + 7) % 7 || 7)) : null;
}

const partIn = (u: string): DayPart | null => (/\b(?:de|da|a|pela|na|essa|esta) (manha|tarde|noite)\b/.exec(u)?.[1] as DayPart | undefined) ?? null;

/** Período de uma consulta de agenda: um dia, a semana, o fim de semana ou os próximos dias. */
function agendaAsk(u: string, today: string): Ask {
  const ask = (start: string, days: number): Ask => ({ do: "agenda", start, days, part: partIn(u), free: /\b(?:livres?|disponivel|disponiveis|ocupad[oa]|folgad[oa])\b/.test(u) });
  if (/\bfim de semana que vem\b/.test(u)) return ask(addDays(startOfWeek(today), 12), 2);
  if (/\bfim de semana\b/.test(u)) return ask(addDays(today, (6 - weekdayOf(today) + 7) % 7), weekdayOf(today) === 0 ? 1 : 2);
  if (/\b(?:semana que vem|proxima semana)\b/.test(u)) return ask(addDays(startOfWeek(today), 7), 7);
  const date = findDate(u, today)?.date;
  if (date) return ask(date, 1);
  return ask(today, /\b(?:semana|proximos dias|mes|proxim[oa]s? (?:compromissos?|eventos?))\b/.test(u) ? 7 : 1);
}

/* ------------------------- Continuação da conversa ------------------------- */

const YES_CORE = set("sim s ss isso pode claro certeza certo ok okay confirmo confirma confirmar confirmado quero fechado beleza perfeito aceito manda bora vamos positivo uhum aham bom otimo bem legal show");
const YES_WORDS = new Set([...YES_CORE, ...set("mesmo ai ser com esta tudo por favor entao obrigado obrigada")]);
const NO_CORE = set("nao deixa esquece cancela cancelar cancele desisto desisti");
const NO_WORDS = new Set([...NO_CORE, ...set("para la quieto isso tudo melhor agora precisa quero mais obrigado obrigada pode tanto faz por favor nada entao")]);
const only = (u: string, core: Set<string>, allowed: Set<string>) => wordsOf(u).length <= 8 && onlyWords(u, allowed) && wordsOf(u).some((w) => core.has(w));
/** Resposta que é só um "sim" ("isso mesmo", "pode ser") ou só um "não" ("deixa pra lá", "não quero mais"). */
const isYes = (u: string) => only(u, YES_CORE, YES_WORDS);
const isNo = (u: string) => only(u, NO_CORE, NO_WORDS);

const FIX_WORDS = set(
  "nao na no verdade ops opa ah errei quer quis dizer melhor alias perdao desculpa desculpe me enganei confundi e era muda mude mudar troca troque trocar altera altere alterar passa passe passar coloca coloque bota bote poe ponha deixa deixe remarca remarque corrige corrija corrigir seria tem que ser para o a os as de do da dia horario hora horas esse essa isso esta por favor la entao pode so fica ficar mas sao vai data outro outra prefiro",
);
const SMALL_WORDS = set("e a o os as de do da para na no em dia entao tambem ja que tem por favor esse essa isso so mas");

function readWhen(u: string, today: string): { date: string | null; time: string | null; rest: string } {
  const date = findDate(u, today);
  const time = findTime(u);
  return { date: date?.date ?? null, time: time?.time ?? null, rest: cutSpans(u, [date?.span, time?.span].filter((s): s is Span => Boolean(s))) };
}

/** Resposta a uma proposta aberta: aceitar, desistir ou trocar o dia e o horário. */
function aboutProposal({ u, thread, today, question }: Reading): Ask | null {
  const open = thread.proposals.at(-1);
  if (!open) return null;
  if (isNo(u)) return { do: "proposta-nao", clear: u !== "nao" };
  if (isYes(u)) return { do: "proposta-sim" };
  if (!["tarefa", "compromisso", "descanso", "refeicao"].includes(open.type)) return null;
  const { date, time, rest } = readWhen(u, today);
  if ((!date && !time) || !onlyWords(rest, FIX_WORDS)) return null;
  // "e sexta?" é uma pergunta: confirma a intenção antes de preparar outra proposta.
  return { do: question && onlyWords(rest, SMALL_WORDS) ? "proposta-duvida" : "proposta-mudar", date, time };
}

/** "sim" e "não" para o que o assistente acabou de oferecer. */
function aboutOffer({ u, thread }: Reading): Ask | null {
  if (thread.last?.do !== "sem-treino") return null;
  if (isNo(u)) return { do: "social", reply: "Tudo bem, a agenda fica como está. Se mudar de ideia, é só dizer." };
  if (isYes(u)) return { do: "descanso", date: thread.last.date, type: "total" };
  return null;
}

/** Completa um pedido que ficou faltando o título ou o dia. */
function completing(r: Reading): Ask | null {
  const last = r.thread.last;
  if (!last || r.question || isYes(r.u) || isNo(r.u)) return null;
  if (last.do === "criar-tarefa" && !untimed(last.text)) return { do: "criar-tarefa", text: `${r.original} ${last.text}`.trim() };
  if (last.do === "rotina" && last.missing && parseWeekdays(r.n).length) return { do: "rotina", text: `treinar ${r.original} ${last.text}`, missing: false };
  if (last.do === "lembrar" && !last.text) return { do: "lembrar", text: r.original, implicit: false };
  if (last.do !== "criar-compromisso" || !last.missing || last.missing === "um-dia") return null;
  if (last.missing === "titulo") return { do: "criar-compromisso", text: r.original, missing: findDate(r.n, r.today) ? null : "data" };
  // Só junta o que é dia ou horário: nada do que foi dito antes vira um comando novo.
  const { date, time, rest } = readWhen(r.u, r.today);
  if ((!date && !time) || !onlyWords(rest, SMALL_WORDS)) return null;
  return { do: "criar-compromisso", text: `${last.text} ${r.original}`, missing: date ? null : "data" };
}

/** O que sobra de um pedido sem o dia e o horário ("em 2 horas" → ""). */
function untimed(text: string): string {
  const n = normalizeMessage(text);
  const spans = [findDate(n, "2026-01-01")?.span, findDelay(n)?.span, (findTimeRange(n) ?? findTime(n))?.span].filter((s): s is Span => Boolean(s));
  return cutSpans(n, spans).replace(/\b(?:de|da|do|para|pra|que|a|o|as|os|no|na|em|dia|e|um|uma)\b/g, " ").trim();
}

const ORDINALS: Record<string, number> = {
  primeiro: 0, primeira: 0, segundo: 1, segunda: 1, terceiro: 2, terceira: 2, quarto: 3, quarta: 3, quinto: 4, quinta: 4, sexto: 5, sexta: 5, setimo: 6, setima: 6, oitavo: 7, oitava: 7, ultimo: -1, ultima: -1,
};
const PICK_WORDS = set(
  "como faz faco fazer se preparo prepara preparar e a o os as do da de quero queria me explica explique explicar mostra mostre mostrar ensina ensine abre abrir ver passa passe manda receita exercicio opcao numero sobre fala fale mais eu detalha detalhe detalhes vou gostei escolho fico com esse essa prato qual quais ingredientes dica por favor executa executar execucao faria seria sao pode ser entao para que serve",
);

const PROGRESS = /\b(?:evolu\w+|melhor(?:ei|ou)|progred\w+|progresso|historico|grafico)\b/;

/** "como faz a primeira?", "me explica o terceiro", "evoluí no segundo?": um item da última lista. */
function fromList({ u, thread }: Reading): Ask | null {
  const list = thread.listed;
  if (!list) return null;
  const m = new RegExp(`\\b(${Object.keys(ORDINALS).join("|")}|\\d{1,2})\\b`).exec(u);
  if (!m) return null;
  // Dia da semana, não posição: "e na segunda?", "segunda-feira", "e a segunda?" depois de exercícios.
  if (WEEKDAY[m[1]] !== undefined && (list.kind === "exercicios" || !/\ba (?:receita |opcao )?$/.test(u.slice(0, m.index)) || / feira\b/.test(u))) return null;
  const around = `${u.slice(0, m.index)} ${u.slice(m.index + m[0].length)}`;
  const progress = list.kind === "exercicios" && PROGRESS.test(around);
  if (!onlyWords(progress ? around.replace(PROGRESS, " ").replace(/\b(?:n[oa]s?|eu|minha|meu)\b/g, " ") : around, PICK_WORDS)) return null;
  const size = list.items.length;
  const position = ORDINALS[m[1]] ?? Number(m[1]) - 1;
  const index = position < 0 ? size - 1 : position;
  if (index < 0 || index >= size) return { do: "fora-da-lista", size };
  if (list.kind === "exercicios" && progress) return { do: "evolucao-exercicio", exercise: list.items[index], span: null, sure: true };
  if (list.kind === "exercicios") return { do: "exercicio", name: list.items[index], focus: /\bserve\b/.test(u) ? "serve" : "como", sure: true };
  return { do: "ver-receita", ...list.items[index] };
}

const MORE_WORDS = set(
  "e me quero queria tem teria ha mostra mostre da de do passa manda sugere sugira ver voce pode podia por favor algum alguma alguns algumas algo outro outra outros outras mais nova novas diferente diferentes opcao opcoes ideia ideias sugestao sugestoes receita receitas coisa coisas nao gostei nenhuma nenhum dessas dessa desse delas rapido rapida rapidas rapidos rapidinho rapidinha pratico pratica praticos praticas simples facil faceis leve leves barato barata parecido parecida que seja para fazer comer sem ser isso esse essa agora hoje so mesmo um uma o a com menos tempo gosto prefiro",
);
const MORE_CORE = /\b(outr[oa]s?|mais|nov[oa]s?|diferentes?|rapid\w+|pratic\w+|simples|facil|faceis|leves?|barat[oa]|nao gostei|nenhum[a]?)\b/;

/** "outra opção", "tem algo mais rápido?": repete o último pedido de comida com o ajuste. */
function moreOptions({ u, thread }: Reading): Ask | null {
  const last = thread.last;
  if (!last || !MORE_CORE.test(u) || !onlyWords(u, MORE_WORDS)) return null;
  if (last.do === "refeicao" || last.do === "buscar-receita") return { ...last, quick: last.quick || QUICK.test(u), more: true };
  if (last.do === "receitas-com") return last;
  if (last.do === "ver-receita") return { do: "refeicao", slot: null, date: null, quick: QUICK.test(u), more: true };
  if (last.do === "exercicio") return { ...last, focus: "alternativas" };
  return null;
}

/** "e amanhã?", "e a de sexta?", "e no jantar?", "e a semana passada?": muda só o dia ou a refeição. */
function sameSubject({ u, thread, today }: Reading): Ask | null {
  const last = thread.last;
  const history = sameHistory({ u, today, thread });
  if (history) return history;
  const slot = slotIn(u);
  if (slot && last && (last.do === "refeicao" || last.do === "buscar-receita" || last.do === "receitas-com") && onlyWords(u.replace(/\b(?:cafe|lanche) da (?:manha|tarde)\b/g, " "), set(`${[...SMALL_WORDS].join(" ")} almoco almocar jantar janta ceia lanche pre pos treino comer posso o que quero ideia opcao`))) {
    return { do: "refeicao", slot, date: last.do === "refeicao" ? last.date : null, quick: false, more: false };
  }
  if (last && (last.do === "semana" || last.do === "evolucao") && /\bsemana\b/.test(u) && /\b(?:passada|anterior|retrasada)\b/.test(u)) {
    return { do: "semana", date: addDays(today, /\bretrasada\b/.test(u) ? -14 : -7), focus: last.do === "semana" ? last.focus : null };
  }
  const past = last?.do === "diario" || last?.do === "ultimo-treino" ? pastDate(u, today) : null;
  if (past && onlyWords(u.replace(/\b(?:anteontem|ontem|hoje|domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/g, " "), SMALL_WORDS)) return { ...(last as Extract<Ask, { do: "diario" }>), date: past };
  const { date, time, rest } = readWhen(u, today);
  if (!date || time || !onlyWords(rest.replace(/\bfeira\b/g, " "), SMALL_WORDS)) return null;
  if (last?.do === "refeicao") return { ...last, date, more: false };
  if (last?.do === "treino" || last?.do === "treino-e-agenda" || last?.do === "sem-treino") return { ...last, date };
  if (last?.do === "proximo-treino") return { do: "treino", date };
  return { do: "agenda", start: date, days: 1, part: null, free: last?.do === "agenda" && last.free };
}

/** Continua falando do exercício ou da receita que está em assunto. */
function sameItem({ u, thread }: Reading): Ask | null {
  const last = thread.last;
  if (wordsOf(u).length > 10) return null;
  const exercise = inSubject(last);
  if (exercise) {
    const focus: ExerciseFocus | null = /\b(parecid\w*|outr[oa]s?|alternativ\w*|substitu\w*|trocar|variac\w*|sem (?:equipamento|aparelho|halter\w*|barra)|nao (?:tiver|tenho|tem)|em casa|no lugar)\b/.test(u)
      ? "alternativas"
      : /\b(serve|servem|beneficio\w*|trabalha|musculos?|pega)\b/.test(u)
        ? "serve"
        : /\b(cuidados?|segur\w*|erros?|machuc\w*|errad[oa])\b/.test(u)
          ? "seguranca"
          : /^(?:e )?como (?:e que )?(?:se )?(?:faz|faco|fazer|executa|executo|executar)(?: isso| ele| esse)?$/.test(u)
            ? "como"
            : null;
    // Outro exercício citado é um pedido novo, não uma continuação.
    if (focus && !bestExerciseMatch(EXERCISE_LIBRARY, u.replace(/\b(?:e|se|eu|nao|tiver|tenho|para|que|serve|tem|outro|parecido|equipamento|como|faz|faco|quais|os|cuidados|casa|em)\b/g, " "))) return last?.do === "exercicio" ? { ...last, focus, or: undefined } : { do: "exercicio", name: exercise, focus, sure: true };
  }
  const recipe = last?.do === "ver-receita" ? last : null;
  if (recipe && /\b(?:adicion|coloc|poe|ponh|bot|inclu|acrescent|joga)\w*\b/.test(u) && /\blista\b|\bcompras?\b/.test(u) && /\b(?:falta\w*|ingredientes|tudo|isso|itens)\b/.test(u)) {
    return { do: "compras-da-receita", id: recipe.id, title: recipe.title };
  }
  if (recipe && /^(?:e )?(?:como (?:se )?(?:faz|faco|preparo|preparar)|qual o preparo|o que (?:eu )?preciso|quais (?:os |sao os )?ingredientes|quanto tempo(?: leva| demora)?|o que falta)(?: isso| ela| essa)?$/.test(u)) return recipe;
  // "como faço a omelete?" quando a omelete está entre as receitas mostradas.
  const listed = thread.listed?.kind === "receitas" ? thread.listed.items : [];
  if (listed.length && /\b(?:como|quero|abre|abrir|ver|receita|preparo|faco|faz|fazer|escolho|vou|gostei)\b/.test(u)) {
    const said = wordsOf(u).filter((w) => w.length >= 4 && !PICK_WORDS.has(w));
    const hits = said.length ? listed.filter((i) => said.every((w) => normalizeMessage(i.title).includes(w))) : [];
    if (hits.length === 1) return { do: "ver-receita", ...hits[0] };
  }
  return null;
}

/* ---------------------------- Memória e conversas ---------------------------- */

const SAVE =
  /^(?:(?:voce|vc)\s+)?(?:pode\s+|quero que (?:voce|vc)\s+|preciso que (?:voce|vc)\s+)?(?:lembr(?:e|a|ar)(?:-se|\s+se)?(?:\s+de)?|guard(?:e|a|ar)|memoriz(?:e|a|ar)|grav(?:e|a|ar)|salv(?:e|a|ar)|saiba|nao (?:se )?esquec(?:a|e|er)(?:\s+de)?|nunca (?:se )?esquec(?:a|e))\s+(?:que|q|isto|isso|disso|o seguinte)\b(?:\s+ai\b)?\s*[:,-]?\s*/;
const RECURRING =
  /\b(?:tod[oa]s?|cada|sempre|costumo|normalmente|geralmente|nunca)\b|\b(?:segundas|tercas|quartas|quintas|sextas|sabados|domingos)\b/;
const HABIT = /\b(?:prefiro|gosto|costumo|treino|trabalho|estudo|acordo|durmo|almoco|janto|sou|odeio|detesto|adoro|uso|moro)\b/;

function saveMemory(r: Reading): Ask | null {
  const m = SAVE.exec(r.n);
  if (!m) return /^(?:guarda|guarde|lembra|lembre|memoriza) (?:isso|uma coisa)$/.test(r.u) ? { do: "lembrar", text: "", implicit: false } : null;
  const text = r.original.slice(m[0].length).trim();
  const body = r.n.slice(m[0].length);
  // "você lembra que dia eu trabalho de casa?" pergunta o que está guardado.
  if (/^voce (?:se )?lembra\b/.test(r.u) || (/\?\s*$/.test(r.original) && /^lembra\b/.test(r.u))) return /\b(?:alergi\w+|intoleran\w+)\b/.test(body) ? { do: "perfil", what: "restricoes" } : (pastTalk(r) ?? { do: "recordar", query: body });
  // Com dia marcado é um lembrete ("lembre que amanhã tenho dentista"); hábito é lembrança.
  if (!RECURRING.test(body) && (findDate(body, r.today) || (findTime(body) && !HABIT.test(body)))) return { do: "criar-tarefa", text };
  return { do: "lembrar", text, implicit: false };
}

const FORGET =
  /^(?:voce )?(?:pode |poderia |quero que voce |quero |preciso )?(esquec(?:e|er|a)|nao (?:precisa |quero que voce )?lembr(?:ar|e|a)(?: mais)?|apag(?:a|ar|ue)|remov(?:e|er|a)|exclu(?:i|ir|a)|tir(?:a|ar|e)|delet(?:a|ar|e)|limp(?:a|ar|e))\b(.*)$/;
const FORGET_FILLER = /\b(?:que|aquilo|isso|disso|o|a|os|as|do|da|dos|das|de|sobre|eu|voce|lembrancas?|memorias?|sua|suas|minha|minhas|meu|meus|guardou|guardada|sabe|falei|disse|te|mim|tudo|toda|todas|mais|por|favor)\b/g;

function forgetMemory({ u, thread }: Reading): Ask | null {
  const m = FORGET.exec(u);
  if (!m) return null;
  const body = m[2].trim();
  const aboutMemory = /\b(?:lembrancas?|memorias?)\b/.test(body);
  const asks = /^esquec|^nao/.test(m[1]) && /^(?:que|aquilo|isso que|o que|do|da|dos|das|de|sobre|disso|tudo)\b/.test(body);
  if (!aboutMemory && !asks) return null;
  if (/^esquec/.test(m[1]) && /^de \w+[aei]r\b/.test(body)) return null;
  const query = body.replace(FORGET_FILLER, " ").replace(/\s+/g, " ").trim();
  const all = !query && (/\b(?:tudo|todas|toda)\b/.test(body) || /\b(?:suas?|minhas|as) (?:memoria|lembrancas)\b/.test(body));
  if (!query && !all) return thread.last?.do === "recordar" ? { do: "esquecer", query: thread.last.query, all: false } : { do: "lembrancas" };
  return { do: "esquecer", query, all };
}

const TASTE_NO = /^(?:eu\s+)?(?:(?:nao|n|num)\s+(?:gosto|curto|suporto)(?:\s+(?:muito|nada|mais))?(?:\s+d[eoa]s?)?|odeio|detesto|tenho nojo d[eoa]s?)\s+(?:comer\s+|tomar\s+)?/;
const TASTE_YES = /^(?:eu\s+)?(?:gosto(?:\s+(?:muito|bastante|demais))?\s+d[eoa]s?|adoro|amo)\s+(?:comer\s+|tomar\s+)?/;
const ALLERGY = /^(?:eu\s+)?(?:sou|tenho|descobri que (?:sou|tenho))\s+(?:muito\s+)?(?:alergic[oa]|alergia|intolerante|intolerancia)\s+(?:a|ao|aos|as|de|com)\s+/;
/** "Não como porco": tira das sugestões, mas só quando o que vem depois é comida. */
const AVOIDS = /^(?:eu\s+)?(?:(?:nao|n|num)\s+(?:como|bebo|tomo|posso\s+(?:comer|beber|tomar))(?:\s+mais)?|parei\s+de\s+(?:comer|beber|tomar)|evito|cortei|tirei(?=.*\bd[aeo]\s+(?:minha\s+)?(?:dieta|alimentacao|cardapio)\b))\s+(?:nada\s+(?:de|com)\s+)?/;
/** "não posso com amendoim, sou alérgica". */
const ALLERGY_AFTER = /^(?:eu\s+)?(?:nao|n)\s+(?:posso(?:\s+(?:com|comer|tomar))?|como)\s+(.+?),?\s+(?:porque\s+|pois\s+|pq\s+)?(?:eu\s+)?(?:sou\s+(?:alergic[oa]|intolerante)|tenho\s+(?:alergia|intolerancia))\s*[.!]*$/;
/** Restrições ditas pelo nome, não por um alimento. */
const NAMED: Array<[RegExp, Allergen]> = [[/\blactose\b/, "lactose"], [/\bgluten\b|\bceliac[oa]\b|\btrigo\b/, "gluten"], [/\baplv\b|\bproteina do leite\b/, "leite"], [/\bfrutos? do mar\b|\bcrustaceos?\b/, "frutos_do_mar"], [/\b(?:castanhas?|nozes|oleaginosas)\b/, "castanhas"]];
const namedAllergens = (text: string) => NAMED.filter(([re]) => re.test(normalizeMessage(text))).map(([, a]) => a);
const DIETS: Array<[RegExp, DietaryPattern]> = [[/\bvegan[oa]\b/, "vegano"], [/\bpescetarian[oa]\b/, "pescetariano"], [/\bvegetarian[oa]\b/, "vegetariano"]];

/** Gostos e restrições ditos na conversa: "não gosto de brócolis", "sou alérgico a camarão". */
function tastes(r: Reading): Ask | null {
  if (r.question) return null;
  // Tirar uma alergia muda o que é seguro comer: só em Ajustes, nunca pela conversa.
  if (/\b(?:nao (?:sou|tenho) (?:mais )?|tir\w+ .*|remov\w+ .*|apag\w+ .*|exclu\w+ .*)(?:alergi\w+|intoleran\w+)\b/.test(r.u)) return { do: "perfil", what: "restricoes" };
  // "minha filha é alérgica a ovo": é de outra pessoa, então não muda o perfil; só busca receitas sem isso.
  const others = /^(?:minha|meu|minhas|meus) (?:\w+ ){1,2}(?:e|sao|tem) (?:muito )?(?:alergic[oa]s?|alergia|intolerantes?|intolerancia) (?:a |ao |aos |as )/.exec(r.n);
  if (others) return { do: "buscar-receita", query: "", avoid: splitItems(r.original.slice(others[0].length)), slot: null, quick: false, more: false };
  const none = { do: "gostos" as const, likes: [], dislikes: [], allergies: [], diet: null, unknownAllergy: null };
  const before = ALLERGY_AFTER.exec(r.n);
  const allergy = before ? r.original.slice(before[0].indexOf(before[1]), before[0].indexOf(before[1]) + before[1].length) : tailOf(r, ALLERGY);
  if (/^(?:eu )?sou celiac[oa]$/.test(r.u)) return { ...none, allergies: ["gluten"] };
  if (allergy) {
    const named = namedAllergens(allergy);
    // "Intolerância a lactose" é uma restrição própria: não vira alergia à proteína do leite.
    const allergies = named.length ? named : detectAllergensInText(allergy);
    return { ...none, allergies, unknownAllergy: allergies.length ? null : allergy.replace(/[.!]+$/, "").slice(0, 60) };
  }
  const diet = /^(?:agora )?(?:eu )?(?:agora )?(?:sou|virei|me tornei|estou virando) \w+(?: agora)?$/.test(r.u) ? DIETS.find(([re]) => re.test(r.u))?.[1] : undefined;
  if (diet) return { ...none, diet };
  const avoided = tailOf(r, AVOIDS);
  if (avoided) {
    const cannot = /\bposso\b/.test(r.n) ? namedAllergens(avoided) : [];
    if (cannot.length) return { ...none, allergies: cannot };
    const items = splitItems(avoided.replace(/\s+d[aeo]\s+(?:minha\s+)?(?:dieta|alimenta[cç][aã]o|card[aá]pio)\b/i, ""));
    if (items.length && items.every(isFood) && !findDate(r.n, r.today)) return { ...none, dislikes: items };
  }
  const dislikes = tailOf(r, TASTE_NO);
  const likes = dislikes === null ? tailOf(r, TASTE_YES) : null;
  const said = dislikes ?? likes;
  if (!said || /^(?:dess[ea]s?|dest[ea]s?|diss?o|iss?o|ess[ea]s?|nada|nenhum[a]?|voce|mim)\b/.test(normalizeMessage(said))) return null;
  const items = splitItems(said);
  if (items.length && items.every(isFood)) return dislikes !== null ? { ...none, dislikes: items } : { ...none, likes: items };
  return { do: "lembrar", text: r.original.replace(/[.!]+$/, ""), implicit: true };
}

const TALKED = /\b(?:conversamos|conversou|conversado|papeamos|discutimos|falamos|a gente (?:ja )?falou|nos falamos|voce (?:me )?(?:falou|disse|sugeriu|recomendou|indicou))\b/;
const CONVERSATION = /\bconversas?\b/;
const TOLD = /\b(?:eu )?(?:ja )?(?:te |lhe )(?:falei|contei|disse|comentei|expliquei|pedi)\b|\bfalei para voce\b|\bcontei para voce\b/;
const TALK_FILLER = /\b(?:o que|sobre|voce|lembra|lembrar|se|da|de|do|das|dos|na|no|nossa|nossas|ultima|aquela|aquele|a|o|as|os|e|gente|nos|ja|conversas?|conversamos|conversou|conversado|falamos|falou|falei|disse|contei|comentei|expliquei|pedi|discutimos|papeamos|sugeriu|recomendou|indicou|te|lhe|me|eu|meu|minha|meus|minhas|que|ontem|anteontem|hoje|outro|dia|semana|passada|qual|quais|foi|quando|para|em|uma|um|antes|procura|procure|busca|busque|mostra|mostre|acha|ache|historico|nas|nos|algo|alguma|coisa|assunto)\b/g;

function pastTalk({ u, today }: Reading): Ask | null {
  const rest = u.replace(TALK_FILLER, " ").replace(/\s+/g, " ").trim();
  if (TALKED.test(u) || (CONVERSATION.test(u) && /\b(?:lembra|nossa|nossas|ultima|aquela|procur\w+|busc\w+|mostr\w+|historico|sobre)\b/.test(u))) {
    return { do: "conversas", query: rest, date: pastDate(u, today) };
  }
  if (TOLD.test(u)) return rest ? { do: "recordar", query: rest } : { do: "conversas", query: "", date: pastDate(u, today) };
  return null;
}

/** "lembra do treino que você agendou?": procura nas propostas que a pessoa já fez, sem repetir nenhuma. */
function pastAction({ original, u }: Reading): Ask | null {
  const terms = recallQuery(original);
  return terms ? { do: "acao-passada", terms, query: u.replace(/^(?:voce )?(?:se )?lembra /, "") } : null;
}
const BOOKED = /\b(?:agend|marc|cri|anot|combin)(?:ou|amos|aste|ado|ada)\b/;

/** Perguntas sobre o que está guardado: "o que você sabe do meu joelho?", "lembra que dia eu…?". */
function remembered(r: Reading): Ask | null {
  const { u, original } = r;
  if (isMemoryListQuestion(original) || /^(?:me )?(?:mostra|mostre|quais|ver)\b.*\blembrancas\b|^(?:o que|que) (?:voce )?(?:lembra|sabe|guardou|memorizou|tem guardado)\b.*\bmim\b/.test(u)) return { do: "lembrancas" };
  if (/\bmeu nome\b|\bquantos anos (?:eu )?tenho\b|\b(?:qual|sabe) (?:e )?(?:a )?minha idade\b|^quem sou eu$/.test(u)) return { do: "perfil", what: "eu" };
  const mine = /\b(?:eu|meu|minha|meus|minhas|me)\b/.test(u);
  const m = /^(?:o que )?(?:voce )?(?:se )?(?:lembra|sabe|guardou|memorizou|tem guardado|anotou)\s+(.+)$/.exec(u);
  if (m && mine && !/^(?:de|que) \w+[aei]r\b/.test(m[1])) return pastTalk(r) ?? pastTraining({ ...r, u: m[1] }) ?? { do: "recordar", query: m[1] };
  if (/\b(?:eu )?(?:prefiro|gosto(?: mais)?)\b/.test(u) && /^(?:qual|quais|quando|a que horas|que horario|em que|o que|onde|como)\b/.test(u)) return { do: "recordar", query: u };
  return null;
}

/* --------------------------------- Pedidos --------------------------------- */

const POLITE = "^(?:(?:por favor|pfv|pf),?\\s+)?(?:(?:voce|vc|eu)\\s+)?(?:(?:pode|poderia|consegue|quero|queria|preciso|gostaria de|vamos|da (?:para|pra)|tem como)\\s+)?(?:por favor,?\\s+)?(?:me\\s+)?";
/** Verbos de criar em todas as formas do pedido: "marca", "marque", "marcar", "coloque", "insira". */
const MAKE = "(?:(?:cri|adicion|acrescent|anot|agend|reserv|registr|bot|inclu|poe|ponh)(?:e|ar|a|r|ir|ua|i)?|(?:marc|coloc)(?:a|ar)?|(?:marqu|coloqu)e|ins(?:ira|ere|erir)|program(?:e|ar))";
/** Palavras que a pessoa põe entre o verbo e o pedido: "marca aí para mim". */
const FILL = "(?:\\s+(?:ai|aqui|(?:para|pra) mim|por favor))*";
/** Comandos de criar algo (a pessoa ainda confirma). */
export const TASK_PREFIX = new RegExp(
  `${POLITE}(?:(?:${MAKE}|fac(?:a|o)|faz(?:er)?)${FILL}\\s+(?:(?:um|uma|o|a|mais um|mais uma|nov[oa]|outr[oa])\\s+)*(?:tarefa|lembrete|pendencia)s?(?:\\s+(?:de|para|pra|que))?|(?:lembr|avis|record)(?:e|ar|a)(?:-me)?(?:\\s+(?:de|que|pra|para))?|(?:nao\\s+me\\s+deix(?:a|e)|nao\\s+posso|nao\\s+deixa\\s+eu)\\s+esquecer(?:\\s+d[eoa]s?|\\s+que)?|nao\\s+(?:se\\s+)?esquec(?:e|er|a)\\s+d[eoa]s?|anot(?:a|e|ar)(?:\\s+(?:ai|isso|pra mim|para mim))?|lembrete|tarefa)\\b\\s*[:,-]?\\s*`,
);
export const EVENT_PREFIX = new RegExp(
  `${POLITE}${MAKE}${FILL}\\s+(?:(?:um|uma|o|a|meu|minha|novo|nova)\\s+)*(?:(?:compromisso|evento)\\b)?(?:\\s*(?:de|para|pra|na (?:minha )?agenda|no (?:meu )?calendario)\\b)?\\s*[:,-]?\\s*`,
);
/** "marque", "agende" e "reserve" falam de compromisso mesmo sem dia nem horário. */
const BOOKING = new RegExp(`${POLITE}(?:marc|marqu|agend|reserv|program)`);
/** "adicione pagar a luz amanhã": depois do verbo de criar vem outra ação, que é uma tarefa. Treino continua sendo compromisso. */
const ACTION_FIRST = /^(?!(?:jantar|lugar|bar|par|mar|lar|celular|mulher|treinar|malhar)\b)(?:[a-z]+(?:ar|er|ir)|ir|por)\s/;
const IN_AGENDA = /\s*\bn(?:a|o) (?:minha |meu )?(?:agenda|calendario)\b/;
/** Um segundo pedido de criar na mesma frase: "… e me lembre de levar os exames". */
const AND_MAKE = new RegExp(`(?:\\s*[,;.]\\s*(?:e\\s+)?|\\s+e\\s+)(?:tambem\\s+|depois\\s+)?(?=(?:(?:crie|cria|adicione|adiciona|acrescente|marque|coloque|coloca|agende|insira|anote|bote|registre)\\s|me\\s+(?:lembr|avis)[ea]\\s))`);
/** Outra pergunta junto do pedido de criar: "… e me diga o que posso comer agora". */
const SECOND_ASK =
  /(?:\s*[,;.]\s*(?:e\s+)?|\s+e\s+)(?:tambem\s+|depois\s+)?(?=(?:me\s+(?:diga|diz|fale?|mostr[ae]|expli(?:que|ca)|sug(?:ira|ere)|cont[ae]|mand[ae]|pass[ae]|ajud[ae]|indi(?:que|ca)|recomend[ae])|diga|mostre|explique|sugira|monte|organize|calcule|verifique|veja se)\s|(?:qual|quais|o que|que horas|quanto|quantos|quantas|tenho|posso|devo|da tempo|atrapalha)\s.*\?)/;
const DAY_NAME = "(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira|s)?";
/** "segunda e quarta", "na terça, quinta e sábado": cada dia vira um cartão. */
const DAY_LIST = new RegExp(`\\b(?:n?[ao]s? )?${DAY_NAME}(?:\\s*(?:,|\\be\\b)\\s*(?:n?[ao]s? |toda )?${DAY_NAME})+\\b`);
/** Mais alguma coisa além de criar: outra pergunta, outro pedido, várias coisas ou algo dito antes. */
const AND_MORE = /(?:^|[,;.!?]\s*|\s)(?:e|depois|tambem|mas|ou)\s+(?:me\s+)?(?:diga|diz|fale?|mostre?|mostra|explique|explica|sugira|sugere|monte|monta|organize|organiza|calcule|calcula|veja|conte|envie|mande|manda|qual|quais|quanto|quantos|quantas|como|o que|que horas|onde|por que|tenho|posso|devo|da tempo|cri[ae]|adicion[ae]|marque|coloque|agende|lembr[ae]|avis[ae])\b/;
const MANY = /\b(?:tarefas|lembretes|pendencias|compromissos|eventos|reunioes|consultas|cada|ambos|ambas|vari[oa]s|alguns|algumas|dias alternados|dia sim|dias uteis|tod[oa]s (?:as|os)(?! (?:dias|meses|semanas|segundas?|tercas?|quartas?|quintas?|sextas?|sabados?|domingos?)\b))\b|\bde (?:segunda|terca|quarta|quinta|sexta|sabado|domingo)\S* (?:a|ate) /;
const REFERS = /\b(?:isso|isto|disso|nisso|aquilo|ess[ea]s?|aquel[ea]s?|acima|anterior|mesm[oa]|que (?:voce|eu) \w+|sugeri\w*|recomend\w*)\b/;
const ASKS_TO_MAKE = new RegExp(`${POLITE}(?:${MAKE}|fazer|lembrar|avisar)\\b`);

/**
 * O pedido de criar já traz tudo o que o cartão precisa, e nada além disso. Com a IA externa ligada, o app monta esse
 * cartão sozinho: ele sempre aparece, o dia e o horário saem certos e nada vai para fora. Todo o resto continua com a IA.
 */
export function readyToCreate(ask: Ask, message: string, today: string): boolean {
  const asks = ask.do === "criar-varios" ? ask.asks : ask.do === "criar-tarefa" || ask.do === "criar-compromisso" ? [ask] : [];
  // Uma frase só: textos maiores trazem detalhes que a IA lê melhor.
  if (!asks.length || message.length > 240 || /\n\s*\S|[.!?]\s+\S/.test(message.trim())) return false;
  if (!asks.every((a) => hasAll(a, today) && !a.more)) return false;
  const n = normalizeMessage(message.trim());
  if (/\?/.test(n) && !ASKS_TO_MAKE.test(n)) return false;
  if (MANY.test(n) || REFERS.test(n)) return false;
  return asks.every((a) => !AND_MORE.test(normalizeMessage(a.text)));
}

/** Consultas que o app responde por inteiro com os próprios dados, sem opinar. */
const FACTS = new Set<Ask["do"]>(["treino", "proximo-treino", "ultimo-treino", "carga", "treino-e-agenda", "exercicios-de", "agenda", "evento", "horario", "tarefas", "pendencias", "geladeira", "compras", "diario", "termo", "exercicio", "agua", "sono", "habitos", "peso", "contagem", "tela", "ajuda"]);
const FOOD_IDEAS = new Set<Ask["do"]>(["refeicao", "buscar-receita", "receitas-com", "ver-receita"]);
/** A pessoa quer opinião, motivo ou ajuda: isso é com a IA. */
const WANTS_OPINION = /\b(?:por ?que|pq|dev(?:o|eria|emos)|melhor(?:es|ar)?|pior|ajud\w*|dicas?|conselhos?|sug(?:er|ir)\w*|recomend\w*|ach(?:a|as|ou)|compar\w*|analis\w*|motivo|atrapalh\w*|vale a pena|bo[am]s?|ruim|ruins|suficiente|certo|errad[oa]|normal|saudave(?:l|is)|ideal|enquanto|mas|porem|troc\w*|mud\w*|adapt\w*|organiz\w*|mont\w*)\b/;

/** Uma pergunta direta, de uma frase só, que o app responde sozinho tão bem quanto a IA. */
export function plainLookup(ask: Ask, message: string): boolean {
  const text = message.trim();
  if (text.length > 90 || /\n\s*\S|[.!?]\s+\S/.test(text)) return false;
  const n = normalizeMessage(text);
  if (WANTS_OPINION.test(n) || AND_MORE.test(n)) return false;
  if (ask.do === "exercicio") return ask.sure;
  return FOOD_IDEAS.has(ask.do) || (FACTS.has(ask.do) && !/\b(?:posso|preciso|consigo)\b/.test(n));
}

const HAVE_EVENT = /^(?:eu\s+)?(?:tenho|vou ter|terei|vai ter)\s+(?:(?:um|uma|o|a)\s+)?/;
/** "preciso ir no médico", "vou ao cinema sexta": o compromisso é o lugar. */
const GO_TO = /^(?:eu\s+)?(?:preciso|tenho\s+que|tenho\s+de|vou|devo)\s+(?:(?:ir|passar)\s+)?(?:n[oa]s?|ao?s?|em)\s+(?:um\s+|uma\s+)?/;
const TRAVEL = /^(?:eu\s+)?(?:vou\s+viajar|viajo)\b|\b(?:eu\s+)?(?:viajo|vou\s+viajar)$/;
const MUST_DO = /^(?:eu\s+)?(?:tenho que|tenho de|preciso|vou ter que|precisava|tinha que)\s+(?=\w+[aei]r\b)/;
const NOT_A_TASK = /\b(?:treinar|malhar|comer|almocar|jantar|lanchar|dormir|beber|descansar|emagrecer|organizar|saber|ver)\b/;

/** Um pedido de criar ou, quando a frase traz mais de um, todos eles. */
function creating(r: Reading): Ask | null {
  const first = AND_MAKE.exec(r.n);
  const piece = (start: number, end?: number): Reading => {
    const original = r.original.slice(start, end).trim();
    const n = normalizeMessage(original);
    return { ...r, original, n, u: plainWords(original), question: false };
  };
  if (first && first.index > 0) {
    const asks = [piece(0, first.index), piece(first.index + first[0].length)].flatMap((part) => {
      const ask = creating(part);
      return ask?.do === "criar-varios" ? ask.asks : ask ? [ask as CreateAsk] : [null];
    });
    // Só separa quando cada parte é um pedido completo: "comprar tinta e marca texto" é uma coisa só.
    if (asks.every((a): a is CreateAsk => a !== null && hasAll(a, r.today))) return { do: "criar-varios", asks };
  }
  const second = SECOND_ASK.exec(r.n);
  if (second && second.index > 0) {
    const ask = creating(piece(0, second.index));
    if ((ask?.do === "criar-tarefa" || ask?.do === "criar-compromisso") && hasAll(ask, r.today)) return { ...ask, more: r.original.slice(second.index + second[0].length).trim() };
  }
  const ask = createOne(r);
  if (ask?.do !== "criar-tarefa" && ask?.do !== "criar-compromisso") return ask;
  const days = hasAll(ask, r.today) ? DAY_LIST.exec(normalizeMessage(ask.text)) : null;
  if (!days) return ask;
  const asks = (days[0].match(new RegExp(DAY_NAME, "g")) ?? []).map((day) => ({ ...ask, text: `${ask.text.slice(0, days.index)}${day.replace(/s$/, "")}${ask.text.slice(days.index + days[0].length)}` }));
  return { do: "criar-varios", asks };
}

/** O pedido já diz o que é (e, no compromisso, quando é). */
const hasAll = (ask: Ask, today: string) =>
  (ask.do === "criar-tarefa" && untimed(ask.text).length >= 2) || (ask.do === "criar-compromisso" && ask.missing === null && untimed(ask.text).length >= 2 && findDate(normalizeMessage(ask.text), today) !== null);

function createOne(r: Reading): Ask | null {
  const { n, u, today } = r;
  const date = findDate(n, today);
  const time = findTimeRange(n) ?? findTime(n);
  if (/\bcomo (?:ja )?(?:feit[oa]s?|conclu\w+|pront[oa]s?|finalizad[oa]s?)\b|^(?:eu )?(?:ja )?(?:conclui\w*|finaliz\w*)\b/.test(u)) return null;
  // Agendar um treino avulso cria só um compromisso: nunca muda a ficha nem a rotina.
  const workout = /^(?:(?:quero|pode|voce pode|preciso) )?(?:agendar|agende|agenda|marcar|marque|marca) (?:um |o |meu )?(?=treino\b)/.exec(n);
  if (workout) return { do: "criar-compromisso", text: r.original.slice(workout[0].length), missing: parseWeekdays(n).length > 1 ? "um-dia" : date ? null : "data" };

  // "daqui a meia hora me lembra de ligar pra Ana": o dia ou o horário vem antes do pedido.
  const late = /^(.{3,40}?)[\s,]+me\s+(?:lembr|avis)\w*\s+(?:de|que|pra|para)\s+/.exec(n);
  if (late && !untimed(late[1])) return { do: "criar-tarefa", text: `${r.original.slice(late[0].length)} ${r.original.slice(0, late[1].length)}`.trim() };
  const asksHow = /^como (?:que )?(?:eu )?(?:faco para |posso |consigo )?(?:cri|adicion|marc|agend|coloc)\w* (?:um |uma |o |a )?(tarefa|lembrete|compromisso|evento)s?$/.exec(u);
  if (asksHow) return /^(?:tarefa|lembrete)/.test(asksHow[1]) ? { do: "criar-tarefa", text: "" } : { do: "criar-compromisso", text: "", missing: "titulo" };
  const task = TASK_PREFIX.exec(n);
  if (task && !/\bna (?:minha )?agenda\b/.test(n)) {
    // "crie um lembrete de água", sem horário: é o lembrete do próprio app.
    if (/\blembretes?\b/.test(task[0]) && !date && !time && REMINDER_TOPIC.test(u)) return { do: "lembretes", text: r.original };
    const text = r.original.slice(task[0].length).trim();
    // "crie uma tarefa e me diga o que comer": ainda falta dizer qual é a tarefa.
    return { do: "criar-tarefa", text: /^e\s/.test(normalizeMessage(text)) ? "" : text };
  }
  const go = r.question ? null : GO_TO.exec(n);
  if (go && new RegExp(`^${EVENT_NOUN.source}`).test(n.slice(go[0].length))) return { do: "criar-compromisso", text: r.original.slice(go[0].length), missing: date ? null : "data" };
  if (!r.question && date && TRAVEL.test(n.replace(/[.!\s]+$/, ""))) return { do: "criar-compromisso", text: `Viagem ${r.original.slice(date.span.start, date.span.end)}`, missing: null };
  if (!r.question && MUST_DO.test(n) && (date || time) && !NOT_A_TASK.test(u)) return { do: "criar-tarefa", text: r.original.slice(MUST_DO.exec(n)![0].length).trim() };

  const event = EVENT_PREFIX.exec(n);
  // "crie três tarefas para amanhã": falta dizer quais.
  if (event && /^(?:dois|duas|tres|quatro|cinco|seis|\d{1,2}|alg\w+|vari\w+|umas?|uns)\s+(?:tarefas|lembretes|pendencias|compromissos|eventos|coisas)\b/.test(n.slice(event[0].length))) return { do: "criar-tarefa", text: "" };
  // O alarme do celular não é um compromisso: outra regra explica o que o app faz.
  if (event && !/\b(?:despertador|alarme)\b/.test(u)) {
    const where = IN_AGENDA.exec(n.slice(event[0].length));
    const rest = r.original.slice(event[0].length);
    const text = (where ? rest.slice(0, where.index) + rest.slice(where.index + where[0].length) : rest).trim();
    const booking = BOOKING.test(n) || Boolean(where) || /\b(?:compromisso|evento|agenda|calendario)\b/.test(event[0]);
    const noun = EVENT_NOUN.test(u);
    if (!noun && !date && !time && !booking) return null;
    if (!booking && !noun && ACTION_FIRST.test(normalizeMessage(text)) && !findTimeRange(n)) return { do: "criar-tarefa", text };
    const title = cutSpans(normalizeMessage(text), [findDate(normalizeMessage(text), today)?.span, (findTimeRange(normalizeMessage(text)) ?? findTime(normalizeMessage(text)))?.span].filter((s): s is Span => Boolean(s)));
    const named = title.replace(/\b(?:para|pra|as|no|na|o|a|dia|de|das|um|uma|compromisso|evento)\b/g, "").trim().length >= 2;
    return { do: "criar-compromisso", text, missing: !named ? "titulo" : date ? null : "data" };
  }
  // "consulta na terça às 9", "reunião amanhã 15h": sem verbo, mas com dia marcado.
  if (!r.question && date && wordsOf(u).length <= 12 && new RegExp(`^(?:(?:um|uma|o|a|meu|minha) )?${EVENT_NOUN.source}`).test(u) && !/\b(?:foi|era|estava|cancel\w+|acabou)\b/.test(u)) return { do: "criar-compromisso", text: r.original, missing: null };
  if (!r.question && HAVE_EVENT.test(n) && EVENT_NOUN.test(u) && date) return { do: "criar-compromisso", text: r.original.slice(HAVE_EVENT.exec(n)![0].length).trim(), missing: null };
  return null;
}

const REMINDER_REQUEST = /\b(?:ativ|lig|desativ|deslig|par[ae]|parar|tir[ae]|quero|mud|alter|configur|colo(?:c|qu)|program)\w*\b.*\b(?:lembretes?|notificac\w*|avisos?|alertas?)\b/;
const REMINDER_TOPIC = /\b(?:agua|hidrat\w*|beber|along\w*|habitos?|sono|dormir|refeic\w*|comer|treino|treinar|academia|moviment\w*|caminhad\w*)\b/;
const ROUTINE_TOPIC = /\b(?:treinar|treino|treinos|academia)\b/;
const ROUTINE_CHANGE = /\b(?:mud\w*|alter\w*|defin\w*|troc\w*|passar a|passe a|ajust\w*)\b/;
const PLAN_REQUEST = /\b(?:mont|cri|fac|faz|ger|sugir|suger|prepar|quero|preciso|me de|me da|me passa)\w*\b.*\b(?:fichas?|plano de treino|programa de treino|treino novo|novo treino|divisao de treino)\b/;

function trainingSetup(r: Reading): Ask | null {
  const { u, n } = r;
  if (REMINDER_REQUEST.test(u) && REMINDER_TOPIC.test(u)) return { do: "lembretes", text: r.original };
  // "me avisa 30 minutos antes do treino": é o lembrete do app, não uma tarefa.
  if (/\b(?:avis|lembr)\w*\b.*\bantes d[eoa] (?:treino|treinar|academia|dormir)\b/.test(u) && !findDate(n, r.today)) return { do: "lembretes", text: r.original };
  if (/\bnao (?:quero|vou|posso|consigo)\b/.test(u)) return null;
  if (ROUTINE_TOPIC.test(u) && !/\bfichas?\b/.test(u) && (ROUTINE_CHANGE.test(u) || /\b(?:quero|prefiro|vou)\b/.test(u)) && !r.question) {
    const days = parseWeekdays(n);
    // "vou treinar na sexta" é um plano pontual; mudar a rotina pede verbo de mudança ou vários dias.
    if (days.length >= 2 || (days.length === 1 && ROUTINE_CHANGE.test(u))) return { do: "rotina", text: r.original, missing: false };
    // Só o horário ("mudar meu treino para 6h") mantém os dias; só a quantidade ("4 vezes por semana") pede os dias.
    if (ROUTINE_CHANGE.test(u) && findTime(n) && !findDate(n, r.today)) return { do: "rotina", text: r.original, missing: false };
    if (/\b(?:\d|uma|duas|tres|quatro|cinco|seis) (?:vezes|vez|dias|x)\b/.test(u)) return { do: "rotina", text: r.original, missing: true };
  }
  if (PLAN_REQUEST.test(u) && !/\b(?:ver|abrir|mostr\w*|minhas? fichas?|ficha de hoje)\b/.test(u)) return { do: "ficha" };
  return null;
}

const CANNOT = /\b(?:nao (?:vou|quero|consigo|posso|pude|consegui|da|vai dar|deu|estou (?:a fim|afim|com vontade)|tenho (?:tempo|vontade|como|animo)|vai rolar|rola)|nem (?:quero|vou)|sem (?:tempo|vontade|animo|coragem|pique|disposicao)|vou faltar|faltar|faltei|pular|matar|perdi|nao treinei|nao fui)\b/;
const LOW_MOOD = /\b(?:desanimad[oa]|desanimo|desmotivad[oa]|preguica|sem (?:vontade|animo|coragem|pique|disposicao)|nao estou (?:a fim|afim|com vontade)|nao tenho (?:vontade|animo))\b/;

/** "não vou conseguir treinar hoje", "tô desanimado pra treinar". */
function skipping({ u, today }: Reading): Ask | null {
  // Falta que já passou: não há o que marcar, só seguir.
  if (/\b(?:faltei|pulei|furei|nao (?:fui|treinei)|(?:fiquei|estou|to) .*sem treinar)\b/.test(u) && /\b(?:ontem|anteontem|dias|semanas?|mes|meses|domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.test(u) && !/\b(?:aula|escola|trabalho|prova|consulta)\b/.test(u)) return { do: "orientar", about: "faltei" };
  if (!/\b(?:treinar|treino|treinei|academia|exercicios?)\b/.test(u) || /\bnao (?:sei|lembro|entendi|achei|encontr\w+|gostei|gosto)\b/.test(u)) return null;
  // "remarcar o treino de hoje para amanhã": mostra como agendar e como liberar o dia.
  if (/\b(?:remarc|adi|transfer|pass|jog)\w* (?:o |meu )?treino\b/.test(u) && !/\bsemana\b/.test(u)) return { do: "sem-treino", date: /\btreino de amanha\b/.test(u) ? addDays(today, 1) : today, mood: false };
  const mood = LOW_MOOD.test(u);
  if (!mood && !CANNOT.test(u) && !/\b(?:cancel|desmarc)\w* (?:o |meu )?treino\b|\bposso (?:nao treinar|pular|faltar)\b/.test(u)) return null;
  return { do: "sem-treino", date: findDate(u, today)?.date ?? today, mood };
}

function resting({ u, today, question }: Reading): Ask | null {
  if (question || !/\b(?:descanso|descansar|folga|folgar)\b/.test(u)) return null;
  const date = findDate(u, today)?.date;
  const asked =
    /\b(?:mar(?:c|qu)|colo(?:c|qu)|agend|bot|poe|cri|adicion|registr|inclu)\w*\b.*\b(?:descanso|descansar|folga)\b/.test(u) ||
    (date && /\b(?:quero|vou|queria|preciso|gostaria|pretendo|prefiro)\b.*\b(?:descans\w+|folga\w*)\b/.test(u)) ||
    (date && /^(?:um )?(?:dia de )?(?:descanso|descansar|folga)\b/.test(u));
  return asked ? { do: "descanso", date: date ?? today, type: /\bativo\b/.test(u) ? "ativo" : "total" } : null;
}

const ADD = "(?:adicion|colo(?:c|qu)|acrescent|inclu|anot|bot|poe|ponh|jog|ins[ie]r|registr|cadastr)\\w*";
const TO_LIST = new RegExp(`${POLITE}${ADD}\\s+(.+?)\\s+(?:n[ao]|para a|pra|a)\\s+(?:minha\\s+)?(?:lista(?:\\s+d[eoa]\\s+(?:compras?|mercado|supermercado|feira))?|compras)\\b`);
const TO_FRIDGE = new RegExp(`${POLITE}${ADD}\\s+(.+?)\\s+(?:na|no)\\s+(?:minha\\s+|meu\\s+)?(?:geladeira|despensa|freezer|armario)\\b`);
const TO_BUY = /^(?:(?:\w+\s+){1,4}pediu\s+(?:para|pra)\s+(?:eu\s+)?|(?:eu\s+)?(?:preciso|tenho que|falta|vou|quero)\s+(?:de\s+)?)comprar\s+(.+)$/;
/** "adiciona banana e uva", sem dizer onde: vai para a lista de compras, e a pessoa confere no cartão. */
const JUST_ADD = /^(?:adicion|acrescent|inclu)\w*\s+(?:comprar\s+)?(.+)$/;
const BOUGHT = /^(?:eu\s+)?(?:ja\s+)?(?:comprei|acabei de comprar|trouxe|chegou|chegaram|guardei)\s+(.+?)(?:\s+(?:hoje|agora|no mercado|na feira|no supermercado|na geladeira|na despensa|pra casa|para casa))*\s*[.!]*$/;

/** "acabou o leite" e "o leite acabou". */
const RAN_OUT = /^(?:ja\s+)?(?:acabou|acabaram|terminou|esta acabando|estao acabando|ta acabando)\s+(.+?)\s*[.!]*$/;
const RAN_OUT_AFTER = /^(.+?)\s+(?:ja\s+)?(?:acabou|acabaram|esta acabando|estao acabando|ta acabando)\s*[.!]*$/;

function groceries(r: Reading): Ask | null {
  const items = (re: RegExp) => {
    const m = re.exec(r.n);
    if (!m) return [];
    const start = m.index + m[0].indexOf(m[1], m[0].startsWith(m[1]) ? 0 : 1);
    // "banana maçã e uva": duas comidas seguidas são dois itens.
    return splitItems(r.original.slice(start, start + m[1].length)).flatMap((item) => (item.includes(" ") && item.split(" ").every((w) => w.length > 2 && isFood(w)) ? item.split(" ") : [item]));
  };
  const list = items(TO_LIST);
  if (list.length && !/\b(?:o que falta|que falta)\b/.test(r.u)) return { do: "compras-adicionar", items: list };
  const fridge = items(TO_FRIDGE);
  if (fridge.length) return { do: "geladeira-adicionar", items: fridge };
  if (/^(?:voce )?(?:pode )?(?:tir|remov|apag|risc|delet|exclu)\w* .+ d[ae] (?:minha )?(?:lista|geladeira|despensa)\b/.test(r.u)) return { do: "orientar", about: "tirar-da-lista" };
  const athome = /^(?:eu )?(?:ainda )?(?:tem|tenho|temos) (.+?) (?:em casa|na geladeira|na despensa|no armario|no freezer)$/.exec(r.u);
  if (r.question && athome && isFood(athome[1])) return { do: "geladeira", expiring: false, item: athome[1] };
  if (r.question) return null;
  const over = [...items(RAN_OUT), ...items(RAN_OUT_AFTER)];
  if (over.length && over.every(isFood)) return { do: "compras-adicionar", items: over };
  const buy = findDate(r.n, r.today) ? [] : items(TO_BUY);
  if (buy.length && buy.every(isFood)) return { do: "compras-adicionar", items: buy };
  // Com dia ou horário ("adicione comprar leite amanhã às 18h"), é uma tarefa.
  const added = slotIn(r.u) || findDate(r.n, r.today) || findTime(r.n) ? [] : items(JUST_ADD);
  if (added.length && added.every(isFood)) return { do: "compras-adicionar", items: added };
  const bought = items(BOUGHT);
  return bought.length && bought.some(isFood) ? { do: "geladeira-adicionar", items: bought.filter(isFood) } : null;
}

const CHANGE = /^(?:voce )?(?:pode |poderia |consegue |quero |preciso |queria |da para |tem como |como (?:eu )?)?(cancel|desmar(?:c|qu)|remar(?:c|qu)|adi|exclu|apag|apagu|remov|delet|tir|mud|tro(?:c|qu)|reagend|transfer|transfir|conclu|finaliz|ris(?:c|qu))(?:o|a|ar|e|er|ir|i|ua|uir)?\s+(.+)$/;

const subjectOf = (text: string) => text.replace(/\b(?:o|a|os|as|meu|minha|meus|minhas|de|do|da|todas?|todos?|tarefas?|compromissos?|eventos?|horario|agenda|para|esse|essa|aquele|aquela|por favor|hoje|ja)\b/g, " ").replace(/\s+/g, " ").trim();

/** Mexer em algo que já está na agenda ou nas tarefas: o assistente mostra onde, sem alterar. */
function changing({ u, thread }: Reading): Ask | null {
  const done = /^(?:voce )?(?:pode )?(?:mar(?:c|qu)|colo(?:c|qu))\w* (.*)\bcomo (?:ja )?(?:feit[oa]|concluid[oa]|pront[oa])\b(.*)$/.exec(u);
  const finished = /^(?:eu )?(?:ja )?(?:terminei|conclui|paguei|entreguei|resolvi) (?:de )?(.+)$/.exec(u);
  if (finished && /\b(?:treino|treinar|academia|serie|series|exercicios?)\b/.test(finished[1])) return null;
  if (done || finished) return { do: "mexer-agenda", what: "tarefa", verb: "concluir", query: subjectOf(done ? `${done[1]} ${done[2]}` : finished![1]) };
  // "muda meu almoço pra 13h": é o horário da rotina, que fica em Ajustes.
  if (/\b(?:mud|troc|alter|pass|ajust|adiant|atras)\w*\b.*\b(?:cafe da manha|almoco|jantar|ceia|lanche|dormir|acordar)\b/.test(u) && findTime(u) && !EVENT_NOUN.test(u)) return { do: "orientar", about: "mudar-horario" };
  if (/^(?:cancel|desmarc|apag|limp)\w* (?:tudo|todos|minha agenda)\b/.test(u) && !/\b(?:conversas?|lembrancas?|memoria|sobre mim)\b/.test(u)) return { do: "mexer-agenda", what: "compromisso", verb: "cancelar", query: "" };
  const m = CHANGE.exec(u) ?? (/^ja fiz (.+)$/.exec(u) ? (["", "conclu", u.replace(/^ja \w+ /, "")] as unknown as RegExpExecArray) : null);
  if (!m || /\b(?:lembretes?|notificac\w*|lista|geladeira|receita|refeicao|senha|conta|conversa|historico)\b/.test(m[2])) return null;
  const task = /\b(?:tarefas?|pendencias?|afazeres)\b/.test(m[2]);
  const event = /\bagenda\b/.test(m[2]) || EVENT_NOUN.test(m[2]);
  const subject = thread.last?.do === "tarefas" || thread.last?.do === "pendencias" ? "tarefa" : thread.last?.do === "agenda" || thread.last?.do === "evento" ? "compromisso" : null;
  if (!task && !event && !subject) return null;
  const verb = /^conclu|^finaliz|^risc/.test(m[1]) ? "concluir" : /^(?:remar|adi|mud|tro|reagend|transf)/.test(m[1]) ? "mudar" : "cancelar";
  return { do: "mexer-agenda", what: task || (!event && subject === "tarefa") ? "tarefa" : "compromisso", verb, query: subjectOf(cutSpans(m[2], [findDate(m[2], "2026-01-01")?.span, findTime(m[2])?.span].filter((s): s is Span => Boolean(s)))) };
}

/* --------------------------------- Perguntas --------------------------------- */

const PAIN = /\b(?:dor|dores|doi|doem|doendo|dolorid[oa]|machu[cq]\w*|lesao|lesionad[oa]|lesionei|torci|torcao|distensao|estiramento|inflamad[oa])\b/;
const LOAD = /\b(?:peguei|pego|pegava|pegando|levant\w+|usei|uso|carga|cargas|kg|quilos|recorde|maxim[oa]|pr|(?:coloco|coloquei|boto|botei|ponho|pus)(?: de (?:peso|carga|kg|quilos))?)\b.*?\b(?:no|na|do|da|de|em|com|nos)\s+(.+?)(?:\s+(?:da ultima vez|na ultima vez|ultima vez|por ultimo|mesmo|ontem|hoje|semana passada|no ultimo treino))*$/;
const EXPLAIN = /\b(?:como (?:eu )?(?:(?:e )?que (?:se )?)?(?:devo )?(?:faco|faz|fazer|se faz|executo|executar|realizo|realizar)|como e (?:o|a) (?:exercicio |movimento )?|qual (?:a|e a) (?:forma|execucao) (?:certa |correta )?(?:de|do|da)(?: fazer)?|explique|explica|explicar|me ensina|me ensine|ensina|ensine|para que serve|o que (?:e|significa|quer dizer)|nao sei (?:como )?(?:fazer|se faz|faz))\s+(?:o |a |um |uma |os |as )?(?:exercicio |movimento )?(?:de |do |da )?(.+)$/;
const EXPLAIN_FILLER = /\b(?:corretamente|direito|certo|certinho|correto|correta|da forma (?:certa|correta)|do jeito (?:certo|correto)|com seguranca|sem me machucar|por favor|em casa|na academia)\b/g;
const WHEN_IS = /^(?:e )?(?:a |em )?(?:que horas?|quando|que dia|qual (?:e )?(?:o )?(?:dia|horario|data)|onde)(?: (?:e|sera|vai ser|fica|comeca|eu tenho|tenho|eu vou|vou|esta marcad[oa]|vai ter|foi|mesmo|que|eu))*(?: (?:o|a|os|as|meu|minha|no|na|ao|do|da|aquele|aquela|esse|essa|de))* (.+)$/;
const COOK = /\b(?:o que|que) (?:eu )?(?:(?:posso|da para|consigo|podemos|devo|vou) (?:fazer|preparar|cozinhar)|faco|preparo|cozinho)\b/;

/** "posso subir a carga?", "quando devo aumentar o peso no supino?": pede orientação, não o histórico. */
const MORE_LOAD = /\b(?:aumentar|aumento|subir|subo|progredir|mudar|mudo|acrescentar|(?:colocar|botar|por|pegar|usar|levantar) mais)\b.*\b(?:cargas?|peso)\b/;
const WANTS = /\b(?:devo|deveria|posso|preciso|quero|queria|hora|quando|como|vale a pena|sera que|da para)\b/;

const EATING = /\b(?:comer|como|beber|bebo|tomar|tomo|lanche|lanchar|alimento\w*|refeic\w+|antes d[eo]|depois d[eo])\b/;

function aboutTraining(r: Reading): Ask | null {
  const { u, today, original, thread } = r;
  if (combinedRoutineQuery(original)) return { do: "treino-e-agenda", date: findDate(u, today)?.date ?? today };
  if (MORE_LOAD.test(u) && WANTS.test(u) && !/\b(?:meu|de) peso\b/.test(u)) {
    const exercise = named(u).exercise ?? (wordsOf(u).length <= 8 ? inSubject(thread.last) : null);
    if (exercise) return { do: "carga", exercise };
    // "quero aumentar o peso", sozinho, pode ser o do corpo.
    if (/\bcargas?\b|\b(?:quando|hora)\b|\b(?:trein\w+|academia|exercicios?|series?|ficha)\b/.test(u)) return { do: "orientar", about: "ajustar-carga" };
  }
  const load = LOAD.exec(u);
  if (load) {
    const name = load[1].replace(/\b(?:meu|minha|o|a|ultimo|treino)\b/g, " ").trim();
    if (name && !isFood(name) && bestExerciseMatch(EXERCISE_LIBRARY, name)) return { do: "carga", exercise: name };
  }
  // "quanto peguei nesse?" logo depois de falar de um exercício.
  if (thread.last?.do === "exercicio" && wordsOf(u).length <= 7 && /\b(?:peguei|pego|levantei|usei|carga|peso|kg|quilos|recorde)\b/.test(u)) return { do: "carga", exercise: thread.last.name };
  if (!EATING.test(u) && /\b(?:ja treinei|treinei hoje|acabei de treinar|(?:terminei|acabei|conclui|finalizei|fiz) (?:o |meu |de fazer o )?(?:treino|treinar)|(?:voltei|cheguei|sai) d[ao] (?:academia|treino))\b/.test(u) && !/\bquando\b|\b(?:ontem|anteontem)\b/.test(u)) return { do: "treinei" };
  if (/\btrein\w*\b.*\b(?:rapid\w*|curt[oa]|expresso|(?:10|15|20|25|30) min\w*)\b|\b(?:so tenho|tenho (?:so|pouco)|com pouco tempo)\b.*\btrein/.test(u) && !EATING.test(u)) return { do: "orientar", about: "pouco-tempo" };
  // "quantas repetições faço no supino?", "qual o peso ideal pro agachamento?".
  if (/\b(?:quant[oa]s (?:series?|repeticoes|reps|vezes)|(?:peso|carga) (?:ideal|cert[oa]|recomendad[oa]|devo|usar)|quanto (?:de )?(?:peso|carga|descanso)|(?:descanso|descansar|pausa|intervalo) (?:entre|das|de) (?:as |uma |cada )?series?)\b/.test(u) && !/\b(?:fiz|completei|marquei|treinei|dia|semana|mes)\b/.test(u)) {
    const named = bestExerciseMatch(EXERCISE_LIBRARY, u.replace(/\b(?:quant[oa]s?|qual|series?|repeticoes|reps|vezes|peso|carga|ideal|cert[oa]|recomendad[oa]|devo|usar|faco|fazer|entre|descanso|descansar|pausa|intervalo|cada|para|pra|pro|no|na|do|da|de|o|a|as|os|eu|e|que|uma)\b/g, " "));
    if (named) return { do: "carga", exercise: named.name };
    if (/\b(?:serie|series|repeticoes|reps|descanso|descansar|exercicios?|peso|carga|treino)\b/.test(u)) return { do: "orientar", about: "series" };
  }
  if (/\bquant[oa]s (?:dias|vezes|treinos)\b/.test(u) && /\b(?:trein\w+|academia)\b/.test(u) && /\bmes\b/.test(u)) return { do: "mes" };
  if (/\bquant[oa]s? (?:series?|exercicios?|repeticoes)\b.*\b(?:fiz|completei|marquei)\b/.test(u)) return { do: "ultimo-treino", date: pastDate(u, today) };
  if (/\bquant[oa]s (?:dias|vezes|treinos)\b/.test(u) && /\b(?:trein\w+|academia)\b/.test(u)) return { do: "semana", date: /\bsemana passada\b/.test(u) ? addDays(today, -7) : today, focus: "treinos" };
  if (/\bultim[oa]s? (?:treinos?|vez que (?:eu )?(?:treinei|fui))\b|\btreinos? (?:de ontem|passado|anterior|da semana passada)\b|\b(?:o que|como|quanto) (?:foi |eu )?(?:que )?(?:eu )?(?:treinei|treino foi)\b|\bcomo (?:foi|foram) (?:o |os |meu |meus )?treinos?\b|^(?:eu )?treinei (?:na |no )?(?:ontem|anteontem|domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.test(u)) return { do: "ultimo-treino", date: pastDate(u, today) };
  const group = MUSCLES.find(([re]) => re.test(u))?.[1];
  if (/\b(?:que horas|horario|quando|que dias?|quais (?:os )?dias)\b.*\b(?:treino|treinos|treinar|academia)\b|\bproximo treino\b|\bquanto (?:tempo )?falta\w*\b.*\btrein\w+\b/.test(u)) return { do: "proximo-treino", ...(group && { group }) };
  if (group && (/\bexercicios?\b/.test(u) || (/\btreino (?:de|para) \w+/.test(u) && !/\b(?:meu|minha|hoje|amanha|quando|qual)\b/.test(u))) && !bestExerciseMatch(EXERCISE_LIBRARY, u)) return { do: "exercicios-de", group };
  const swap = /\b(?:substitu\w+|troc\w+|no lugar d[eoa]s?|em vez d[eoa]s?|alternativ\w+ (?:para|a|ao|d[eoa])|parecid\w+ com)\s+(?:o |a |ao )?(.+?)(?: por .*)?$/.exec(u)?.[1];
  if (swap && !isFood(swap) && bestExerciseMatch(EXERCISE_LIBRARY, swap)) return { do: "exercicio", name: swap, focus: "alternativas", sure: true };
  // "não consigo fazer barra fixa", "barra fixa é difícil, tem outra opção?".
  const hard = /\bnao (?:consigo|aguento|dou conta de)(?: (?:fazer|executar|terminar))?(?: (?:o|a|os|as|uma?|nenhuma?))? (.+?)(?: (?:direito|ainda|sozinh[oa]|o que (?:eu )?(?:faco|posso)).*)?$/.exec(u)?.[1] ?? /^(?:o |a |acho (?:o |a )?)?(.+?) (?:e |esta |fica )?(?:muito |bem )?dificil\b/.exec(u)?.[1];
  if (hard && !isFood(hard) && bestExerciseMatch(EXERCISE_LIBRARY, hard)) return { do: "exercicio", name: hard, focus: "alternativas", sure: true };
  if (/\b(?:nao tenho|sem) (?:\w+ )?(?:halter\w*|barras?|equipamentos?|aparelhos?|maquinas?|pesos?|elasticos?|kettlebell|banco)\b|\btrein\w*\b.*\bem casa\b(?!.*\b(?:hoje|amanha)\b)/.test(u)) return { do: "orientar", about: "equipamento" };
  if (/\b(?:troc|mud|atualiz|renov)\w* (?:de |a |minha |essa |esta )*ficha\b|\b(?:enjoei|cansei|nao gosto|nao gostei) (?:d[ae] )?(?:minha |dessa |desta )?ficha\b/.test(u)) return { do: "orientar", about: "trocar-ficha" };
  if (/\b(?:ficha|treino|exercicios?|carga|series?)\b/.test(u) && /\b(?:pesad[oa]s?|puxad[oa]s?|dificil|dificeis|facil demais|muito facil|leve demais|muito leve|nao aguento|nao consigo (?:terminar|completar))\b/.test(u) && !thread.last?.do.startsWith("receita")) return { do: "orientar", about: "ajustar-carga" };
  if (/\btroc\w+ (?:um|o|de|esse|algum) exercicio\b|\bnao (?:gostei|gosto|curti) (?:d[eoa]sse|deste|do|de fazer esse) exercicio\b/.test(u)) return { do: "orientar", about: "trocar-exercicio" };
  if (/\b(?:posso|devo|da para|faz mal|preciso|e bom) (?:\w+ )?treinar (?:\w+ )?(?:todo dia|todos os dias|dois dias|dias seguidos|direto|sem descans\w+)\b/.test(u)) return { do: "orientar", about: "frequencia" };
  if (/\baquec\w*\b/.test(u) || (/\balongar\b/.test(u) && /\b(?:antes|depois|devo|preciso|como)\b/.test(u))) return { do: "orientar", about: "aquecer" };
  if (!EATING.test(u) && /\b(?:o que|que|qual)\b.*\b(?:tem|tenho|vou|devo|para|de|meu|o)\b.*\b(?:treinar|treino)\b/.test(u)) return { do: "treino", date: findDate(u, today)?.date ?? today };
  return null;
}

/** Os treinos já feitos. Dor e pedido de ficha nova têm resposta própria. */
function pastTraining(r: Reading): Ask | null {
  return PAIN.test(r.u) || PLAN_REQUEST.test(r.u) ? null : aboutHistory(r);
}

const NUTRIENT = /\b(?:quant[oa]s?|qual|quais|tem|valor|informac\w+)\b.*?\b(?:proteinas?|calorias?|kcal|carboidratos?|fibras?|gorduras?|calcio|sodio|nutrientes?|nutricional|nutricionais)\b.*?\b(?:n[oa]|d[oea]|tem|em|ha n[oa])\s+(.+)$/;

function aboutFood({ u, original, n, today, thread }: Reading): Ask | null {
  const part = partIn(u);
  const slot = slotIn(u) ?? (EATING.test(u) && part ? ({ manha: "cafe_da_manha", tarde: "lanche_tarde", noite: "jantar" } as const)[part] : null);
  const quick = QUICK.test(u);
  if (/\bculpa\w*\b/.test(u) && /\b(?:com\w+|exager\w+)\b/.test(u)) return { do: "orientar", about: "culpa" };
  if (/\b(?:whey|creatina|suplement\w+|bcaa|cafeina|termogenic\w+|hipercaloric\w+|colageno|multivitaminic\w+)\b/.test(u) && !/\breceitas?\b|\b(?:com|usando) whey\b/.test(u)) return { do: "orientar", about: "suplementos" };
  // Remédio e bebida alcoólica: nunca entram como comida nem ganham um "pode".
  if (MEDICINE.test(u)) return { do: "orientar", about: "remedio" };
  if (/\b(?:cerveja|vinho|cachaca|vodka|whisky|uisque|caipirinha|bebidas? alcoolicas?|alcool|ressaca)\b/.test(u) && !/\breceitas?\b|\bvinagre\b/.test(u)) return { do: "orientar", about: "alcool" };
  if (/\b(?:cafe|energetico|cafeina|mate|refrigerante|coca)\b/.test(u) && !/\bcafe da (?:manha|tarde)\b/.test(u) && /\b(?:posso|pode|faz mal|atrapalha|antes de dormir|a noite|de noite)\b/.test(u)) return { do: "orientar", about: "cafeina" };
  if (/\b(?:exagerei|comi (?:muito(?! bem)|demais|besteira|tudo errado))\b/.test(u)) return { do: "orientar", about: "culpa" };
  // "posso comer camarão?", "arroz engorda?": confere as restrições da pessoa antes de responder.
  const doubtIn = /^\s*(?:e )?(?:eu )?(?:posso|pode|da para) (?:comer|tomar|beber) (.+?)[?!.\s]*$/.exec(n) ?? /^(?:e )?(?:sera que )?(?:comer |tomar )?(?:o |a |os |as )?(.+?) (?:engordam?|emagrecem?|(?:faz|fazem|e|sao) (?:mal|ruim|saudave\w+|bom|bons)|atrapalham?)\b/.exec(n);
  const doubtAt = doubtIn ? doubtIn.index + doubtIn[0].indexOf(doubtIn[1]) : 0;
  const doubted = doubtIn ? splitItems(original.slice(doubtAt, doubtAt + doubtIn[1].length).replace(/\s(?:todo dia|todos os dias|[aà] noite|de noite|antes d.*|depois d.*|n[oa] .*|hoje|agora|com .*)$/i, " ")) : [];
  // "posso comer X?" confere mesmo quando X não é conhecido: a resposta avisa que não dá para garantir.
  const direct = doubtIn && /\b(?:posso|pode|da para) comer\b/.test(doubtIn[0]) && doubted.every((f) => wordsOf(f).length <= 4 && !/^(?:o que|que|agora|mais|de novo|fora|algo|alguma coisa|tudo|antes|depois|quando|quanto|sem|se)\b/i.test(f));
  if (doubted.length && (direct || doubted.every((f) => isFood(f) || detectAllergensInText(f).length > 0))) return { do: "posso-comer", foods: doubted };
  if (/\bcomi\b|\bdiario alimentar\b|\b(?:almocei|jantei|lanchei)\b/.test(u)) {
    return /^(?:e )?(?:o que|que|quanto|quantas|quais|mostra|mostre|ver|meu|como)\b/.test(u) ? { do: "diario", date: pastDate(u, today) ?? today } : { do: "orientar", about: "registrar-comida" };
  }
  if (/\b(?:sem|perdi a|falta de) (?:fome|apetite)\b|\bnao (?:estou com|tenho|sinto) fome\b/.test(u)) return { do: "orientar", about: "sem-fome" };
  const nutrient = NUTRIENT.exec(u)?.[1]?.replace(/\b(?:um|uma|o|a|os|as|cada|100|gramas?|g)\b/g, " ").replace(/\s+/g, " ").trim();
  if (nutrient && wordsOf(nutrient).length <= 4 && !/\b(?:dia|hoje|preciso|devo|comi|refeicao|almoco|jantar)\b/.test(nutrient)) return { do: "alimento", name: nutrient };
  if (/\b(?:dieta|cardapio|plano alimentar|refeicoes|marmitas?)\b/.test(u) && /\b(?:mont\w*|cri\w*|faz\w*|faca|quero|preciso|planej\w*|semana|monte)\b/.test(u) && !/\bsem\b/.test(u)) return { do: "orientar", about: "cardapio" };
  if (/\blista (?:de compras?|d[oe] (?:mercado|supermercado))\b|\bminhas compras\b|\b(?:o que|que)\b.*\b(?:falta|preciso|tenho que|tem para|tem que)\b.*\bcomprar\b|\bfalta comprar\b|\b(?:o que|que|quais)\b.*\bna (?:minha )?lista\b/.test(u)) return { do: "compras" };
  const cooking = /\b(?:fazer|preparar|cozinhar|receitas?|comer|almoc\w+|jantar|lanch\w+)\b/.test(u);
  if ((/\b(?:geladeira|despensa|freezer|armario)\b/.test(u) || /\bo que (?:eu )?tenho em casa\b/.test(u) || /\b(?:vencendo|vence|vencer|vencid[oa]s?|vencer[ao]m?|validade|estrag\w+)\b/.test(u)) && !cooking) {
    const expiring = /\b(?:venc\w+|validade|estrag\w+)\b/.test(u);
    const about = expiring ? wordsOf(u).filter((w) => w.length > 2 && isFood(w)) : [];
    return { do: "geladeira", expiring: expiring && !about.length, item: about.join(" ") || null };
  }

  // Ingredientes ditos na mensagem: "o que faço com ovo, tomate e pão?", "tenho ovo e banana".
  const said = /\b(?:tenho|temos|sobrou|sobraram|com|usando)\s+(.+)$/.exec(n) ?? /\bingredientes?\s*:\s*(.+)$/.exec(n);
  const list = said ? splitItems(original.slice(said.index + said[0].length - said[1].length)).filter(isFood) : [];
  const wantsRecipe = COOK.test(u) || /\bingredientes?\b|\bcom o que (?:eu )?tenho\b/.test(u);
  if (wantsRecipe || (said && /^(?:tenho|temos|sobr)/.test(said[0]) && list.length >= 1 && !/\breceitas?\b/.test(u))) {
    if (list.length || /\b(?:ingredientes?|tenho|disponive\w+|em casa)\b/.test(u)) return { do: "receitas-com", ingredients: list, slot };
  }
  if (!said && splitItems(original).length >= 2 && splitItems(original).every(isFood)) return { do: "receitas-com", ingredients: splitItems(original), slot: null };

  // Um prato ou ingrediente que a receita precisa ter.
  const dish =
    /\breceitas?(?: \w+)?? (?:de|do|da|com|que leva\w*|usando) (.+)$/.exec(u)?.[1] ??
    /\b(?:quero|queria|vontade de|a fim de|afim de|gostaria de) (?:(?:comer|fazer|preparar|cozinhar) )?(?:um |uma |uns |umas |algo com |alguma coisa com )?(.+)$/.exec(u)?.[1] ??
    /^(?:como|tem como|da para|e possivel) (?:eu )?(?:se )?(?:faz|faco|fazer|preparo|preparar|cozinho|cozinhar) (?:um |uma |o |a )?(.+)$/.exec(u)?.[1] ??
    /\balgo (?:com|de) (.+)$/.exec(u)?.[1];
  // "panqueca sem ovo", "janta sem carne": o que não pode ter.
  const avoid = splitItems(/\bsem\s+(.+?)(?:\s+(?:para|pra|no|na|hoje|amanha|por favor)\b.*)?$/.exec(original.replace(/[?.!]+$/, ""))?.[1] ?? "").filter((i) => isFood(i) || namedAllergens(i).length);
  const wanted = dish?.replace(avoid.length ? /\bsem .*$/ : /$^/, " ").replace(/\b(?:hoje|agora|amanha|por favor|para (?:o |a )?(?:almoco|jantar|lanche|ceia|cafe da manha)|no (?:almoco|jantar|lanche)|rapid\w+|facil|simples|bem|em casa)\b/g, " ").replace(/\s+/g, " ").trim();
  if (wanted && /^(?:para|que)\b/.test(wanted)) return null;
  if (wanted && isFood(wanted) && !slotIn(wanted)) return { do: "buscar-receita", query: wanted, avoid, slot, quick, more: false };
  if (/\breceitas?\b/.test(u) && wanted && !slotIn(wanted) && wordsOf(wanted).length <= 4 && !/^(?:hoje|agora|sempre|voce)$/.test(wanted)) return { do: "buscar-receita", query: wanted, avoid, slot, quick, more: false };
  if (avoid.length && (slot || /\b(?:receitas?|comer|comida|refeic\w+|lanch\w+|fazer|preparar|algo|ideia|opcao)\b/.test(u))) return { do: "buscar-receita", query: "", avoid, slot, quick, more: false };
  if (/\b(?:doces?|sobremesas?|docinho)\b/.test(u) && !/\bbatata doce\b/.test(u)) return { do: "refeicao", slot: "lanche_tarde", date: null, quick, more: false };

  const hungry = /\b(?:fome|comer|comida|refeic\w+|cardapio|lanch\w+|almoc\w+|jantar|ceia|receitas?|cozinhar|alimentacao|petisco|larica)\b/.test(u) || slot !== null;
  if (hungry && (!/^(?:que horas|quando|qual (?:o )?horario)\b/.test(u) || (slot === null && /^(?:que horas|quando) (?:eu )?(?:devo|posso|preciso)\b/.test(u)))) return { do: "refeicao", slot, date: findDate(u, today)?.date ?? null, quick, more: false };
  return thread.last?.do === "refeicao" && quick && wordsOf(u).length <= 4 ? { ...thread.last, quick, more: true } : null;
}

function aboutAgenda(r: Reading): Ask | null {
  const { u, today, question } = r;
  if (/\b(?:organiz|planej|mont|arrum)\w*\b.*\b(?:dia|rotina|tarde|manha|hoje|agenda|semana)\b|\bmeu dia\b|\bo que (?:eu )?(?:faco|devo fazer|fazer) (?:hoje|agora)\b/.test(u)) return { do: "organizar-dia" };
  if (/\b(?:o que|que|quanto|quais)\b.*\b(?:falta|preciso|tenho que|devo|ficou|resta|restam)\b.*\b(?:fazer|terminar|concluir|acabar|fechar)\b|\bfalta fazer\b/.test(u)) return { do: "pendencias" };
  if (/\b(?:tarefas?|pendencias?|pendentes?|afazeres|devendo)\b|\b(?:algo|alguma coisa|o que)\b.*\batrasad[oa]s?\b|\batrasad[oa]s? (?:com|em) (?:algo|alguma coisa)\b/.test(u)) {
    const date = findDate(u, today)?.date;
    return { do: "tarefas", ...(date && { date }) };
  }
  if (/\b(?:me acord\w+|despertador|alarme)\b/.test(u)) return { do: "orientar", about: "despertador" };
  if (/\b(?:o que|que) (?:rola|vai rolar|temos|teremos|vai ter)\b|\bqual (?:e )?a boa\b/.test(u)) return agendaAsk(u, today);
  const until = /\b(?:quant[oa]s (?:dias|semanas|meses)|quanto tempo) (?:faltam?|restam?|tem)\b.*?\b(?:para|ate) (?:o |a |os |as )?(.+)$/.exec(u)?.[1];
  if (until) {
    const known = /\bnatal\b/.test(until) ? ["25 de dezembro", "Natal"] : /\b(?:ano novo|reveillon|virada)\b/.test(until) ? ["1 de janeiro", "Ano-Novo"] : null;
    const date = findDate(known?.[0] ?? until, today)?.date;
    return date ? { do: "contagem", date, name: known?.[1] ?? "" } : { do: "evento", query: until };
  }
  if (/\b(?:agenda|calendario|programacao|compromissos?|livre|disponivel|ocupad[oa]|algo marcado|alguma coisa marcada|coisa marcada|marcad[oa] para)\b/.test(u)) return agendaAsk(u, today);
  if (/\brecordes?\b/.test(u)) return { do: "evolucao" };
  const when = WHEN_IS.exec(u)?.[1] ?? /^(?:tenho |e )?(?:o |a |meu |minha )?(.+?) (?:e )?(?:quando|que horas|que dia)$/.exec(u)?.[1];
  if (when) {
    const slot = slotIn(when);
    if (slot) return { do: "horario", of: slot };
    if (/\b(?:dormir|deitar|durmo|deito)\b/.test(when)) return { do: "horario", of: "dormir" };
    if (/\b(?:acordar|levantar|acordo|levanto)\b/.test(when)) return { do: "horario", of: "acordar" };
    const query = when.replace(/\b(?:hoje|amanha|mesmo|essa semana|esta semana|de novo|marcad[oa]|agora)\b/g, " ").replace(/\s+/g, " ").trim();
    // "quando devo descansar?" pede orientação; não é um compromisso.
    const advice = /^(?:devo|deveria|posso|preciso|tenho que|tenho de|da para|e (?:bom|melhor|hora)|vale a pena)\b/.test(when);
    if (query && !advice && wordsOf(query).length <= 6) return { do: "evento", query };
  }
  if (question && EVENT_NOUN.test(u) && /^(?:eu )?(?:tenho|tem|vou ter|vai ter)\b/.test(u)) return { do: "evento", query: EVENT_NOUN.exec(u)![0] };
  if (/\b(?:o que|que|qual|quais)\b.*\b(?:tenho|tem|vou fazer|vai ter)\b|\btenho (?:algo|alguma coisa|nada)\b|^(?:tem|tenho) algo\b/.test(u) && (findDate(u, today) || /\b(?:semana|proximos dias|agora|para fazer|marcad\w+)\b/.test(u))) return agendaAsk(u, today);
  return null;
}

/** O período dito na frase: "resumo de novembro", "como foi meu ano?". A semana, a semana passada e o mês de hoje têm regra própria. */
function recapOf(u: string, today: string): Ask | null {
  const { span } = findPastSpan(u, today);
  if (!span?.start || span.day || ["nesta semana", "na semana passada", "neste mês"].includes(span.text)) return null;
  const asked = /\b(?:resumo|relatorio|balanco|retrospectiva)\b|^(?:e )?(?:me (?:diz|conta|fala) )?como (?:que )?(?:foi|foram|esta|estao|anda|vai)\b/.test(u) || (/\b(?:mes|semana)\b/.test(u) && /\b(?:como|foi|passad[oa]|anterior|retrasad[oa])\b/.test(u));
  if (!asked) return null;
  return span.report?.startsWith("periodo=semana") ? { do: "semana", date: span.end, focus: null } : { do: "mes", span };
}

function aboutSelf({ u, today, question }: Reading): Ask | null {
  const mine = /\b(?:meu|meus|minha|minhas)\b/.test(u);
  if (mine && /\bmeta (?:de|da) (?:agua|hidratacao)\b/.test(u)) return { do: "agua" };
  if (mine && /\bobjetivos?\b/.test(u)) return { do: "perfil", what: "objetivos" };
  if ((mine && /\b(?:alergias?|restric\w+|intoleranc\w+|padrao alimentar|preferencias alimentares)\b/.test(u)) || (question && /\b(?:sou|tenho) (?:alergic[oa]|alergia)\b/.test(u))) return { do: "perfil", what: "restricoes" };
  if (mine && /\b(?:nivel|equipamentos?|dias de treino|rotina de treino)\b/.test(u)) return { do: "perfil", what: "treino" };
  if (/\b(?:meu peso|quanto (?:eu )?(?:peso|pesava|pesei|estou pesando)|(?:perdi|ganhei) peso|(?:aumentei|subi|baixei|diminui|mudei) de peso|engordei|emagreci)\b/.test(u)) return { do: "peso" };
  if (/\bhabitos?\b/.test(u)) return { do: "habitos" };
  if (/\b(?:emagrec\w*|perder (?:peso|barriga|gordura)|secar a barriga)\b/.test(u)) return { do: "orientar", about: "emagrecer" };
  if (/\b(?:ganhar (?:massa|musculos?|peso)|hipertrofia|ficar (?:mais )?forte|engordar)\b/.test(u)) return { do: "orientar", about: "massa" };
  const recap = recapOf(u, today);
  if (recap) return recap;
  if (/\b(?:mes|mensal)\b/.test(u) && /\b(?:como|resumo|relatorio|balanco|meu|foi|evolu\w+)\b/.test(u)) return { do: "mes" };
  if (/\bsemana\b/.test(u) && (/\b(?:como|resumo|relatorio|balanco|evolu\w+|minha|foi)\b/.test(u) || /\bpassada\b/.test(u))) return { do: "semana", date: /\b(?:passada|anterior)\b/.test(u) ? addDays(today, -7) : today, focus: null };
  if (/\b(?:resumo|relatorio|balanco)\b/.test(u)) return { do: "semana", date: today, focus: null };
  if (/\b(?:evolu\w+|progred\w+|progresso|melhorando|melhorei|constancia|sequencia|recordes?|metas?|marcas? pessoa\w+|conquistas?|resultados?)\b/.test(u) && !/\b(?:sono|dorm\w+|agua|hidrat\w+)\b/.test(u)) return { do: "evolucao" };
  if (/\b(?:agua|hidrat\w*|copos?)\b|\bbebi\b/.test(u)) return !question && /\b(?:bebi|tomei|registr\w+|anot\w+|marc\w+|adicion\w+)\b/.test(u) ? { do: "orientar", about: "registrar-agua" } : { do: "agua" };
  if (/\b(?:cansad[oa]|cansaco|exaust[oa]|esgotad[oa]|sem energia|acabad[oa]|quebrad[oa]|mort[oa])\b|\bcom (?:muito |bastante )?sono\b|\bdormi (?:muito |bem )?(?:mal|pouco)\b|\bnao (?:dormi|consegui dormir|preguei o olho)\b|\binsonia\b/.test(u)) return { do: "recuperacao", pain: false, tired: true };
  if (/\b(?:sono|dormi|dormir|dormindo|insonia|acordei|noite passada)\b/.test(u)) return { do: "sono" };
  if (/\b(?:recupera\w*|prontidao|descans\w+)\b/.test(u)) return { do: "recuperacao", pain: false, tired: false };
  return null;
}

function explaining({ u }: Reading): Ask | null {
  // "elevação lateral trabalha o quê?".
  const works = /^(?:e )?(?:o |a )?(.+?) (?:trabalha|pega|ativa|serve para|e bom para) (?:o que|que|onde|qual|quais)\b/.exec(u)?.[1];
  if (works && bestExerciseMatch(EXERCISE_LIBRARY, works)) return { do: "exercicio", name: works, focus: "serve", sure: true };
  // "qual músculo o supino trabalha?".
  const worked = /^(?:e )?(?:qual|quais|que) (?:e |sao )?(?:o |os )?musculos? (?:e |sao )?(?:que )?(?:o |a )?(.+?) (?:trabalha|pega|ativa|usa|fortalece)\b/.exec(u)?.[1];
  if (worked && bestExerciseMatch(EXERCISE_LIBRARY, worked)) return { do: "exercicio", name: worked, focus: "serve", sure: true };
  const m = EXPLAIN.exec(u);
  if (!m) return null;
  const name = m[1].replace(EXPLAIN_FILLER, " ").replace(/\s+/g, " ").trim();
  if (name.length < 3 || /^(?:isso|ele|ela|esse|essa)$|^(?:bom|boa|melhor|certo|ideal|saudavel) /.test(name)) return null;
  if (/\b(?:o que|que) (?:e|significa|quer dizer)\b/.test(u) && findTerm(name)) return { do: "termo", name };
  const sure = Boolean(bestExerciseMatch(EXERCISE_LIBRARY, name));
  if (!sure && isFood(name)) return null;
  return { do: "exercicio", name, focus: /\bserve\b/.test(u) ? "serve" : "como", sure };
}

function general({ u, today }: Reading): Ask | null {
  if (/\b(?:treinos?|treinar|treinando|academia|fichas?|exercicios?|musculacao|series?)\b/.test(u)) return { do: "treino", date: findDate(u, today)?.date ?? today };
  if (/\b(?:o que|que)\b.*\b(?:tem|tenho|fazer)\b/.test(u)) return agendaAsk(u, today);
  return null;
}

const MEDICINE = /\b(?:remedios?|medicament\w+|dipirona|paracetamol|ibuprofeno|dorflex|nimesulida|anti ?inflamatorios?|antibioticos?|analgesicos?|relaxante muscular)\b/;

/** Doença e gravidez: valem antes de qualquer resposta sobre treino. */
function unwell({ u }: Reading): Ask | null {
  if (/\b(?:gravida|gestante|gravidez|gestacao|amamentando|resguardo|pos parto)\b/.test(u)) return { do: "orientar", about: "gestante" };
  if (/\b(?:pressao alta|hipertens\w+|diabet\w+|asma|asmatic\w+|(?:problema|doenca) (?:no|do|de) coracao|cardiac\w+|cardiopata|arritmia|hernia|(?:fui |fiz )?(?:operad[oa]|operei|cirurgia)|epilepsia|epiletic\w+|labirintite|osteoporose|artrose|artrite|escoliose|marca ?passo|anemia)\b/.test(u) && /\b(?:trein\w+|exercicios?|musculacao|academia|malhar|correr|corrida|posso|devo)\b/.test(u) && !/\b(?:comer|receita|consulta)\b/.test(u)) return { do: "orientar", about: "condicao" };
  if (MEDICINE.test(u) && /\b(?:posso|pode|devo|qual|que|quantos?|serve|faz mal|e bom)\b/.test(u) && !/\b(?:lembr\w+|avis\w+|lembrete|tarefa)\b/.test(u)) return { do: "orientar", about: "remedio" };
  if (/\b(?:tpm|menstruad[oa]|menstruacao|menstruando|colicas?)\b/.test(u)) return { do: "orientar", about: "menstruacao" };
  if (/\b(?:febre|gripad[oa]|gripe|resfriad[oa]|resfriado|virose|doente|enjoad[oa]|enjoo|passando mal|tontura|tont[oa]|covid|dengue|infeccao|falta de ar|dor de cabeca|dor de garganta)\b/.test(u)) return { do: "orientar", about: "doente" };
  const feeling = /\b(?:triste|tristeza|deprimid[oa]|ansios[oa]|ansiedade|angustiad[oa]|estressad[oa]|chorando|chatead[oa]|panico|sozinh[oa]|sobrecarregad[oa]|desanimad[oa]|desmotivad[oa]|sem (?:motivacao|animo)|nao aguento mais|(?:quero|vontade de|pensando em) desistir|cansei de tudo|me sinto (?:mal|pessim[oa]|um lixo)|nao estou (?:(?:muito|nada|me sentindo) )?bem)\b/.test(u);
  if (feeling && (wordsOf(u).length <= 5 || /\b(?:estou|ando|sinto|sentindo|fiquei|fico|tenho|muito)\b/.test(u)) && !/\b(?:receita|comer|exercicio|treino|treinar|academia)\b/.test(u)) return { do: "orientar", about: "triste" };
  return null;
}

const ASKS_HOW =
  /^(?:e )?(?:como (?:que )?(?:eu )?(?:(?:faco|fazer|faz|posso|consigo|devo)(?: para| pra)? )?|onde (?:que )?(?:eu )?(?:(?:fica|ficam|vejo|encontro|acho|mudo|troco|registro|coloco|consigo|posso) )?|(?:da|tem como|e possivel|consigo|posso) (?:para |pra )?)(.+)$/;
const SCREENS: Array<[RegExp, ScreenKey]> = [
  [/\b(?:convid\w+|convites?|indic\w+ (?:o app|um amigo|uma amiga|amig\w+)|indicac\w+)\b/, "convites"],
  [/\b(?:pontos?|pontuacao|ranking|xp)\b/, "pontos"],
  [/\b(?:nivel|niveis|medalhas?|conquistas?|missoes|missao|sequencia)\b/, "conquistas"],
  [/\brelatorios?\b/, "relatorio"],
  [/\bmetas?\b(?! de agua)/, "metas"],
  [/\brecordes?\b/, "recordes"],
  [/\bhistorico (?:de |dos? )?treinos?\b|\btreinos? (?:antigos?|anteriores|passados?)\b/, "historico"],
  [/\bminhas? fichas?\b/, "fichas"],
  [/\breceitas? (?:salvas?|favoritas?)\b/, "receitas"],
  [/\blembretes?\b/, "lembretes"],
  [/\b(?:ajustes|configurac\w+|meu perfil|minha conta|meus dados)\b/, "ajustes"],
];
/** "como funcionam os pontos?", "onde vejo meu relatório?", "abre meus recordes". */
const ASKS_SCREEN = /^(?:e )?(?:como (?:que )?(?:e que )?(?:eu )?(?:funciona\w*|vejo|abro|acesso|ganho|consigo|faco para (?:ver|convidar|ganhar|abrir)|convido|indico)|onde (?:que )?(?:eu )?(?:fica\w*|vejo|encontro|acho|esta\w*|tem|mudo|troco)|abr[aei]\w*|me (?:leva|mostra) (?:para|onde fica)?|quero (?:ver|abrir|convidar|indicar)|ir para) /;

const APP_ACTION =
  /\b(?:import\w+|cadastr\w+|instal\w+|ativ[aeo]\w*|desativ\w+|configur\w+|export\w+|exclu\w+|apag\w+|compartilh\w+|conect\w+|registr\w+|personaliz\w+|senha|conta|dados|privacidade|notificac\w+|lembretes?|historico|pdf|relatorios?|tela|painel|aplicativo|app|iphone|android|personal|instrutor|professor|fichas?|codigo de barras|aparelhos? conectados?|entrar|sair|login|email)\b/;

/** Dúvidas sobre o próprio app: respondidas com a Central de ajuda. */
function appHelp({ u }: Reading): Ask | null {
  if (/\bnao\b.*\b(?:mand\w+|cheg\w+|receb\w+|aparec\w+|toc\w+)\b.*\b(?:notificac\w+|lembretes?|avisos?)\b|\b(?:notificac\w+|lembretes?|avisos?)\b.*\bnao\b.*\b(?:cheg\w+|funcion\w+|aparec\w+|toc\w+|vem|vieram)\b/.test(u)) return { do: "ajuda", slug: "ativar-notificacoes", contact: false };
  const device = /\b(android|play store|iphone|ios|app store)\b/.exec(u)?.[1];
  if (device && /\b(?:versao|tem|baix\w+|instal\w+|funciona|loja|app|aplicativo)\b/.test(u)) return { do: "ajuda", slug: /android|play/.test(device) ? "instalar-no-android" : "instalar-no-iphone", contact: false };
  if (/\bquem (?:pode |consegue )?(?:ver?|veem|acessa\w*|ler?|enxerga\w*)\b.*\b(?:dados|conversas?|informac\w+|treinos?|mensagens|isso)\b/.test(u)) return { do: "ajuda", slug: "privacidade", contact: false };
  if (/\b(?:tema|modo) (?:claro|escuro|automatico)\b|\b(?:mud|troc|alter|deix)\w* .*\b(?:tema|aparencia|cor do app|cores do app)\b/.test(u)) return { do: "tela", screen: "aparencia" };
  if (/\bpremium\b|\bassinatura do app\b|^(?:isso|(?:o|esse|este) (?:app|aplicativo)|aqui) e (?:de graca|gratis|gratuito|pago)\b|\bquanto custa(?: (?:o app|usar.*|isso))?$|\b(?:preciso|precisa|tem que|tenho que) pagar(?: (?:algo|alguma coisa|para usar|o app).*)?$/.test(u)) return { do: "tela", screen: "plano" };
  if (/\b(?:suporte|atendimento|falar com (?:a equipe|alguem|voces)|reclam\w+|reportar|bug|(?:nao esta|parou de) funcion\w+|deu erro|problema (?:no|com o) (?:app|aplicativo))\b/.test(u)) return { do: "ajuda", slug: null, contact: true };
  if (/^(?:me )?(?:ajuda|ajude|ajudar|socorro|help)(?: (?:ai|aqui|por favor|eu))*$|\b(?:preciso de|quero) ajuda\b(?!.*\b(?:para|com (?!o app|o aplicativo))\b)|\bo que (?:eu )?(?:posso|da para) (?:te )?(?:perguntar|pedir|fazer aqui)\b|^(?:o que|que) (?:mais )?(?:voce|o app|esse app|o aplicativo) (?:sabe |consegue |pode )?faz(?:er)?(?: por mim| ai)?$|^(?:para que|do que) (?:voce|o app|esse app) (?:e capaz|serve)\b/.test(u)) return { do: "ajuda", slug: null, contact: false };
  if (/\b(?:marc|registr|anot|salv|complet)\w* (?:as |a |uma |minhas |minha |o |meu )?(?:series?|cargas?|repeticoes|exercicios?|treinos?)\b/.test(u) && /^(?:como|onde)\b/.test(u)) return { do: "ajuda", slug: "treino-ao-vivo", contact: false };
  const screen = ASKS_SCREEN.test(u) ? SCREENS.find(([re]) => re.test(u))?.[1] : undefined;
  // Fichas, lembretes e ajustes têm passo a passo na Central de ajuda: a tela é o segundo caminho.
  if (screen && !["lembretes", "fichas", "ajustes"].includes(screen)) return { do: "tela", screen };
  const asked = ASKS_HOW.exec(u);
  if (!asked || !APP_ACTION.test(u)) return screen ? { do: "tela", screen } : null;
  if (/\bhistorico\b/.test(u) && !/\b(?:notificac\w+|conversas?|avisos?)\b/.test(u)) return { do: "ultimo-treino", date: null };
  const article = bestHelpArticle(asked[1]);
  return article ? { do: "ajuda", slug: article.slug, contact: false } : screen ? { do: "tela", screen } : null;
}

/* ---------------------------------- Leitura ---------------------------------- */

const GREETING = /^(?:(?:oi+e?|ola+r?|opa+|ei+|hey|e ai|alo|salve|bom dia+|boa tarde+|boa noite+|tudo bem|tudo bom|tudo certo|ta bom|como vai|por favor|pfv|pf|blz|beleza|ok+|okay|entao|ah+|hu*m+|show|legal|valeu|vlw|obrigad[oa]+|brigad[oa]+|assistente)\b[\s,!.?;:-]*)+/;

const RULES: Array<(r: Reading) => Ask | null> = [
  aboutProposal,
  aboutOffer,
  completing,
  (r) => {
    const reply = localSocialReply(r.original) ?? localSocialReply(r.u);
    return reply ? { do: "social", reply } : null;
  },
  ({ u }) => (/^(?:que dia (?:da semana )?(?:e )?hoje|hoje e que dia(?: da semana)?|que horas (?:sao|e)(?: agora)?|qual (?:e )?a data(?: de hoje)?)$/.test(u) ? { do: "hoje" } : null),
  fromList,
  moreOptions,
  sameSubject,
  sameItem,
  saveMemory,
  forgetMemory,
  tastes,
  (r) => (BOOKED.test(r.u) ? pastAction(r) : null),
  remembered,
  pastTalk,
  pastAction,
  unwell,
  appHelp,
  pastTraining,
  resting,
  skipping,
  trainingSetup,
  groceries,
  creating,
  changing,
  (r) => (PAIN.test(r.u) && !/\bsem dor\b/.test(r.u) ? { do: "recuperacao", pain: true, tired: false } : null),
  aboutTraining,
  explaining,
  aboutFood,
  aboutAgenda,
  aboutSelf,
  general,
];

/** O pedido cabe no começo da mensagem; o resto de um texto colado só gastaria tempo. */
const READ_LIMIT = 600;

/** Entende a mensagem no contexto da conversa. Sempre devolve algo; "nao-sei" quando não há base para responder. */
export function understand(message: string, today: string, thread: Thread = NEW_THREAD): Ask {
  let original = message.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, READ_LIMIT);
  let n = normalizeMessage(original);
  const hello = GREETING.exec(n);
  if (hello && hello[0].length < n.length) {
    original = original.slice(hello[0].length);
    n = n.slice(hello[0].length);
  }
  const u = plainWords(original);
  const question = /\?/.test(original) || /^(?:e )?(?:o que|qual|quais|quando|quanto|quantos|quanta|quantas|como|onde|que (?:horas|dia|horario)|a que horas|por que|sera que|posso|da para|voce (?:sabe|lembra)|tem)\b/.test(u);
  const reading: Reading = { original, n, u, question, today, thread };
  let guess: Extract<Ask, { do: "exercicio" | "evolucao-exercicio" }> | null = null;
  for (const rule of RULES) {
    const ask = rule(reading);
    if (!ask) continue;
    // Exercício fora da biblioteca: pode ser um criado pela pessoa. Se não for, vale a leitura seguinte.
    if ((ask.do === "exercicio" || ask.do === "evolucao-exercicio") && !ask.sure) {
      guess ??= ask;
      continue;
    }
    return guess ? { ...guess, or: ask } : ask;
  }
  if (isYes(u) || isNo(u)) return { do: "social", reply: "Certo! O que você quer fazer agora?" };
  const unknown: Ask = { do: "nao-sei", confused: !question && wordsOf(u).length < 5, text: u };
  return guess ? { ...guess, or: unknown } : unknown;
}
