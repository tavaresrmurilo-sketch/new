import "server-only";
import { minutesToTime, timeToMinutes, weekdayLong, weekdayOf } from "@/lib/dates";
import type { AssistantActionView } from "@/lib/db/schema";
import { LEVEL_LABEL, placePhrase } from "@/lib/profile-options";
import { templateSetFor } from "@/lib/training/templates";
import {
  agenda,
  bodyWeight,
  call,
  canEat,
  countdown,
  exerciseLoad,
  exercisesFor,
  explainExercise,
  findEvent,
  foodDiary,
  foodFacts,
  fridge,
  fromIngredients,
  guidance,
  habitsToday,
  help,
  lastWorkout,
  justTrained,
  leftToday,
  monthly,
  nextWorkout,
  openRecipe,
  openTasks,
  organizeDay,
  profileInfo,
  progress,
  recap,
  recovery,
  screenInfo,
  scheduleOf,
  searchRecipes,
  shopping,
  skipWorkout,
  sleepReport,
  suggestMeal,
  term,
  todayInfo,
  water,
  weekly,
  when,
  workout,
  type RecipeOut,
} from "./answers";
import { onlyNumbers } from "./history-ask";
import { lastingText, matchBySubject, replacedMemory } from "./memory-match";
import { findPastActions, findPastConversations } from "./past";
import { ACTION_TTL_MS, cancelPendingAction, openPendingAction, PAYLOADS } from "./pending";
import { formatActionRecall, formatSavedMemories, safeText } from "./recall";
import { findDate, findDelay, findDuration, findRepeat, findTime, findTimeRange, normalizeMessage, parseWeekdays, type Repeat, type Span } from "./text-parse";
import { readThread } from "./thread";
import { compareWorkouts, exerciseProgress, lastTime, listWorkouts, muscleWork, performance, trainingHabits, trainingNumbers, trainingRecords, unknownExercise } from "./training-answers";
import type { ChatTurn, ToolContext } from "./types";
import { cutSpans, isFood, readyToCreate, understand, type Ask, type CreateAsk, type Thread } from "./understand";
import { plainWords } from "./words";

/**
 * Modo básico do assistente: funciona sem chave de IA. `understand` descobre o que a pessoa pediu
 * (com o contexto da conversa), as respostas vêm de `answers` e as propostas são montadas aqui.
 */

export type LocalReply = {
  text: string;
  actions: AssistantActionView[];
  /** Propostas de antes que a conversa cancelou ou trocou. */
  cancelled?: string[];
};

const say = (text: string): LocalReply => ({ text, actions: [] });
const propose = (r: { action?: AssistantActionView; error?: string }, text: string, failed: string): LocalReply => (r.action ? { text, actions: [r.action] } : say(r.error ?? failed));

/* -------------------------------- Propostas -------------------------------- */

function cleanTitle(text: string): string {
  let t = text.replace(/\s+/g, " ").trim();
  t = t.replace(/^(?:(?:de|para|pra|pro|que|a|o|as|os|um|uma|eu|:|-|,|chamad[oa]s?|intitulad[oa]s?|com o (?:nome|t[íi]tulo)(?: de)?)\s+)+/i, "").replace(/[\s,.;:!?-]+$/g, "").replace(/\b(por favor|pfv|pf)\b/gi, "").trim();
  t = t.replace(/(?:\s+(?:de|para|pra|no|na|as|às|em|a|dia|e|que|com))+$/i, "").replace(/^["“'](.+)["”']$/, "$1").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Título, dia e horário de um pedido em texto livre. */
function readRequest(ctx: ToolContext, text: string): { title: string; date: string | null; start: string | null; end: string | null; urgent: boolean; repeat: Repeat | null; n: string } {
  const original = text.normalize("NFC");
  const n = normalizeMessage(original);
  const delay = findDelay(n);
  const at = delay && { minutes: (ctx.now.minutes + delay.minutes) % (24 * 60), days: Math.floor((ctx.now.minutes + delay.minutes) / (24 * 60)) };
  const date = at ? { date: at.days ? findDate("amanha", ctx.today)!.date : ctx.today, span: delay.span } : findDate(n, ctx.today);
  const range = at ? null : findTimeRange(n);
  const time = at ? { time: minutesToTime(at.minutes), span: delay.span } : range ? null : findTime(n);
  const urgent = /\b(urgente|importante|prioridade alta)\b/.exec(n);
  const repeat = findRepeat(n);
  const length = range || at || !time ? null : findDuration(n);
  const start = range?.start ?? time?.time ?? null;
  const end = range?.end ?? (start && length ? minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(start) + length.minutes)) : null);
  const spans: Span[] = [repeat?.span, date?.span, range?.span, length?.span, at ? undefined : time?.span, urgent ? { start: urgent.index, end: urgent.index + urgent[0].length } : undefined].filter((s): s is Span => Boolean(s));
  return { title: cleanTitle(cutSpans(original.length === n.length ? original : n, spans)), date: date?.date ?? null, start, end, urgent: Boolean(urgent), repeat: repeat?.repeat ?? null, n };
}

const REPEATS = { todo_dia: "todo dia", toda_semana: "toda semana", todo_mes: "todo mês" } as const;
const repeats = (repeat: Repeat | null) => (repeat ? `, repetindo **${REPEATS[repeat]}**` : "");

async function createTask(ctx: ToolContext, text: string): Promise<LocalReply> {
  const { title, date: day, start, urgent, repeat, n } = readRequest(ctx, text);
  if (title.length < 2 && text) return say(`O que devo lembrar? Escreva só a tarefa: eu junto com “${text.replace(/[.!?]+$/, "")}”.`);
  if (title.length < 2) return say("Qual é a tarefa? Pode escrever só o que é e quando, por exemplo: **preparar as marmitas amanhã às 15h**.");
  // Só o horário (ou "todo dia"): começa hoje, ou amanhã se já passou.
  const date = day ?? (repeat && !start ? ctx.today : start ? (timeToMinutes(start) > ctx.now.minutes ? ctx.today : findDate("amanha", ctx.today)!.date) : null);
  const category = /\b(escola|faculdade|prova|trabalho escolar|licao|estudar|dever de casa)\b/.test(n)
    ? "estudos"
    : /\b(treino|academia|alongamento|mobilidade|caminhada|corrida)\b/.test(n)
      ? "treino"
      : /\b(mercado|compras|cozinhar|marmita|refeicao)\b/.test(n)
        ? "alimentacao"
        : undefined;
  const r = await call(ctx, "propor_tarefa", { titulo: title.slice(0, 160), prioridade: urgent ? 1 : 2, ...(date ? { data: date } : {}), ...(date && start ? { hora: start } : {}), ...(date && repeat ? { repetir: repeat } : {}), ...(category ? { categoria: category } : {}) });
  const whenText = date ? ` para **${when(date, ctx.today)}**${start ? ` às **${start}**` : ""}${repeats(repeat)}` : "";
  return propose(
    r,
    `Preparei a tarefa **${title}**${whenText}. Confira e toque em **Confirmar** para criar.${date ? "" : "\n\nSem data, ela fica na lista de tarefas. Se quiser um dia, diga por exemplo “amanhã às 15h”."}`,
    "Não consegui preparar essa tarefa.",
  );
}

async function createEvent(ctx: ToolContext, text: string, missing: Extract<Ask, { do: "criar-compromisso" }>["missing"]): Promise<LocalReply> {
  if (missing === "um-dia") return say("Para agendar um treino avulso, informe um dia por vez. Assim não altero sua rotina semanal por engano.");
  const { title, date, start, end: givenEnd, repeat, n } = readRequest(ctx, text);
  if (title.length < 2) return say("Qual é o compromisso? Escreva, por exemplo: **aula de inglês sexta às 10h**.");
  if (!date) return say(`Para qual dia? Escreva, por exemplo: **${start ? "amanhã" : "amanhã às 14h"}**. Eu completo com **${title}**.`);
  const category = /\b(consulta|dentista|medic|fisioterap|nutricionista|exame|vacina|terapia|psicolog)\w*/.test(n)
    ? "saude"
    : /\b(aula|prova|escola|colegio|faculdade|curso)\b/.test(n)
      ? "estudos"
      : /\b(reuniao|trabalho|entrevista)\b/.test(n)
        ? "trabalho"
        : /\b(familia|aniversario|almoco de familia)\b/.test(n)
          ? "familia"
          : "pessoal";
  const end = start ? (givenEnd ?? minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(start) + 60))) : null;
  const r = await call(ctx, "propor_compromisso", { titulo: title.slice(0, 120), data: date, categoria: category, ...(start ? { inicio: start, fim: end } : {}), ...(repeat ? { repetir: repeat } : {}) });
  return propose(r, `Preparei **${title}** para **${when(date, ctx.today)}**${start ? ` das **${start}** às **${end}**` : ", dia inteiro"}${repeats(repeat)}. Confira e toque em **Confirmar** para adicionar à agenda.`, "Não consegui preparar esse compromisso.");
}

/** Junta ao cartão a resposta da outra pergunta da mesma mensagem. */
async function andAlso(ctx: ToolContext, card: LocalReply, more: string | undefined, thread: Thread): Promise<LocalReply> {
  if (!more) return card;
  const ask = understand(more, ctx.today, { ...thread, last: null });
  if (ask.do === "nao-sei" || ask.do === "social") return { ...card, text: `${card.text}\n\nA outra parte da mensagem eu não entendi. Pode mandar separada?` };
  const other = await answer(ctx, ask, thread);
  return { text: `${card.text}\n\n${other.text}`, actions: [...card.actions, ...other.actions], cancelled: other.cancelled };
}

/** Um cartão para cada coisa pedida na mesma frase. */
async function createSeveral(ctx: ToolContext, asks: CreateAsk[]): Promise<LocalReply> {
  const replies: LocalReply[] = [];
  for (const ask of asks.slice(0, 5)) replies.push(ask.do === "criar-tarefa" ? await createTask(ctx, ask.text) : await createEvent(ctx, ask.text, ask.missing));
  return { text: replies.map((r) => r.text).join("\n\n"), actions: replies.flatMap((r) => r.actions) };
}

async function createRest(ctx: ToolContext, date: string, type: "total" | "ativo"): Promise<LocalReply> {
  const r = await call(ctx, "propor_descanso", { data: date, tipo: type });
  const gym = ctx.profile.gymDays.includes(weekdayOf(date));
  return propose(
    r,
    `Preparei um **descanso ${type}** para **${when(date, ctx.today)}**.${gym ? " É dia de treino: o treino sai da agenda desse dia." : ""} Confirme para marcar.${type === "ativo" ? "\n\nDescanso ativo: atividade leve, como caminhada ou [mobilidade](/recuperacao/mobilidade)." : ""}`,
    "Não consegui preparar o descanso.",
  );
}

const TOOL_REPEAT = { daily: "todo_dia", weekly: "toda_semana", monthly: "todo_mes" } as const;

/** Refaz uma proposta aberta com outro dia ou horário e cancela a antiga. */
async function changeProposal(ctx: ToolContext, id: string, date: string | null, time: string | null): Promise<LocalReply> {
  const open = await openPendingAction(ctx.userId, id);
  if (!open) return say("Essa proposta já foi resolvida. Peça de novo com o novo dia ou horário e eu preparo.");
  const soon = (t: string) => (timeToMinutes(t) > ctx.now.minutes ? ctx.today : findDate("amanha", ctx.today)!.date);
  let r: Awaited<ReturnType<typeof call>>;
  let what: string;
  if (open.type === "tarefa") {
    const p = PAYLOADS.tarefa.parse(open.payload);
    const newTime = time ?? p.dueTime;
    const newDate = date ?? p.dueDate ?? (newTime ? soon(newTime) : null);
    what = `**${p.title}**${newDate ? ` para **${when(newDate, ctx.today)}**${newTime ? ` às **${newTime}**` : ""}` : ""}`;
    r = await call(ctx, "propor_tarefa", { titulo: p.title, prioridade: p.priority, categoria: p.category, ...(newDate ? { data: newDate } : {}), ...(newTime ? { hora: newTime } : {}), ...(p.repeat !== "none" ? { repetir: TOOL_REPEAT[p.repeat] } : {}), ...(p.notes ? { observacoes: p.notes } : {}) });
  } else if (open.type === "compromisso") {
    const p = PAYLOADS.compromisso.parse(open.payload);
    const start = time ?? p.startTime;
    // Mantém a duração que já estava na proposta.
    const length = p.startTime && p.endTime ? timeToMinutes(p.endTime) - timeToMinutes(p.startTime) : 60;
    const end = start ? minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(start) + length)) : null;
    const newDate = date ?? p.date;
    what = `**${p.title}** para **${when(newDate, ctx.today)}**${start ? ` das **${start}** às **${end}**` : ", dia inteiro"}`;
    r = await call(ctx, "propor_compromisso", { titulo: p.title, data: newDate, categoria: p.category, ...(start ? { inicio: start, fim: end } : {}), ...(p.repeat !== "none" ? { repetir: TOOL_REPEAT[p.repeat] } : {}), ...(p.location ? { local: p.location } : {}), ...(p.notes ? { observacoes: p.notes } : {}) });
  } else if (open.type === "descanso" && date) {
    const p = PAYLOADS.descanso.parse(open.payload);
    what = `**descanso ${p.type}** para **${when(date, ctx.today)}**`;
    r = await call(ctx, "propor_descanso", { data: date, tipo: p.type, ...(p.notes ? { observacoes: p.notes } : {}) });
  } else if (open.type === "refeicao" && date) {
    const p = PAYLOADS.refeicao.parse(open.payload);
    what = `a refeição para **${when(date, ctx.today)}**`;
    r = await call(ctx, "propor_refeicao", { data: date, refeicao: p.slot, ...(p.recipeId ? { receita_id: p.recipeId } : { titulo: p.title }), ...(p.notes ? { observacoes: p.notes } : {}) });
  } else {
    return say("Não consigo mudar o horário dessa proposta. Cancele no cartão e peça de novo com os dados certos.");
  }
  if (!r.action) return say(r.error ?? "Não consegui trocar a proposta. A anterior continua como estava.");
  // Só cancela a antiga depois que a nova existe: nunca fica sem nenhuma.
  const cancelled = await cancelPendingAction(ctx.userId, id);
  return { text: `Troquei: ${what}. Confira e toque em **Confirmar**. A proposta anterior foi cancelada.`, actions: [r.action], cancelled: cancelled ? [id] : [] };
}

async function dropProposals(ctx: ToolContext, ids: string[]): Promise<LocalReply> {
  const cancelled: string[] = [];
  for (const id of ids) if (await cancelPendingAction(ctx.userId, id)) cancelled.push(id);
  return { ...say(cancelled.length ? "Proposta cancelada. Nada foi alterado." : "Essa proposta já tinha sido resolvida ou cancelada."), cancelled };
}

async function proposePlan(ctx: ToolContext): Promise<LocalReply> {
  const set = templateSetFor(ctx.profile.trainingPlace, ctx.profile.experienceLevel);
  const r = await call(ctx, "propor_ficha", { plano_pronto: set.key });
  const days = ctx.profile.gymDays.length
    ? `Elas são distribuídas nos seus dias de treino (${ctx.profile.gymDays.map((d) => weekdayName(d)).join(", ")}).`
    : "Você ainda não definiu dias de treino, então as fichas ficam sem dia fixo — defina os dias em [Ajustes › Rotina](/ajustes#rotina).";
  return propose(
    r,
    [
      `Para o seu nível (${(LEVEL_LABEL[ctx.profile.experienceLevel] ?? ctx.profile.experienceLevel).toLowerCase()}) e treinando ${placePhrase(ctx.profile.trainingPlace)}, o plano recomendado é **${set.name}**: ${set.description}`,
      "",
      `${days} Confirme abaixo para criar; depois você ajusta exercícios, séries e cargas em [Treino › Fichas](/treino/fichas).`,
    ].join("\n"),
    "Não consegui preparar a ficha.",
  );
}

const weekdayName = (d: number) => weekdayLong(d).replace("-feira", "");

async function proposeRoutine(ctx: ToolContext, text: string, missing: boolean): Promise<LocalReply> {
  const n = normalizeMessage(text);
  const said = parseWeekdays(n);
  // Só o horário mudou: os dias continuam os mesmos.
  const days = said.length ? said : missing ? [] : ctx.profile.gymDays;
  if (!days.length) return say(`Em quais dias? Diga, por exemplo: **segunda, quarta e sexta às ${ctx.profile.gymTime}**.`);
  const time = findTime(n)?.time ?? ctx.profile.gymTime;
  const duration = /\b(\d{2,3})\s*(?:min|minutos)\b/.exec(n);
  const r = await call(ctx, "propor_rotina_treino", { dias: days, horario: time, ...(duration ? { duracao_min: Number(duration[1]) } : {}) });
  return propose(
    r,
    `Posso mudar seus treinos para **${days.map(weekdayName).join(", ")}** às **${time}**${duration ? ` (${duration[1]} min)` : ""}. Isso atualiza a agenda, o lembrete de treino e a distribuição das fichas. Confirme abaixo.`,
    "Não consegui preparar a rotina.",
  );
}

const REMINDER_KIND: Array<[RegExp, string, string]> = [
  [/\b(agua|hidrat\w*|beber)\b/, "agua", "água"],
  [/\balongamento\w*|\balongar\b/, "alongamento", "alongamento"],
  [/\bhabitos?\b/, "habitos", "hábitos"],
  [/\b(sono|dormir)\b/, "sono", "hora de dormir"],
  [/\brefeic\w*|\bcomer\b/, "refeicoes", "refeições"],
  [/\b(treino|treinar|academia)\b/, "treino", "treino"],
  [/\bmoviment\w*|\bcaminhad\w*/, "movimento", "movimento em dias sem treino"],
];

async function proposeReminders(ctx: ToolContext, text: string): Promise<LocalReply> {
  const n = normalizeMessage(text);
  const kinds = REMINDER_KIND.filter(([re]) => re.test(n));
  const off = /\b(desativ|deslig|par[ae] de|parar de|tir[ae]|sem)\w*/.test(n);
  const input: Record<string, boolean | number | string> = {};
  const time = findTime(n)?.time;
  for (const [, key] of kinds) {
    input[key] = !off;
    if (!off && time && ["alongamento", "habitos", "movimento"].includes(key)) input[`${key}_horario`] = time;
  }
  // "30 minutos antes do treino", "meia hora antes de dormir".
  const ahead = /\b(?:(meia hora)|(\d{1,3}|uma|duas) ?(horas?|h|minutos?|min))( e meia)? antes d[eoa]\b/.exec(n);
  if (!off && ahead) {
    const amount = ahead[1] ? 30 : (ahead[2] === "uma" ? 1 : ahead[2] === "duas" ? 2 : Number(ahead[2])) * (ahead[3].startsWith("h") ? 60 : 1) + (ahead[4] ? 30 : 0);
    if (input.treino) input.treino_antecedencia_min = Math.min(180, amount);
    if (input.sono) input.sono_antecedencia_min = Math.min(120, amount);
  }
  const every = /\ba cada (\d{1,3})\s*(min|minutos|h|hora|horas)\b/.exec(n);
  if (!off && every && input.agua !== undefined) {
    const value = Number(every[1]) * (every[2].startsWith("h") ? 60 : 1);
    input.agua_intervalo_min = Math.min(240, Math.max(60, value));
  }
  const r = await call(ctx, "propor_lembretes", input);
  const before = input.treino_antecedencia_min ?? input.sono_antecedencia_min;
  return propose(
    r,
    `${off ? "Posso desligar" : "Posso ligar"} o lembrete de **${kinds.map(([, , label]) => label).join(", ")}**${before ? `, **${before} min antes**` : ""}. Confirme abaixo. Os lembretes chegam como notificação nos aparelhos em que você ativou as notificações ([Ajustes › Notificações](/ajustes#notificacoes)).`,
    "Não consegui preparar os lembretes.",
  );
}

async function addGroceries(ctx: ToolContext, items: string[], where: "compras" | "geladeira"): Promise<LocalReply> {
  const names = items.map((i) => i.toLowerCase()).slice(0, 30);
  const r = where === "compras" ? await call(ctx, "propor_lista_de_compras", { itens: names.map((nome) => ({ nome })) }) : await call(ctx, "propor_itens_geladeira", { itens: names });
  return propose(r, `Posso ${where === "compras" ? "colocar na lista de compras" : "cadastrar na geladeira"}: **${names.join(", ")}**. Confirme abaixo.`, "Não consegui preparar os itens.");
}

async function buyForRecipe(ctx: ToolContext, id: string, title: string): Promise<LocalReply> {
  const recipe = await call<RecipeOut>(ctx, "ver_receita", { receita_id: id });
  if (!recipe.data) return say(recipe.error ?? "Não consegui abrir essa receita agora.");
  const missing = recipe.data.ingredientes.filter((i) => i.falta && !i.opcional);
  if (!missing.length) return say(`Você já tem em casa tudo o que **${title}** pede.`);
  const r = await call(ctx, "propor_lista_de_compras", { itens: missing.slice(0, 30).map((i) => ({ nome: i.nome.slice(0, 60), ...(i.quantidade ? { quantidade: i.quantidade.slice(0, 40) } : {}) })) });
  return propose(r, `Para **${title}**, falta: **${missing.map((i) => i.nome.toLowerCase()).join(", ")}**. Confirme para colocar na lista de compras.`, "Não consegui preparar a lista.");
}

/* --------------------------------- Memória --------------------------------- */

async function remember(ctx: ToolContext, text: string, implicit: boolean): Promise<LocalReply> {
  const content = cleanMemoryText(text);
  if (content.length < 3) return say("O que você quer que eu lembre? Escreva a frase, por exemplo: **prefiro treinar de manhã**.");
  const r = await call<{ jaGuardada?: boolean }>(ctx, "propor_lembranca", { lembranca: content.slice(0, 200) });
  if (r.data?.jaGuardada) return say("Isso já está guardado na minha memória.");
  const old = replacedMemory(ctx.memories.map((m) => ({ content: m })), content);
  const kept = safeText(lastingText(content));
  const intro = old ? `Você tinha me dito **“${safeText(old.content)}”**. Posso trocar por **“${kept}”**?` : implicit ? `Quer que eu lembre disso nas próximas conversas? **“${kept}”**` : `Posso guardar isto para personalizar as próximas respostas: **“${kept}”**.`;
  return propose(r, `${intro} Confirme abaixo. As lembranças valem só para a sua conta, e você pode apagá-las em [Ajustes › Assistente](/ajustes#assistente).`, "Não consegui preparar a lembrança.");
}

function cleanMemoryText(text: string): string {
  const t = text.replace(/\s+/g, " ").trim().replace(/^[:,-]\s*/, "").replace(/[\s,.;:!-]+$/g, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

async function forget(ctx: ToolContext, query: string, all: boolean): Promise<LocalReply> {
  if (!ctx.memories.length) return say("Não há nenhuma lembrança guardada. Eu só guardo o que você pede e confirma.");
  if (all) {
    const r = await call(ctx, "propor_esquecer_lembranca", { todas: true });
    return propose(r, "Confirme para eu esquecer. Depois disso, não dá para recuperar.", "Não consegui preparar isso agora.");
  }
  const found = matchBySubject(ctx.memories, (m) => m, query).slice(0, 5);
  if (!found.length) return say(`Não encontrei nenhuma lembrança sobre “${safeText(query)}”.\n\n${formatSavedMemories(ctx.memories)}`);
  const actions: AssistantActionView[] = [];
  for (const memory of found) {
    const r = await call(ctx, "propor_esquecer_lembranca", { lembranca: memory });
    if (r.action) actions.push(r.action);
  }
  if (!actions.length) return say("Não consegui preparar isso agora. Você pode apagar em [Ajustes › Assistente](/ajustes#assistente).");
  return { text: actions.length === 1 ? "Encontrei esta lembrança. Confirme para eu esquecer:" : "Encontrei mais de uma lembrança sobre isso. Confirme as que você quer que eu esqueça:", actions };
}

async function pastConversations(ctx: ToolContext, query: string, date: string | null): Promise<string | null> {
  const found = await findPastConversations(ctx.userId, { query, date }, ctx.profile.timezone, ctx.conversationId);
  if (!found.length) return null;
  const cut = (s: string) => (s.length > 140 ? `${s.slice(0, 137).trimEnd()}…` : s);
  return [
    found.length === 1 ? "Encontrei esta conversa:" : "Encontrei estas conversas:",
    "",
    ...found.map((c) => `- **${safeText(c.title)}** (${when(c.date, ctx.today)}): você escreveu “${safeText(cut(c.excerpt))}” · [Abrir a conversa](/assistente?c=${c.id})`),
  ].join("\n");
}

/** Lembranças confirmadas, o que foi dito nesta conversa e conversas antigas, nessa ordem; null se nada fala disso. */
async function recall(ctx: ToolContext, query: string, thread: Thread): Promise<string | null> {
  const found = matchBySubject(ctx.memories, (m) => m, query).slice(0, 5);
  if (found.length) return [found.length === 1 ? "Você me pediu para lembrar:" : "Encontrei estas lembranças que você confirmou:", "", ...found.map((m) => `- ${safeText(m)}`)].join("\n");
  const said = matchBySubject([...thread.said].reverse(), (m) => m, query)[0];
  if (said) return `Nesta conversa, você escreveu: “${safeText(said)}”. Se quiser que eu guarde para as próximas, diga **lembre que…** e a frase.`;
  return pastConversations(ctx, query, null);
}

const NOTHING_SAVED = "Não encontrei nada sobre isso nas lembranças que você confirmou nem nas conversas recentes. Se quiser que eu guarde, diga, por exemplo: **lembre que eu prefiro treinar de manhã**.";

async function pastActions(ctx: ToolContext, terms: string[], query: string, thread: Thread): Promise<string> {
  const actions = await findPastActions(ctx.userId);
  const text = formatActionRecall(terms, actions, Date.now(), ACTION_TTL_MS);
  return text.startsWith("Encontrei") ? text : ((await recall(ctx, query, thread)) ?? text);
}

async function updateTastes(ctx: ToolContext, ask: Extract<Ask, { do: "gostos" }>): Promise<LocalReply> {
  const { unknownAllergy } = ask;
  const names = (items: string[]) => items.map((i) => i.toLowerCase());
  const r = await call<{ jaGuardado?: boolean }>(ctx, "propor_gostos", {
    ...(ask.likes.length ? { gosta: names(ask.likes).slice(0, 10) } : {}),
    ...(ask.dislikes.length || unknownAllergy ? { nao_gosta: unknownAllergy ? [unknownAllergy.toLowerCase()] : names(ask.dislikes).slice(0, 10) } : {}),
    ...(ask.allergies.length ? { alergias: ask.allergies } : {}),
    ...(ask.diet ? { padrao: ask.diet } : {}),
  });
  if (r.data?.jaGuardado) return say("Isso já está no seu perfil, e as sugestões de refeição já respeitam. Para conferir, veja [Ajustes › Alimentação](/ajustes#alimentacao).");
  const text = unknownAllergy
    ? `O app ainda não tem “${safeText(unknownAllergy)}” na lista de alergias. Para eu não sugerir receitas com isso, posso colocar entre os alimentos que você não come. Confira sempre os rótulos e os ingredientes.`
    : ask.allergies.length
      ? "Importante. Confirme abaixo e eu tiro das sugestões as receitas com isso. Confira sempre os rótulos e, em caso de reação, procure atendimento médico."
      : ask.dislikes.length
        ? "Anotado. Confirme abaixo e eu deixo de sugerir receitas com isso."
        : "Boa! Confirme abaixo para as sugestões levarem isso em conta.";
  return propose(r, text, "Não consegui preparar essa mudança.");
}

/* --------------------------------- Resposta --------------------------------- */

const NOT_HERE: Record<"cancelar" | "mudar" | "concluir", string> = { cancelar: "não apago", mudar: "não altero", concluir: "não concluo" };

async function changeElsewhere(ctx: ToolContext, ask: Extract<Ask, { do: "mexer-agenda" }>): Promise<LocalReply> {
  if (ask.what === "tarefa") return say(`Para sua segurança, por aqui eu ${NOT_HERE[ask.verb]} tarefas que já existem. Em [Tarefas](/agenda/tarefas) você conclui com um toque e também pode editar ou excluir.`);
  const found = ask.query ? await findEvent(ctx, ask.query) : null;
  const known = found?.startsWith("- ") ? `${found.split("\n\n")[0]}\n\n` : "";
  return say(`${known}Para sua segurança, por aqui eu ${NOT_HERE[ask.verb]} compromissos que já estão na agenda. Abra a [Agenda](/agenda) e toque no compromisso para editar ou excluir.${ask.verb === "mudar" ? " Se preferir, peça para eu marcar um novo e depois exclua o antigo." : ""}`);
}

const TOPICS = ["- **Treino:** treino de hoje, evolução das cargas, recordes, como fazer um exercício", "- **Comida:** o que comer agora, receitas com o que você tem, lista de compras", "- **Rotina:** agenda, tarefas, organizar o dia, lembretes", "- **Você:** semana, evolução, sono, água e o que pediu para eu lembrar"];

function dontKnow(confused: boolean): string {
  return confused
    ? ["Não entendi essa mensagem. Pode escrever de outro jeito? Eu ajudo com:", "", ...TOPICS].join("\n")
    : ["Isso eu não sei responder: no modo básico, trabalho só com a sua rotina e os dados do app, sem inventar. Posso ajudar com:", "", ...TOPICS].join("\n");
}

/** Monta a resposta de um pedido já entendido. */
export async function answer(ctx: ToolContext, ask: Ask, thread: Thread): Promise<LocalReply> {
  switch (ask.do) {
    case "social":
      return say(ask.reply);
    case "treino":
      return say(await workout(ctx, ask.date));
    case "proximo-treino":
      return say(await nextWorkout(ctx, ask.group ?? null));
    case "treinei":
      return say(await justTrained(ctx));
    case "ultimo-treino":
      return say(await lastWorkout(ctx, ask.date));
    case "carga":
      return say(await exerciseLoad(ctx, ask.exercise));
    case "evolucao-exercicio": {
      const text = await exerciseProgress(ctx, ask);
      if (text) return say(text);
      // Nome que o app não conhece: a leitura seguinte só vale quando é de outro assunto.
      return ask.or && !["evolucao", "treino", "nao-sei"].includes(ask.or.do) ? answer(ctx, ask.or, thread) : say(await unknownExercise(ctx, ask.exercise));
    }
    case "desempenho":
      return say(await performance(ctx, ask));
    case "numeros":
      return say(await trainingNumbers(ctx, ask));
    case "musculos":
      return say(await muscleWork(ctx, ask));
    case "ultima-vez":
      return say((await lastTime(ctx, ask)) ?? (await unknownExercise(ctx, ask.exercise ?? "")));
    case "comparar-treinos":
      return say(await compareWorkouts(ctx));
    case "treinos-feitos":
      return say(await listWorkouts(ctx, ask));
    case "recordes":
      return say(await trainingRecords(ctx, ask));
    case "dias-preferidos":
      return say(await trainingHabits(ctx, ask));
    case "treino-e-agenda": {
      const [training, schedule] = await Promise.all([workout(ctx, ask.date), agenda(ctx, { start: ask.date, days: 1, part: null, free: false })]);
      return say(["**Seu treino**", training, "**Sua agenda**", schedule].join("\n\n"));
    }
    case "agenda":
      return say(await agenda(ctx, ask));
    case "evento":
      return say(await findEvent(ctx, ask.query));
    case "horario":
      return say(scheduleOf(ctx, ask.of));
    case "tarefas":
      return say(await openTasks(ctx, ask.date ?? null));
    case "pendencias":
      return say(await leftToday(ctx));
    case "organizar-dia":
      return say(await organizeDay(ctx));
    case "refeicao":
      return say(await suggestMeal(ctx, { ...ask, skip: ask.more ? thread.seen : [] }));
    case "buscar-receita":
      return say(await searchRecipes(ctx, { ...ask, skip: ask.more ? thread.seen : [] }));
    case "receitas-com":
      return say(await fromIngredients(ctx, ask.ingredients, ask.slot));
    case "ver-receita":
      return say(await openRecipe(ctx, ask.id));
    case "geladeira":
      return say(await fridge(ctx, ask.expiring, ask.item));
    case "compras":
      return say(await shopping(ctx));
    case "diario":
      return say(await foodDiary(ctx, ask.date));
    case "exercicio": {
      const text = await explainExercise(ctx, ask.name, ask.focus);
      if (text) return say(text);
      return ask.or ? answer(ctx, ask.or, thread) : say(`Não encontrei “${safeText(ask.name)}” na biblioteca. Veja todos em [Treino › Exercícios](/treino/exercicios).`);
    }
    case "exercicios-de":
      return say(await exercisesFor(ctx, ask.group));
    case "posso-comer":
      return say(canEat(ctx, ask.foods));
    case "termo":
      return say(term(ask.name));
    case "contagem":
      return say(countdown(ctx, ask.date, ask.name));
    case "alimento":
      return say(foodFacts(ctx, ask.name));
    case "habitos":
      return say(await habitsToday(ctx));
    case "peso":
      return say(bodyWeight(ctx));
    case "hoje":
      return say(todayInfo(ctx));
    case "mes":
      return say(await (ask.span ? recap(ctx, ask.span) : monthly(ctx)));
    case "ajuda":
      return say(help(ask.slug, ask.contact));
    case "tela":
      return say(await screenInfo(ask.screen));
    case "agua":
      return say(await water(ctx));
    case "sono":
      return say(await sleepReport(ctx));
    case "recuperacao":
      return say(await recovery(ctx, ask));
    case "semana":
      return say(await weekly(ctx, ask.date, ask.focus));
    case "evolucao":
      return say(await progress(ctx));
    case "perfil":
      return say(profileInfo(ctx, ask.what));
    case "orientar":
      return say(guidance(ctx, ask.about));
    case "sem-treino":
      return say(skipWorkout(ctx, ask.date, ask.mood));
    case "lembrancas":
      return say(formatSavedMemories(ctx.memories));
    case "recordar":
      return say((await recall(ctx, ask.query, thread)) ?? NOTHING_SAVED);
    case "acao-passada":
      return say(await pastActions(ctx, ask.terms, ask.query, thread));
    case "conversas":
      return say(
        (await pastConversations(ctx, ask.query, ask.date)) ??
          `Não encontrei ${ask.date ? `conversas de ${when(ask.date, ctx.today)}` : "uma conversa sobre isso"} nas suas mensagens recentes. As conversas que você não apagou ficam no **Histórico**, no alto desta tela.`,
      );
    case "lembrar":
      return remember(ctx, ask.text, ask.implicit);
    case "esquecer":
      return forget(ctx, ask.query, ask.all);
    case "gostos":
      return updateTastes(ctx, ask);
    case "criar-tarefa":
      return andAlso(ctx, await createTask(ctx, ask.text), ask.more, thread);
    case "criar-compromisso":
      return andAlso(ctx, await createEvent(ctx, ask.text, ask.missing), ask.more, thread);
    case "criar-varios":
      return createSeveral(ctx, ask.asks);
    case "descanso":
      return createRest(ctx, ask.date, ask.type);
    case "rotina":
      return proposeRoutine(ctx, ask.text, ask.missing);
    case "ficha":
      return proposePlan(ctx);
    case "lembretes":
      return proposeReminders(ctx, ask.text);
    case "compras-adicionar":
      return addGroceries(ctx, ask.items, "compras");
    case "geladeira-adicionar":
      return addGroceries(ctx, ask.items, "geladeira");
    case "compras-da-receita":
      return buyForRecipe(ctx, ask.id, ask.title);
    case "proposta-sim":
      return say("Falta só um toque: use **Confirmar** no cartão acima. Eu não confirmo por mensagem, para nada mudar sem você conferir.");
    case "proposta-nao":
      return dropProposals(ctx, thread.proposals.map((p) => p.id));
    case "proposta-mudar":
      return changeProposal(ctx, thread.proposals.at(-1)!.id, ask.date, ask.time);
    case "proposta-duvida":
      return say(`Quer trocar a proposta para **${[ask.date && when(ask.date, ctx.today), ask.time && `às ${ask.time}`].filter(Boolean).join(" ")}**? Diga **muda para ${[ask.date && when(ask.date, ctx.today).replace(/ \(.+\)$/, ""), ask.time && `às ${ask.time}`].filter(Boolean).join(" ")}** e eu preparo outra. Por enquanto, a de cima continua esperando a sua confirmação.`);
    case "mexer-agenda":
      return changeElsewhere(ctx, ask);
    case "fora-da-lista":
      return say(`A última lista tem ${ask.size} ${ask.size === 1 ? "item" : "itens"}. Diga um número de 1 a ${ask.size}.`);
    case "nao-sei": {
      // Uma lembrança que fala exatamente disso vale mais do que "não entendi".
      const saved = ask.confused ? [] : matchBySubject(ctx.memories, (m) => m, ask.text).slice(0, 3);
      return say(saved.length ? ["Você me pediu para lembrar:", "", ...saved.map((m) => `- ${safeText(m)}`)].join("\n") : dontKnow(ask.confused));
    }
  }
}

/** Responde a uma mensagem no modo básico, com o contexto da conversa. */
export async function runLocalTurn(ctx: ToolContext, message: string, history: readonly ChatTurn[] = []): Promise<LocalReply> {
  const thread = readThread(history, ctx.today);
  return answer(ctx, understand(message, ctx.today, thread), thread);
}

/** Pedidos que terminam em um cartão para confirmar. */
const MAKES_CARD = new Set<Ask["do"]>(["criar-tarefa", "criar-compromisso", "criar-varios", "descanso", "rotina", "ficha", "lembretes", "compras-adicionar", "compras-da-receita", "geladeira-adicionar", "lembrar", "gostos"]);
/** A IA disse que o cartão está aí ("aguardando a sua confirmação", "no cartão que aparecerá"). */
const PROMISED = /aguard\w+ (?:a )?(?:sua )?confirma|cart[ãa]o (?:de confirma|que aparec|abaixo|acima|para (?:voc[êe] )?confirmar)|(?:confirme|toque em \**confirmar\**)[^.?!]{0,40}(?:cart[ãa]o|abaixo)/i;

/**
 * A IA respondeu a um pedido de criar algo, mas o cartão não veio. O app monta o cartão com o mesmo pedido: ninguém
 * fica esperando uma confirmação que não existe nem precisa pedir de novo. Devolve null quando não há o que fazer (a
 * IA perguntou o que falta, ou o pedido era outro).
 */
export async function missingCard(ctx: ToolContext, ask: Ask, thread: Thread, reply: string): Promise<{ reply: LocalReply } | { notice: string } | null> {
  const promised = PROMISED.test(reply);
  const creating = ask.do === "criar-tarefa" || ask.do === "criar-compromisso" || ask.do === "criar-varios";
  if (!promised && !(creating && !reply.includes("?"))) return null;
  // O resto da mensagem a IA já respondeu: aqui entra só o cartão.
  const only: Ask = ask.do === "criar-tarefa" || ask.do === "criar-compromisso" ? { ...ask, more: undefined } : ask;
  if (MAKES_CARD.has(ask.do) && (!creating || readyToCreate(only, "text" in only ? only.text : "", ctx.today))) {
    const made = await answer(ctx, only, thread);
    if (made.actions.length) return { reply: made };
  }
  return promised ? { notice: "O cartão de confirmação não foi criado, e nada foi alterado. Diga o que é, o dia e o horário na mesma frase. Por exemplo: “marque dentista sexta às 15h”." } : null;
}

/**
 * O que o app resolve sozinho também com a IA externa ligada: os pedidos completos de criar tarefa ou
 * compromisso, a memória da pessoa, as propostas abertas e os números dos treinos já feitos. É mais rápido e mais certeiro, não gasta a cota e não
 * envia nada para fora. Devolve null quando a IA deve responder.
 */
export async function answerHere(ctx: ToolContext, ask: Ask, thread: Thread, message: string, lastReply: string): Promise<LocalReply | null> {
  if (onlyNumbers(ask, plainWords(message)) || readyToCreate(ask, message, ctx.today)) return answer(ctx, ask, thread);
  switch (ask.do) {
    case "lembrancas":
    case "esquecer":
    case "conversas":
    case "acao-passada":
    case "proposta-mudar":
      return answer(ctx, ask, thread);
    // Lista simples de comidas; "os ingredientes da receita de ontem" fica com a IA.
    case "compras-adicionar":
      return ask.items.length > 0 && ask.items.every((i) => i.split(" ").length <= 3 && isFood(i)) ? answer(ctx, ask, thread) : null;
    // Um "não" ou "sim" sozinho pode responder a outra pergunta que a IA fez junto da proposta.
    case "proposta-nao":
      return ask.clear || !lastReply.includes("?") ? answer(ctx, ask, thread) : null;
    case "proposta-sim":
      return lastReply.includes("?") ? null : answer(ctx, ask, thread);
    case "recordar": {
      const text = await recall(ctx, ask.query, thread);
      return text === null ? null : say(text);
    }
    default:
      return null;
  }
}
