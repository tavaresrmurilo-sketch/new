import "server-only";
import { addDays, formatDuration, minutesToTime, relativeDayLabel, timeToMinutes, weekdayOf } from "@/lib/dates";
import type { AssistantActionView } from "@/lib/db/schema";
import { ageGroupOf, LEVEL_LABEL, placePhrase, sleepRange } from "@/lib/profile-options";
import { templateSetFor } from "@/lib/training/templates";
import { runTool } from "./tools";
import { findDate, findTime, normalizeMessage, type Span } from "./text-parse";
import type { ToolContext } from "./types";

export { findDate, findTime, normalizeMessage };

/**
 * Modo básico do assistente: funciona sem chave de IA. Reconhece as perguntas mais comuns,
 * consulta as mesmas ferramentas do modo com IA e monta a resposta com regras fixas.
 */

type AgendaItemOut = { tipo: string; titulo: string; inicio: string | null; fim: string | null; diaInteiro?: boolean; feito?: boolean; local?: string };
type AgendaDayOut = { data: string; dia: string; treino: { horario: string; ficha: string | null; feito: boolean } | null; descanso: string | null; itens: AgendaItemOut[]; tarefasSemHorario: string[] };
type TaskOut = { titulo: string; data: string | null; hora: string | null; atrasada: boolean; prioridade: number; categoria: string };
type WorkoutOut = {
  data: string;
  diaDeTreino: boolean;
  horario: string | null;
  duracaoMin: number | null;
  descansoMarcado: { tipo: string; notas: string | null } | null;
  proximoDiaDeTreino: string | null;
  jaTreinou: boolean;
  sessaoEmAndamento?: boolean;
  ficha: { nome: string; orientacoes?: string; exercicios: Array<{ nome: string; series: number; repeticoes: string; cargaAlvoKg?: number; descansoSeg: number; ultimaVez?: { cargaKg: number | null; reps: number | null; data: string } }> } | null;
  fichasAtivas: string[];
};
type MealOut = {
  refeicao: string;
  horario?: string;
  diaDeTreino: boolean;
  orientacao?: string;
  jaPlanejadoParaEssaRefeicao: Array<{ titulo: string; status: string }>;
  sugestoes: Array<{ receita_id: string; titulo: string; preparoMin: number; temTudoEmCasa: boolean; faltando: string[]; avisos?: string[] }>;
  itensEmCasa: number;
};
type RecipesOut = { receitas: Array<{ receita_id: string; titulo: string; preparoMin: number; refeicoes: string[]; faltando: string[] }> };
type PantryOut = { emCasa: Array<{ nome: string }>; listaDeCompras: Array<{ nome: string }> };
type Summary = {
  elapsedDays: number;
  complete: boolean;
  sessionsDone: number;
  sessionsPlanned: number;
  setsDone: number;
  volumeKg: number;
  avgEffort: number | null;
  sleepAvgMin: number | null;
  nightsLogged: number;
  nightsInRange: number;
  hydrationAvgMl: number | null;
  hydrationDaysOnGoal: number;
  hydrationDaysLogged: number;
  readinessAvg: number | null;
  painDays: number;
  habitsDone: number;
  habitsTarget: number;
  tasksCompleted: number;
  journalEntries: number;
  mobilityMinutes: number;
  restDays: number;
};
type WeeklyOut = { semanaAtual: Summary; semanaAnterior: Summary };
type RecoveryOut = {
  prontidao: { nota: number | null; nivel: string; dor: boolean; recomendacoes: string[]; temCheckinHoje: boolean; temSonoHoje: boolean };
  sono7noites: Array<{ data: string; minutos: number; qualidade: number | null }>;
  aguaHojeMl: number;
  metaAguaMl: number;
  sonoRecomendado?: string;
  descansosPlanejados: Array<{ data: string; tipo: string }>;
};
type ProgressOut = {
  semanas: Array<{ inicio: string; treinos: number; planejados: number; habitosPct: number | null; diasNaMetaDeAguaPct: number | null }>;
  semanasSeguidasComTreino: number;
  semanasAtivas: string;
  metasAtivas: Array<{ meta: string; atual: number | null; alvo: number | null; unidade: string | null; prazo: string | null }>;
  metasConcluidas: number;
  marcasPessoais: Array<{ marca: string; valor: number; unidade: string; data: string }>;
  forca: Array<{ exercicio: string; melhorCargaKg: number; reps: number; data: string }>;
};

const SLOT_WORDS: Array<[RegExp, string]> = [
  [/\bcafe da manha\b|\bdesjejum\b/, "cafe_da_manha"],
  [/\blanche da manha\b/, "lanche_manha"],
  [/\balmoc(o|ar)\b/, "almoco"],
  [/\blanche da tarde\b/, "lanche_tarde"],
  [/\bpre[- ]?treino\b/, "pre_treino"],
  [/\bpos[- ]?treino\b/, "pos_treino"],
  [/\bjant(a|ar)\b/, "jantar"],
  [/\bceia\b/, "ceia"],
];

/** "hoje", "amanhã", "sexta-feira (11/12)" ou "18/12". */
function when(date: string, today: string): string {
  const diff = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  if (diff === 0) return "hoje";
  if (diff === 1) return "amanhã";
  if (diff > 1 && diff < 7) return `${relativeDayLabel(date, today).toLowerCase()} (${br(date)})`;
  return br(date);
}

const fmt = (n: number, digits = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const br = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const hours = (min: number) => formatDuration(Math.round(min));

async function call<T>(ctx: ToolContext, name: string, input: Record<string, unknown> = {}): Promise<{ data: T | null; action?: AssistantActionView; error?: string }> {
  const outcome = await runTool(ctx, name, input);
  if (outcome.isError) return { data: null, error: outcome.content };
  try {
    return { data: JSON.parse(outcome.content) as T, action: outcome.action };
  } catch {
    return { data: null, action: outcome.action };
  }
}

function cutSpans(original: string, spans: Span[]): string {
  const sorted = [...spans].sort((a, b) => b.start - a.start);
  let out = original;
  for (const s of sorted) out = `${out.slice(0, s.start)} ${out.slice(s.end)}`;
  return out;
}

function cleanTitle(text: string): string {
  let t = text.replace(/\s+/g, " ").trim();
  t = t.replace(/^(de|para|pra|que|a|o|:|-|,)\s+/i, "").replace(/[\s,.;:!?-]+$/g, "").replace(/\b(por favor|pfv|pf)\b/gi, "").trim();
  t = t.replace(/\s+(de|para|pra|no|na|as|às|em)$/i, "").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const TASK_PREFIX =
  /^(?:(?:oi|ola|ei)[,!\s]+)?(?:por favor,?\s*)?(?:voce pode\s+|pode\s+|quero\s+|preciso\s+)?(?:(?:cri(?:e|ar|a)|adicion(?:e|ar|a)|anot(?:e|ar|a)|coloc(?:e|ar|a)|agend(?:e|ar|a)|marc(?:e|ar|a)|bot(?:e|ar|a))\s+(?:uma\s+|a\s+)?(?:nova\s+)?(?:tarefa|lembrete)(?:\s+(?:de|para|pra|que))?|(?:me\s+)?lembr(?:e|ar|a)(?:-me)?(?:\s+(?:de|que))?|lembrete|tarefa)\s*:?\s*/;
const EVENT_PREFIX =
  /^(?:(?:oi|ola|ei)[,!\s]+)?(?:por favor,?\s*)?(?:voce pode\s+|pode\s+|quero\s+|preciso\s+)?(?:marc(?:e|ar|a)|agend(?:e|ar|a)|adicion(?:e|ar|a)|cri(?:e|ar|a)|coloc(?:e|ar|a)|bot(?:e|ar|a))\s+(?:um\s+|uma\s+|o\s+|a\s+)?(?:novo\s+)?(?:compromisso|evento)?(?:\s+(?:de|para|pra|na agenda|no calendario))?\s*:?\s*/;

/* --------------------------------- Intents --------------------------------- */

const has = (n: string, re: RegExp) => re.test(n);

async function createTask(ctx: ToolContext, original: string, n: string): Promise<{ text: string; actions: AssistantActionView[] }> {
  const prefix = TASK_PREFIX.exec(n);
  const spans: Span[] = prefix ? [{ start: 0, end: prefix[0].length }] : [];
  const date = findDate(n, ctx.today);
  const time = findTime(n);
  if (date) spans.push(date.span);
  if (time) spans.push(time.span);
  const urgent = /\b(urgente|importante|prioridade alta)\b/.exec(n);
  if (urgent) spans.push({ start: urgent.index, end: urgent.index + urgent[0].length });
  const source = original.length === n.length ? original : n;
  const title = cleanTitle(cutSpans(source, spans));
  if (title.length < 2) {
    return { text: "Qual é a tarefa? Escreva, por exemplo: **criar tarefa preparar as marmitas amanhã às 15h**.", actions: [] };
  }
  const input: Record<string, unknown> = { titulo: title.slice(0, 160), prioridade: urgent ? 1 : 2 };
  if (date) input.data = date.date;
  if (date && time) input.hora = time.time;
  if (/\b(escola|faculdade|prova|trabalho escolar|licao|estudar|dever de casa)\b/.test(n)) input.categoria = "estudos";
  else if (/\b(treino|academia|alongamento|mobilidade|caminhada|corrida)\b/.test(n)) input.categoria = "treino";
  else if (/\b(mercado|compras|cozinhar|marmita|refeicao)\b/.test(n)) input.categoria = "alimentacao";
  const r = await call<unknown>(ctx, "propor_tarefa", input);
  if (!r.action) return { text: r.error ?? "Não consegui preparar essa tarefa.", actions: [] };
  const whenText = date ? ` para **${when(date.date, ctx.today)}**${time ? ` às **${time.time}**` : ""}` : "";
  return {
    text: `Preparei a tarefa **${title}**${whenText}. Confira e toque em **Confirmar** para criar.${!date ? "\n\nSem data, ela fica na lista de tarefas. Para definir, diga por exemplo “amanhã às 15h”." : ""}`,
    actions: [r.action],
  };
}

async function createEvent(ctx: ToolContext, original: string, n: string): Promise<{ text: string; actions: AssistantActionView[] }> {
  const prefix = EVENT_PREFIX.exec(n);
  const spans: Span[] = prefix ? [{ start: 0, end: prefix[0].length }] : [];
  const date = findDate(n, ctx.today);
  const time = findTime(n);
  if (!date) return { text: "Para qual dia? Escreva, por exemplo: **marcar consulta no dentista dia 10/12 às 14h**.", actions: [] };
  spans.push(date.span);
  if (time) spans.push(time.span);
  const source = original.length === n.length ? original : n;
  const title = cleanTitle(cutSpans(source, spans));
  if (title.length < 2) return { text: "Qual é o compromisso? Escreva, por exemplo: **marcar aula de inglês sexta às 10h**.", actions: [] };
  const category = /\b(consulta|dentista|medic|fisioterap|nutricionista|exame)\w*/.test(n)
    ? "saude"
    : /\b(aula|prova|escola|colegio|faculdade|curso)\b/.test(n)
      ? "estudos"
      : /\b(reuniao|trabalho|entrevista)\b/.test(n)
        ? "trabalho"
        : /\b(familia|aniversario|almoco de familia)\b/.test(n)
          ? "familia"
          : "pessoal";
  const input: Record<string, unknown> = { titulo: title.slice(0, 120), data: date.date, categoria: category };
  if (time) {
    input.inicio = time.time;
    input.fim = minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(time.time) + 60));
  }
  const r = await call<unknown>(ctx, "propor_compromisso", input);
  if (!r.action) return { text: r.error ?? "Não consegui preparar esse compromisso.", actions: [] };
  return {
    text: `Preparei **${title}** para **${when(date.date, ctx.today)}**${time ? ` das **${time.time}** às **${input.fim}**` : ", dia inteiro"}. Confira e toque em **Confirmar** para adicionar à agenda.`,
    actions: [r.action],
  };
}

async function createRest(ctx: ToolContext, n: string): Promise<{ text: string; actions: AssistantActionView[] }> {
  const date = findDate(n, ctx.today)?.date ?? ctx.today;
  const type = /\bativo\b/.test(n) ? "ativo" : "total";
  const r = await call<unknown>(ctx, "propor_descanso", { data: date, tipo: type });
  if (!r.action) return { text: r.error ?? "Não consegui preparar o descanso.", actions: [] };
  const gym = ctx.profile.gymDays.includes(weekdayOf(date));
  return {
    text: `Preparei um **descanso ${type}** para **${when(date, ctx.today)}**.${gym ? " É dia de treino: o treino sai da agenda desse dia." : ""} Confirme para marcar.${type === "ativo" ? "\n\nDescanso ativo: atividade leve, como caminhada ou [mobilidade](/recuperacao/mobilidade)." : ""}`,
    actions: [r.action],
  };
}

function mealBlock(out: MealOut): string {
  const lines: string[] = [];
  lines.push(`**${out.refeicao}**${out.horario ? ` · ${out.horario}` : ""}${out.diaDeTreino ? " · dia de treino" : ""}`);
  if (out.jaPlanejadoParaEssaRefeicao.length) {
    lines.push(`Você já planejou: ${out.jaPlanejadoParaEssaRefeicao.map((m) => `**${m.titulo}**${m.status === "feita" ? " (feita)" : ""}`).join(", ")}.`);
  }
  if (out.orientacao) lines.push(out.orientacao);
  if (out.sugestoes.length === 0) {
    lines.push("Não encontrei receitas compatíveis com os filtros. Veja todas em [Receitas](/nutricao/receitas).");
  } else {
    lines.push("");
    for (const s of out.sugestoes.slice(0, 4)) {
      const status = s.temTudoEmCasa ? "tem tudo em casa" : `falta ${s.faltando.slice(0, 3).join(", ")}${s.faltando.length > 3 ? "…" : ""}`;
      lines.push(`- [${s.titulo}](/nutricao/receitas/${s.receita_id}) · ${s.preparoMin} min · ${status}${s.avisos?.length ? ` · ${s.avisos[0]}` : ""}`);
    }
  }
  if (out.itensEmCasa === 0) lines.push("\nCadastre o que tem em casa na [Geladeira](/nutricao/geladeira) para eu priorizar o que dá para fazer agora.");
  return lines.join("\n");
}

async function suggestMeal(ctx: ToolContext, n: string): Promise<string> {
  const slot = SLOT_WORDS.find(([re]) => re.test(n))?.[1];
  const date = findDate(n, ctx.today)?.date;
  const quick = /\b(rapid|pratic|facil)/.test(n);
  const input: Record<string, unknown> = {};
  if (slot) input.refeicao = slot;
  if (date) input.data = date;
  if (quick) input.tempo_max_min = 15;
  const r = await call<MealOut>(ctx, "sugerir_refeicoes", input);
  if (!r.data) return r.error ?? "Não consegui buscar sugestões agora.";
  const intro = slot || date ? "Sugestões para essa refeição, já sem os itens que você não pode comer:" : `Agora é hora de **${r.data.refeicao.toLowerCase()}**. Sugestões já sem os itens que você não pode comer:`;
  return `${intro}\n\n${mealBlock(r.data)}\n\nComida suficiente e variada dá energia para o dia e para o treino. Se tiver fome, coma.`;
}

function extractIngredientList(original: string, n: string): string[] {
  const m = /\b(?:tenho|temos|sobrou|sobraram|com)\s+(.+)$/.exec(n) ?? /ingredientes?\s*:\s*(.+)$/.exec(n);
  if (!m) return [];
  const start = m.index + m[0].length - m[1].length;
  const raw = (original.length === n.length ? original : n).slice(start);
  if (/^(os|as)?\s*(ingredientes|itens|coisas)\s+(disponiveis|que tenho|em casa|da geladeira)/.test(normalizeMessage(raw.trim()))) return [];
  return raw
    .replace(/[?.!]+$/g, "")
    .split(/,|;|\s+e\s+|\n/)
    .map((s) => s.replace(/^(um|uma|uns|umas|o|a|os|as|de|do|da|algum|alguns|pouco de|meio)\s+/i, "").trim())
    .filter((s) => s.length >= 2 && s.length <= 60)
    .slice(0, 30);
}

async function fromIngredients(ctx: ToolContext, original: string, n: string): Promise<string> {
  let list = extractIngredientList(original, n);
  let usingPantry = false;
  if (list.length === 0) {
    const pantry = await call<PantryOut>(ctx, "ver_geladeira");
    list = pantry.data?.emCasa.map((p) => p.nome) ?? [];
    usingPantry = true;
    if (list.length === 0) {
      return "Sua geladeira no app está vazia. Cadastre os itens na [Geladeira](/nutricao/geladeira) ou me diga o que tem, por exemplo: **o que posso fazer com ovo, tomate e pão?**";
    }
  }
  const slot = SLOT_WORDS.find(([re]) => re.test(n))?.[1];
  const r = await call<RecipesOut>(ctx, "receitas_com_ingredientes", { ingredientes: list, ...(slot ? { refeicao: slot } : {}) });
  if (!r.data) return r.error ?? "Não consegui buscar receitas agora.";
  if (r.data.receitas.length === 0) return "Não encontrei receitas do app com esses ingredientes que respeitem suas restrições. Veja a lista completa em [Receitas](/nutricao/receitas).";
  const ready = r.data.receitas.filter((x) => x.faltando.length === 0);
  const lines = [
    usingPantry ? `Com os **${list.length} itens** cadastrados na sua geladeira:` : `Com ${list.slice(0, 6).join(", ")}${list.length > 6 ? "…" : ""}:`,
    "",
    ...r.data.receitas.slice(0, 5).map((x) => `- [${x.titulo}](/nutricao/receitas/${x.receita_id}) · ${x.preparoMin} min · ${x.refeicoes.slice(0, 2).join(", ")} · ${x.faltando.length === 0 ? "**dá para fazer agora**" : `falta ${x.faltando.slice(0, 3).join(", ")}`}`),
  ];
  if (ready.length === 0) lines.push("", "Nenhuma fica completa só com isso; as primeiras são as que menos faltam. Itens básicos (sal, óleo, água) contam como disponíveis.");
  lines.push("", "Abra a receita para ver o passo a passo e as substituições.");
  return lines.join("\n");
}

async function workout(ctx: ToolContext, n: string): Promise<string> {
  const date = findDate(n, ctx.today)?.date ?? ctx.today;
  const r = await call<WorkoutOut>(ctx, "ver_treino_do_dia", { data: date });
  const w = r.data;
  if (!w) return r.error ?? "Não consegui consultar o treino agora.";
  const label = relativeDayLabel(date, ctx.today).toLowerCase();
  if (w.descansoMarcado) {
    return `${capitalizeFirst(label)} está marcado como **descanso ${w.descansoMarcado.tipo}**${w.descansoMarcado.notas ? ` (${w.descansoMarcado.notas})` : ""}. Aproveite para dormir bem, se hidratar e, se quiser, fazer uma [rotina de mobilidade](/recuperacao/mobilidade).${w.proximoDiaDeTreino ? `\n\nPróximo treino: **${when(w.proximoDiaDeTreino, ctx.today)}**.` : ""}`;
  }
  if (!w.diaDeTreino) {
    return `${capitalizeFirst(label)} não é dia de treino.${w.proximoDiaDeTreino ? ` O próximo é **${when(w.proximoDiaDeTreino, ctx.today)}**, às ${ctx.profile.gymTime}.` : ""}\n\nDias de descanso fazem parte do treino: é neles que o corpo se adapta. Uma [rotina de mobilidade](/recuperacao/mobilidade) leve ajuda na recuperação.`;
  }
  if (w.jaTreinou) return `Treino de ${label} **já registrado**. Boa! Veja os detalhes no [histórico](/treino/historico). Agora é hora de recuperar: refeição pós-treino, água e sono.`;
  if (!w.ficha) {
    return `${capitalizeFirst(label)} é dia de treino (${w.horario}), mas nenhuma ficha ativa está marcada para este dia da semana.${w.fichasAtivas.length ? ` Fichas ativas: ${w.fichasAtivas.join(", ")}.` : ""} Ajuste em [Fichas](/treino/fichas).`;
  }
  const lines = [`**${w.ficha.nome}** · ${label} às ${w.horario} · cerca de ${w.duracaoMin} min${w.sessaoEmAndamento ? " · **sessão em andamento**" : ""}`];
  if (w.ficha.orientacoes) lines.push(w.ficha.orientacoes);
  lines.push("");
  w.ficha.exercicios.forEach((e, i) => {
    const target = e.cargaAlvoKg ? ` · alvo ${fmt(e.cargaAlvoKg, 1)} kg` : "";
    const last = e.ultimaVez && e.ultimaVez.cargaKg !== null ? ` · última: ${fmt(e.ultimaVez.cargaKg, 1)} kg × ${e.ultimaVez.reps ?? "?"}` : "";
    lines.push(`${i + 1}. **${e.nome}** · ${e.series} × ${e.repeticoes}${target}${last} · descanso ${e.descansoSeg}s`);
  });
  lines.push("", `Aqueça antes, priorize a técnica e aumente a carga aos poucos. Sentiu dor? Pare o exercício. ${date === ctx.today ? "[Começar o treino](/treino)" : ""}`.trim());
  return lines.join("\n");
}

const capitalizeFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function itemLine(i: AgendaItemOut): string {
  const time = i.diaInteiro || !i.inicio ? "Dia todo" : `${i.inicio}${i.fim ? `–${i.fim}` : ""}`;
  return `- **${time}** · ${i.titulo}${i.local ? ` (${i.local})` : ""}${i.feito ? " ✓" : ""}`;
}

async function agenda(ctx: ToolContext, n: string): Promise<string> {
  const week = /\bsemana\b/.test(n);
  const date = findDate(n, ctx.today)?.date ?? ctx.today;
  const end = week ? addDays(date, 6) : date;
  const r = await call<{ dias: AgendaDayOut[] }>(ctx, "ver_agenda", { inicio: date, fim: end });
  if (!r.data) return r.error ?? "Não consegui consultar a agenda agora.";
  const lines: string[] = [];
  for (const day of r.data.dias) {
    // Na visão da semana, mostra só compromissos, treinos e tarefas (sem a rotina fixa).
    const items = day.itens.filter((i) => (week ? !["refeicao", "sono"].includes(i.tipo) : i.tipo !== "sono"));
    const commitments = day.itens.filter((i) => ["evento", "google", "tarefa"].includes(i.tipo));
    if (week && items.length === 0 && day.tarefasSemHorario.length === 0) continue;
    lines.push(`**${relativeDayLabel(day.data, ctx.today)}** · ${br(day.data)}${day.descanso ? ` · descanso ${day.descanso}` : ""}`);
    if (items.length === 0) lines.push("- Nada marcado.");
    for (const i of items) lines.push(itemLine(i));
    if (day.tarefasSemHorario.length) lines.push(`- Tarefas do dia: ${day.tarefasSemHorario.join(", ")}`);
    if (!week && commitments.length === 0) lines.push("", "Nenhum compromisso além da rotina.");
    lines.push("");
  }
  if (lines.length === 0) return "Nenhum compromisso nos próximos 7 dias. Adicione na [Agenda](/agenda) ou me peça, por exemplo: **marcar dentista dia 15/12 às 14h**.";
  lines.push(`Veja tudo na [Agenda](/agenda).`);
  return lines.join("\n").trim();
}

async function organizeDay(ctx: ToolContext): Promise<string> {
  const [ag, tk] = await Promise.all([call<{ dias: AgendaDayOut[] }>(ctx, "ver_agenda", { inicio: ctx.today, fim: ctx.today }), call<{ tarefas: TaskOut[] }>(ctx, "ver_tarefas")]);
  const day = ag.data?.dias[0];
  if (!day) return "Não consegui consultar sua agenda agora.";
  const wake = timeToMinutes(ctx.profile.wakeTime);
  const sleep = timeToMinutes(ctx.profile.sleepTime);
  const dayEnd = sleep > wake ? sleep : 24 * 60 - 1;
  const nowMin = Math.max(wake, Math.ceil(ctx.now.minutes / 15) * 15);
  const busy: Array<{ s: number; e: number }> = [];
  for (const i of day.itens) {
    if (!i.inicio || i.diaInteiro || i.tipo === "sono") continue;
    const s = timeToMinutes(i.inicio);
    const fallback = i.tipo === "refeicao" ? 30 : i.tipo === "treino" ? (ctx.profile.gymDurationMin ?? 75) + 30 : 45;
    const e = i.fim ? timeToMinutes(i.fim) : s + fallback;
    busy.push({ s, e: Math.max(e, s + 15) });
  }
  busy.sort((a, b) => a.s - b.s);
  const free: Array<{ s: number; e: number }> = [];
  let cursor = nowMin;
  for (const b of busy) {
    if (b.s - cursor >= 30) free.push({ s: cursor, e: b.s });
    cursor = Math.max(cursor, b.e);
  }
  if (dayEnd - 60 - cursor >= 30) free.push({ s: cursor, e: dayEnd - 60 });

  const tasks = (tk.data?.tarefas ?? [])
    .filter((t) => !t.hora && (t.atrasada || t.data === ctx.today || (!t.data && t.prioridade === 1)))
    .sort((a, b) => Number(b.atrasada) - Number(a.atrasada) || a.prioridade - b.prioridade)
    .slice(0, 6);
  const suggestions: Array<{ s: number; title: string; late: boolean }> = [];
  const windows = free.map((f) => ({ ...f }));
  for (const t of tasks) {
    const w = windows.find((x) => x.e - x.s >= 30);
    if (!w) break;
    suggestions.push({ s: w.s, title: t.titulo, late: t.atrasada });
    w.s += 45;
  }

  const timeline: Array<{ s: number; line: string }> = [];
  for (const i of day.itens) {
    if (!i.inicio || i.diaInteiro) continue;
    const s = timeToMinutes(i.inicio);
    if (s < nowMin - 30) continue;
    timeline.push({ s, line: itemLine(i) });
  }
  for (const s of suggestions) timeline.push({ s: s.s, line: `- **${minutesToTime(s.s)}** · ${s.title} _(sugestão${s.late ? ", atrasada" : ""})_` });
  timeline.sort((a, b) => a.s - b.s);

  const lines = [`Plano para **hoje** a partir de ${minutesToTime(nowMin)}, com o que está na sua agenda e nas tarefas:`, ""];
  if (timeline.length === 0) lines.push("- Nada marcado daqui para frente.");
  lines.push(...timeline.map((t) => t.line));
  const allDay = day.itens.filter((i) => i.diaInteiro).map((i) => i.titulo);
  if (allDay.length) lines.push("", `Dia todo: ${allDay.join(", ")}.`);
  const unplaced = tasks.length - suggestions.length;
  if (tasks.length === 0) lines.push("", "Nenhuma tarefa atrasada ou para hoje. Bom momento para adiantar algo da lista ou descansar.");
  if (unplaced > 0) lines.push("", `Não coube tempo para ${unplaced} ${unplaced === 1 ? "tarefa" : "tarefas"} hoje: considere passar para amanhã.`);
  const sleepHours = ((wake + 24 * 60 - sleep) % (24 * 60)) / 60;
  const minSleep = sleepRange(ageGroupOf(ctx.age)).min;
  lines.push(
    "",
    `Para recuperar bem, mantenha o horário de dormir (${ctx.profile.sleepTime}${sleepHours >= minSleep ? "" : `; com acordar às ${ctx.profile.wakeTime}, isso dá menos de ${minSleep} h de sono`}).`,
    `Quer fixar um horário? Diga, por exemplo: **criar tarefa caminhada de 20 minutos ${nowMin < 20 * 60 ? `hoje às ${Math.floor(nowMin / 60) + 1}h` : "amanhã às 15h"}**.`,
  );
  return lines.join("\n");
}

function delta(cur: number | null, prev: number | null, unit: (v: number) => string): string {
  if (cur === null || prev === null) return "";
  const d = cur - prev;
  if (Math.abs(d) < 0.05) return " (igual à semana anterior)";
  return ` (${unit(Math.abs(d))} ${d > 0 ? "a mais" : "a menos"})`;
}

async function weekly(ctx: ToolContext): Promise<string> {
  const r = await call<WeeklyOut>(ctx, "ver_resumo_semanal");
  if (!r.data) return r.error ?? "Não consegui calcular o resumo agora.";
  const c = r.data.semanaAtual;
  const p = r.data.semanaAnterior;
  const sleep = sleepRange(ageGroupOf(ctx.age));
  const period = c.complete ? "Semana completa" : `Semana em andamento (${c.elapsedDays} de 7 dias), comparada aos mesmos dias da semana anterior`;
  const lines = [`**${period}**`, ""];
  lines.push(`- **Treinos:** ${c.sessionsDone} de ${c.sessionsPlanned}${delta(c.sessionsDone, p.sessionsDone, (v) => fmt(v))}${c.setsDone ? ` · ${c.setsDone} séries · ${fmt(c.volumeKg)} kg de volume` : ""}${c.avgEffort !== null ? ` · esforço médio ${fmt(c.avgEffort, 1)}/10` : ""}`);
  lines.push(
    c.sleepAvgMin !== null
      ? `- **Sono:** média de ${hours(c.sleepAvgMin)}${delta(c.sleepAvgMin, p.sleepAvgMin, hours)} · ${c.nightsInRange} de ${c.nightsLogged} noites entre ${sleep.min} e ${sleep.max} h`
      : "- **Sono:** nenhuma noite registrada",
  );
  lines.push(
    c.hydrationAvgMl !== null
      ? `- **Água:** média de ${fmt(c.hydrationAvgMl / 1000, 1)} L por dia · meta batida em ${c.hydrationDaysOnGoal} de ${c.hydrationDaysLogged} dias`
      : "- **Água:** nenhum registro",
  );
  if (c.readinessAvg !== null) lines.push(`- **Prontidão média:** ${fmt(c.readinessAvg)}/100${delta(c.readinessAvg, p.readinessAvg, (v) => fmt(v))}`);
  if (c.painDays > 0) lines.push(`- **Dor relatada** em ${c.painDays} ${c.painDays === 1 ? "dia" : "dias"}. Se persistir, procure um profissional de saúde.`);
  if (c.habitsTarget > 0) lines.push(`- **Hábitos:** ${c.habitsDone} de ${c.habitsTarget} (${Math.round((c.habitsDone / c.habitsTarget) * 100)}%)`);
  lines.push(`- **Tarefas concluídas:** ${c.tasksCompleted}${delta(c.tasksCompleted, p.tasksCompleted, (v) => fmt(v))}`);
  if (c.mobilityMinutes > 0) lines.push(`- **Mobilidade:** ${c.mobilityMinutes} min`);
  if (c.journalEntries > 0) lines.push(`- **Diário:** ${c.journalEntries} ${c.journalEntries === 1 ? "registro" : "registros"}`);
  const focus: string[] = [];
  if (c.sessionsPlanned > 0 && c.sessionsDone < c.sessionsPlanned && c.complete) focus.push("cumprir os treinos planejados");
  if (c.sleepAvgMin !== null && c.sleepAvgMin < sleep.min * 60) focus.push(`dormir mais cedo para chegar a ${sleep.min} h`);
  if (c.nightsLogged === 0) focus.push("registrar o sono");
  if (c.hydrationDaysLogged > 0 && c.hydrationDaysOnGoal < c.hydrationDaysLogged) focus.push("beber água ao longo do dia");
  if (focus.length) lines.push("", `Foco sugerido: ${focus.join(", ")}.`);
  lines.push("", "Relatório completo com gráficos em [Relatório da semana](/evolucao/relatorio).");
  return lines.join("\n");
}

async function recovery(ctx: ToolContext, n: string): Promise<string> {
  const r = await call<RecoveryOut>(ctx, "ver_recuperacao");
  const d = r.data;
  if (!d) return r.error ?? "Não consegui consultar a recuperação agora.";
  const lines: string[] = [];
  const pain = /\bdor(es)?\b|\bmachuc|\blesao\b|\btorc/.test(n);
  if (pain) {
    lines.push("**Com dor, não treine a região afetada.** Se for forte, aguda, com inchaço ou não melhorar, procure um médico ou fisioterapeuta. Se quiser, diga “marcar descanso amanhã” ou registre a dor no [check-in](/recuperacao).", "");
  }
  if (d.prontidao.nota !== null && pain && !d.prontidao.dor) {
    lines.push(`Seu check-in de hoje (prontidão ${d.prontidao.nota}/100) não registra dor. Atualize o [check-in](/recuperacao) para o app ajustar as recomendações.`);
  } else if (d.prontidao.nota !== null) {
    lines.push(`**Prontidão de hoje: ${d.prontidao.nota}/100** (${d.prontidao.nivel})`);
    for (const rec of d.prontidao.recomendacoes.slice(0, 3)) lines.push(`- ${rec}`);
  } else {
    lines.push(`Sem dados de prontidão hoje. Faça o [check-in](/recuperacao)${d.prontidao.temSonoHoje ? "" : " e registre o sono"} para eu avaliar.`);
  }
  const nights = d.sono7noites.filter((s) => s.minutos > 0);
  if (nights.length) {
    const avg = nights.reduce((a, s) => a + s.minutos, 0) / nights.length;
    lines.push("", `**Sono:** ${nights.length === 1 ? `${hours(avg)} na última noite registrada` : `média de ${hours(avg)} nas últimas ${nights.length} noites registradas`} (referência para a sua idade: ${d.sonoRecomendado ?? sleepRange(ageGroupOf(ctx.age)).text}).`);
  }
  lines.push(`**Água hoje:** ${fmt(d.aguaHojeMl / 1000, 1)} de ${fmt(d.metaAguaMl / 1000, 1)} L.`);
  if (d.descansosPlanejados.length) lines.push(`**Descansos planejados:** ${d.descansosPlanejados.map((x) => `${relativeDayLabel(x.data, ctx.today).toLowerCase()} (${x.tipo})`).join(", ")}.`);
  lines.push("", "Detalhes em [Recuperação](/recuperacao).");
  return lines.join("\n");
}

async function tasksIntent(ctx: ToolContext): Promise<string> {
  const r = await call<{ total: number; tarefas: TaskOut[] }>(ctx, "ver_tarefas");
  if (!r.data) return r.error ?? "Não consegui consultar as tarefas agora.";
  if (r.data.total === 0) return "Nenhuma tarefa pendente. Para criar uma, diga por exemplo: **criar tarefa fazer compras amanhã às 18h**.";
  const lines = [`Você tem **${r.data.total}** ${r.data.total === 1 ? "tarefa aberta" : "tarefas abertas"}:`, ""];
  for (const t of r.data.tarefas.slice(0, 10)) {
    const when = t.data ? `${relativeDayLabel(t.data, ctx.today)}${t.hora ? ` ${t.hora}` : ""}` : "sem data";
    lines.push(`- ${t.atrasada ? "**Atrasada** · " : ""}${t.titulo} · ${when}${t.prioridade === 1 ? " · alta" : ""}`);
  }
  lines.push("", "Gerencie em [Tarefas](/agenda/tarefas).");
  return lines.join("\n");
}

async function progress(ctx: ToolContext): Promise<string> {
  const r = await call<ProgressOut>(ctx, "ver_evolucao");
  const s = r.data;
  if (!s) return r.error ?? "Não consegui consultar sua evolução agora.";
  const lines: string[] = [];
  lines.push(
    s.semanasSeguidasComTreino > 0
      ? `**Constância:** ${s.semanasSeguidasComTreino} ${s.semanasSeguidasComTreino === 1 ? "semana" : "semanas"} seguidas com treino · ${s.semanasAtivas} semanas ativas.`
      : `**Constância:** ${s.semanasAtivas} semanas ativas nas últimas 8. Um treino nesta semana já começa uma nova sequência.`,
  );
  const atual = s.semanas[s.semanas.length - 1];
  if (atual) {
    const parts = [`${atual.treinos}${atual.planejados ? ` de ${atual.planejados}` : ""} treinos`];
    if (atual.habitosPct !== null) parts.push(`hábitos ${atual.habitosPct}%`);
    if (atual.diasNaMetaDeAguaPct !== null) parts.push(`água na meta em ${atual.diasNaMetaDeAguaPct}% dos dias`);
    lines.push(`**Esta semana:** ${parts.join(" · ")}.`);
  }
  if (s.metasAtivas.length) {
    lines.push("", "**Metas:**");
    for (const g of s.metasAtivas.slice(0, 4)) lines.push(`- ${g.meta}${g.alvo !== null ? ` · ${g.atual !== null ? fmt(g.atual, 2) : "—"} de ${fmt(g.alvo, 2)}${g.unidade ? ` ${g.unidade}` : ""}` : ""}`);
  } else {
    lines.push("", s.metasConcluidas > 0 ? `**Metas:** ${s.metasConcluidas} concluídas. Que tal definir a próxima em [Metas](/evolucao/metas)?` : "**Metas:** nenhuma ativa. Crie a primeira em [Metas](/evolucao/metas).");
  }
  if (s.forca.length || s.marcasPessoais.length) {
    lines.push("", "**Recordes:**");
    for (const f of s.forca.slice(0, 3)) lines.push(`- ${f.exercicio}: ${fmt(f.melhorCargaKg, 1)} kg × ${f.reps} (${br(f.data)})`);
    for (const m of s.marcasPessoais.slice(0, 3)) lines.push(`- ${m.marca}: ${fmt(m.valor, 2)} ${m.unidade} (${br(m.data)})`);
  }
  lines.push("", "Veja tudo em [Evolução](/evolucao).");
  return lines.join("\n");
}

/* ------------------------ Memória, exercícios e rotina ------------------------ */

/** "lembre que…", "lembre-se de que…", "guarde que…", "memorize que…", "não esqueça que…". */
const MEMORY_PREFIX =
  /^(?:(?:oi|ola|ei)[,!\s]+)?(?:por favor,?\s*)?(?:(?:voce pode|pode)\s+)?(?:lembr(?:e|a|ar)(?:-se|\s+se)?(?:\s+de)?|guard(?:e|a|ar)|memoriz(?:e|a|ar)|nao esquec(?:a|e|er)(?:\s+de)?)\s+(?:que|isto|isso|disso)\s*:?\s+/;

async function remember(ctx: ToolContext, original: string, start: number): Promise<{ text: string; actions: AssistantActionView[] }> {
  const content = cleanTitle(original.slice(start)).replace(/[.!]+$/, "");
  if (content.length < 3) return { text: "O que você quer que eu lembre? Diga, por exemplo: **lembre que eu prefiro treinar de manhã**.", actions: [] };
  const r = await call<{ jaGuardada?: boolean }>(ctx, "propor_lembranca", { lembranca: content });
  if (r.error) return { text: r.error, actions: [] };
  if (r.data?.jaGuardada) return { text: "Isso já está guardado na minha memória.", actions: [] };
  return {
    text: `Posso guardar isto para personalizar as próximas respostas: **“${content}”**. Confirme abaixo. As lembranças valem só para a sua conta, e você pode apagá-las em [Ajustes › Assistente](/ajustes#assistente).`,
    actions: r.action ? [r.action] : [],
  };
}

function memoriesText(ctx: ToolContext): string {
  if (ctx.memories.length === 0) {
    return "Ainda não guardei nenhuma lembrança sua. Diga, por exemplo: **lembre que eu prefiro treinar de manhã** — eu peço sua confirmação antes de guardar.";
  }
  return ["Estas são as lembranças que você confirmou:", "", ...ctx.memories.map((m) => `- ${m}`), "", "Para apagar, vá em [Ajustes › Assistente](/ajustes#assistente)."].join("\n");
}

type ExplainOut = {
  encontrado: boolean;
  parecidos?: string[];
  nome?: string;
  grupo?: string;
  equipamento?: string;
  comoFazer?: string;
  seguranca?: string;
  beneficio?: string;
  possivelComSeusEquipamentos?: boolean;
  faltando?: string[];
  alternativas?: string[];
  demonstracaoAnimadaNoApp?: string;
  outrosParecidos?: string[];
};

const EXPLAIN =
  /\b(?:como (?:eu )?(?:faco|fazer|se faz|executo|executar|realizo|realizar)|como e (?:o|a) (?:exercicio |movimento )?|explique|explica|explicar|me ensina|me ensine|ensina|ensine|para que serve|pra que serve)\s+(?:o |a |um |uma |os |as )?(?:exercicio |movimento )?(?:de |do |da )?(.+)$/;
const EXPLAIN_FILLER = /\b(corretamente|direito|certo|certinho|correto|correta|da forma (?:certa|correta)|do jeito (?:certo|correto)|com seguranca|sem me machucar|por favor|pf|pfv)\b/g;

async function explainExercise(ctx: ToolContext, n: string): Promise<string | null> {
  const m = EXPLAIN.exec(n);
  if (!m) return null;
  const query = m[1].replace(EXPLAIN_FILLER, " ").replace(/[?!.,;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (query.length < 3) return null;
  const r = await call<ExplainOut>(ctx, "explicar_exercicio", { exercicio: query });
  const d = r.data;
  if (!d?.encontrado || !d.nome) return null;
  const lines = [`**${d.nome}** · ${d.grupo} · ${d.equipamento}`, ""];
  if (d.comoFazer) lines.push(`**Como fazer:** ${d.comoFazer}`);
  if (d.seguranca) lines.push(`**Cuidados:** ${d.seguranca}`);
  if (d.beneficio) lines.push(`**Benefício:** ${d.beneficio}`);
  if (d.possivelComSeusEquipamentos === false && d.faltando?.length) lines.push("", `Pelos equipamentos informados, falta: ${d.faltando.join(", ").toLowerCase()}.`);
  if (d.alternativas?.length) lines.push("", `**Alternativas possíveis com o que você tem:** ${d.alternativas.join(", ")}.`);
  if (d.outrosParecidos?.length) lines.push(`Outras variações na biblioteca: ${d.outrosParecidos.join(", ")}.`);
  lines.push("", `${d.demonstracaoAnimadaNoApp ? "Veja a demonstração animada" : "Veja a biblioteca completa"} em [Treino › Exercícios](/treino/exercicios). Dor (diferente de cansaço muscular) é sinal para parar.`);
  return lines.join("\n");
}

const PLAN_REQUEST = /\b(mont|cri|fac|faz|ger|sugir|suger|prepar|quero|preciso|me de|me da)\w*\b.*\b(ficha|fichas|plano de treino|programa de treino|treino novo|novo treino|divisao de treino)\b/;

async function proposePlan(ctx: ToolContext): Promise<{ text: string; actions: AssistantActionView[] }> {
  const set = templateSetFor(ctx.profile.trainingPlace, ctx.profile.experienceLevel);
  const r = await call(ctx, "propor_ficha", { plano_pronto: set.key });
  if (r.error) return { text: r.error, actions: [] };
  const days = ctx.profile.gymDays.length
    ? `Elas são distribuídas nos seus dias de treino (${ctx.profile.gymDays.map((d) => WEEKDAY_NAMES[d]).join(", ")}).`
    : "Você ainda não definiu dias de treino, então as fichas ficam sem dia fixo — defina os dias em [Ajustes › Rotina](/ajustes#rotina).";
  return {
    text: [
      `Para o seu nível (${(LEVEL_LABEL[ctx.profile.experienceLevel] ?? ctx.profile.experienceLevel).toLowerCase()}) e treinando ${placePhrase(ctx.profile.trainingPlace)}, o plano recomendado é **${set.name}**: ${set.description}`,
      "",
      `${days} Confirme abaixo para criar; depois você ajusta exercícios, séries e cargas em [Treino › Fichas](/treino/fichas).`,
    ].join("\n"),
    actions: r.action ? [r.action] : [],
  };
}

const WEEKDAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const WEEKDAY_WORDS: Array<[RegExp, number]> = [
  [/\bdomingos?\b/, 0],
  [/\bsegundas?(?:-feira)?\b/, 1],
  [/\btercas?(?:-feira)?\b/, 2],
  [/\bquartas?(?:-feira)?\b/, 3],
  [/\bquintas?(?:-feira)?\b/, 4],
  [/\bsextas?(?:-feira)?\b/, 5],
  [/\bsabados?\b/, 6],
];

/** Dias da semana citados: "segunda, quarta e sexta", "de segunda a sexta", "todos os dias". */
export function parseWeekdays(n: string): number[] {
  if (/\btodos os dias\b|\btodo dia\b|\bdiariamente\b/.test(n)) return [0, 1, 2, 3, 4, 5, 6];
  if (/\bdias (?:de semana|uteis)\b/.test(n)) return [1, 2, 3, 4, 5];
  const range = /\bde (segunda|terca|quarta|quinta|sexta|sabado|domingo)\w*(?:-feira)? (?:a|ate) (segunda|terca|quarta|quinta|sexta|sabado|domingo)/.exec(n);
  const order = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  if (range) {
    const from = order.indexOf(range[1]);
    const to = order.indexOf(range[2]);
    const out: number[] = [];
    for (let d = from; ; d = (d + 1) % 7) {
      out.push(d);
      if (d === to || out.length > 7) break;
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }
  return WEEKDAY_WORDS.filter(([re]) => re.test(n)).map(([, d]) => d);
}

const ROUTINE_TOPIC = /\b(treinar|treino|treinos|academia)\b/;
const ROUTINE_CHANGE = /\b(mud\w*|alter\w*|defin\w*|troc\w*|passar a|passe a|ajust\w*)\b/;
const ROUTINE_REQUEST = { test: (n: string) => ROUTINE_TOPIC.test(n) && (ROUTINE_CHANGE.test(n) || /\b(quero|prefiro|vou)\b/.test(n)) };

async function proposeRoutine(ctx: ToolContext, n: string): Promise<{ text: string; actions: AssistantActionView[] } | null> {
  const days = parseWeekdays(n);
  // "vou treinar na sexta" é um plano pontual; mudar a rotina pede verbo de mudança ou vários dias.
  if (days.length === 0 || (days.length < 2 && !ROUTINE_CHANGE.test(n))) return null;
  const time = findTime(n)?.time ?? ctx.profile.gymTime;
  const duration = /\b(\d{2,3})\s*(?:min|minutos)\b/.exec(n);
  const r = await call(ctx, "propor_rotina_treino", { dias: days, horario: time, ...(duration ? { duracao_min: Number(duration[1]) } : {}) });
  if (r.error) return { text: r.error, actions: [] };
  return {
    text: `Posso mudar seus treinos para **${days.map((d) => WEEKDAY_NAMES[d]).join(", ")}** às **${time}**${duration ? ` (${duration[1]} min)` : ""}. Isso atualiza a agenda, o lembrete de treino e a distribuição das fichas. Confirme abaixo.`,
    actions: r.action ? [r.action] : [],
  };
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
const REMINDER_REQUEST = /\b(ativ|lig|desativ|deslig|par[ae]|parar|tir[ae]|quero|mud|alter|configur|coloc|program)\w*\b.*\b(lembrete|lembretes|notificac\w*|aviso|avisos|alerta|alertas)\b/;

async function proposeReminders(ctx: ToolContext, n: string): Promise<{ text: string; actions: AssistantActionView[] } | null> {
  const kinds = REMINDER_KIND.filter(([re]) => re.test(n));
  if (kinds.length === 0) return null;
  const off = /\b(desativ|deslig|par[ae] de|parar de|tir[ae]|sem)\w*/.test(n);
  const input: Record<string, boolean | number | string> = {};
  const time = findTime(n)?.time;
  for (const [, key] of kinds) {
    input[key] = !off;
    if (!off && time && ["alongamento", "habitos", "movimento"].includes(key)) input[`${key}_horario`] = time;
  }
  const every = /\ba cada (\d{1,3})\s*(min|minutos|h|hora|horas)\b/.exec(n);
  if (!off && every && input.agua !== undefined) {
    const value = Number(every[1]) * (every[2].startsWith("h") ? 60 : 1);
    input.agua_intervalo_min = Math.min(240, Math.max(60, value));
  }
  const r = await call(ctx, "propor_lembretes", input);
  if (r.error) return { text: r.error, actions: [] };
  const names = kinds.map(([, , label]) => label).join(", ");
  return {
    text: `${off ? "Posso desligar" : "Posso ligar"} o lembrete de **${names}**. Confirme abaixo. Os lembretes chegam como notificação nos aparelhos em que você ativou as notificações ([Ajustes › Notificações](/ajustes#notificacoes)).`,
    actions: r.action ? [r.action] : [],
  };
}

function help(ctx: ToolContext): string {
  return [
    `Oi, ${ctx.userName.split(" ")[0]}! Posso responder com base nos seus dados do app. Experimente:`,
    "",
    "- O que posso comer agora?",
    "- O que posso preparar com os ingredientes disponíveis?",
    "- Qual é meu treino de hoje?",
    "- Quais são meus compromissos?",
    "- Como posso organizar meu dia?",
    "- Como foi minha evolução nesta semana?",
    "- Criar tarefa fazer compras amanhã às 18h",
    "- Marcar dentista dia 15/12 às 14h",
    "- Como faço prancha?",
    "- Monte uma ficha de treino para mim",
    "- Quero treinar segunda, quarta e sexta às 7h",
    "- Ligue o lembrete de água a cada 90 minutos",
    "- Lembre que eu prefiro treinar de manhã",
  ].join("\n");
}

export async function runLocalTurn(ctx: ToolContext, message: string): Promise<{ text: string; actions: AssistantActionView[] }> {
  const original = message.normalize("NFC").trim();
  const n = normalizeMessage(original);

  // Lembrança sem data nem horário ("lembre que eu prefiro treinar de manhã"); com data, vira tarefa.
  const memory = MEMORY_PREFIX.exec(n);
  if (memory && !findDate(n, ctx.today) && !findTime(n)) return remember(ctx, original, memory[0].length);
  if (/\b(o que|oque)\s+(voce\s+)?(lembra|sabe|guardou|memorizou)\b.*\b(mim|eu)\b|\b(suas|tuas) lembrancas\b|\bsua memoria\b/.test(n)) return { text: memoriesText(ctx), actions: [] };
  if (REMINDER_REQUEST.test(n)) {
    const out = await proposeReminders(ctx, n);
    if (out) return out;
  }
  if (ROUTINE_REQUEST.test(n) && !/\b(ficha|fichas)\b/.test(n)) {
    const out = await proposeRoutine(ctx, n);
    if (out) return out;
  }
  if (PLAN_REQUEST.test(n)) return proposePlan(ctx);
  const explained = await explainExercise(ctx, n);
  if (explained) return { text: explained, actions: [] };

  const wantsCreate = /\b(cri(e|ar|a)|adicion(e|ar|a)|anot(e|ar|a)|coloc(e|ar|a)|agend(e|ar|a)|marc(e|ar|a)|bot(e|ar|a))\b/.test(n);
  if (/\btarefa\b|\blembrete\b|\blembr(e|ar|a)(-me)? (de|que)\b/.test(n) && (wantsCreate || /^(me )?lembr|^lembrete|^tarefa\s*:/.test(n))) {
    return createTask(ctx, original, n);
  }
  if (wantsCreate && /\b(descanso|folga)\b/.test(n)) return createRest(ctx, n);
  if (wantsCreate && /\b(compromisso|evento|consulta|dentista|medic\w*|aula|reuniao|prova|exame|aniversario|viagem)\b/.test(n)) {
    return createEvent(ctx, original, n);
  }

  let text: string;
  if (has(n, /\bingrediente|\b(o que|oque)\s+(posso|da pra|da para|consigo)\s+(fazer|preparar|cozinhar)\b|\bcom o que tenho\b|\b(tenho|sobrou|sobraram)\s+\w+.*(,|\se\s)/)) text = await fromIngredients(ctx, original, n);
  else if (has(n, /\b(comer|fome|refeic|lanche|cafe da manha|almoc|jant|ceia|pre[- ]?treino|pos[- ]?treino|comida|receita|cardapio)\w*/)) text = await suggestMeal(ctx, n);
  else if (has(n, /\b(organiz|planej|monte|montar)\w*\b.*\b(dia|rotina|tarde|manha|hoje)\b|\bmeu dia\b/)) text = await organizeDay(ctx);
  else if (has(n, /\b(treino|treinar|academia|ficha|exercicio|musculacao)\w*/)) text = await workout(ctx, n);
  else if (has(n, /\b(compromisso|agenda|programacao|calendario|o que tenho)\w*/)) text = await agenda(ctx, n);
  else if (has(n, /\b(evolucao|evolui|progresso|resumo|relatorio|como foi)\w*/) || (/\bsemana\b/.test(n) && /\bminha\b/.test(n))) text = await weekly(ctx);
  else if (has(n, /\b(sono|dormi|dormir|cansad|exaust|recupera|prontidao|agua|hidrat|dor|dores|descanso|machuc)\w*/)) text = await recovery(ctx, n);
  else if (has(n, /\b(tarefas|pendencia|pendente|afazer)\w*/)) text = await tasksIntent(ctx);
  else if (has(n, /\b(meta|metas|recorde|marca|constancia|sequencia)\w*/)) text = await progress(ctx);
  else text = help(ctx);
  return { text, actions: [] };
}
