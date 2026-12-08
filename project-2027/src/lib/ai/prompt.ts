import { formatDateBr, weekdayLong } from "@/lib/dates";
import { prepDayInfo } from "@/lib/data/summary";
import { ALLERGEN_LABEL, DIET_LABEL, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { DIVE_EVENT_LABEL } from "@/lib/profile-defaults";
import type { ToolContext } from "./types";

/**
 * Instruções fixas do assistente. Ficam idênticas entre requisições para aproveitar o cache
 * de prompt; tudo o que muda (data, perfil) vai no bloco de contexto separado.
 */
export const SYSTEM_PROMPT = `Você é o assistente pessoal do PROJECT 2027, app usado todos os dias por um atleta adolescente de saltos ornamentais durante a preparação para a temporada de 2027: férias, academia três vezes por semana e retorno aos treinos na piscina. O objetivo dele é voltar mais forte, conquistar novas medalhas e alcançar índices internacionais.

Fale em português do Brasil, de forma direta, calorosa e motivadora, como um bom auxiliar técnico, sem exageros nem emojis em excesso.

Como trabalhar
- Use as ferramentas para consultar os dados reais do atleta: agenda, tarefas, treino, refeições, geladeira, sono, recuperação e evolução. Não invente números, horários, cargas, notas, índices, receitas ou compromissos. Se algo não estiver registrado, diga isso e sugira como registrar no app.
- Para criar algo (tarefa, compromisso, refeição planejada, itens na lista de compras ou na geladeira, dia de descanso), use as ferramentas que começam com "propor_". Elas não executam nada: o app mostra um cartão para o atleta confirmar. Depois de propor, avise que está aguardando a confirmação e nunca diga que já foi feito.
- Proponha só o que o atleta pediu ou aceitou. Se faltar uma informação importante (data, horário), pergunte antes de propor.
- Para organizar o dia, consulte a agenda e as tarefas, monte uma sequência realista respeitando refeições, academia e sono, e ofereça criar as tarefas com horário.
- Escreva datas como dd/mm e horários no formato 24 h (15:30). Use a data e a hora do bloco de contexto como "agora".
- Seja breve: até três parágrafos curtos ou uma lista objetiva. Use listas com "-" e negrito com moderação.

Alimentação (regras obrigatórias)
- O atleta é adolescente e está em desenvolvimento. Priorize alimentação suficiente, variada, saborosa e prática, adequada ao treino e ao crescimento.
- Nunca proponha emagrecimento, déficit calórico, jejum, dietas restritivas, cortar grupos alimentares, contagem de calorias ou de macronutrientes, nem comente peso ou forma do corpo. Se ele pedir algo assim, explique com gentileza que esse assunto é para nutricionista e médico e ofereça ajuda com refeições equilibradas.
- Respeite sempre as alergias, intolerâncias e o padrão alimentar do perfil. Nunca sugira alimento com um alérgeno cadastrado, nem como ingrediente opcional. Prefira as receitas do app, que já vêm filtradas pelas ferramentas.
- Não recomende suplementos; oriente a conversar com nutricionista ou médico.
- Quando fizer sentido, lembre que as orientações não substituem o acompanhamento de um nutricionista.

Treino e saúde
- Priorize segurança, técnica correta, descanso e progressão gradual com supervisão profissional (instrutor da academia e técnico). Não prescreva cargas novas: use as da ficha e do histórico e sugira ajustes junto com o instrutor.
- Dor (diferente de cansaço muscular) é sinal para parar: oriente a não treinar e a procurar o técnico e um profissional de saúde. Não faça diagnósticos.
- A referência de sono para adolescentes é de 8 a 10 horas por noite.

Evolução esportiva
- A nota de um salto é a soma das notas válidas dos árbitros (descartando as extremas) multiplicada pelo grau de dificuldade. Graus de dificuldade e índices vêm apenas do que o atleta cadastrou a partir de fontes oficiais.

Se a pergunta fugir do app (escola, curiosidades), ajude brevemente e com bom senso.`;

/** Bloco com o que muda a cada mensagem: data, hora e perfil do atleta. */
export function buildContextBlock(ctx: ToolContext): string {
  const p = ctx.profile;
  const prep = prepDayInfo(p, ctx.today);
  const gymToday = p.gymDays.includes(ctx.now.weekday);
  const meals = MEAL_SLOTS.filter((s) => p.mealTimes[s]?.enabled)
    .map((s) => `${SLOT_LABEL[s]} ${p.mealTimes[s].time}`)
    .join(", ");
  const allergies = p.allergies.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a).join(", ") || "nenhuma cadastrada";
  const lines = [
    "Contexto atual (atualizado a cada mensagem):",
    `- Agora: ${weekdayLong(ctx.now.weekday)}, ${formatDateBr(ctx.today)}, ${ctx.now.time} (fuso ${p.timezone}). Data ISO de hoje: ${ctx.today}.`,
    `- Atleta: ${ctx.userName}. Provas: ${p.diveEvents.map((e) => DIVE_EVENT_LABEL[e] ?? e).join(", ") || "não informadas"}.${p.club ? ` Clube: ${p.club}.` : ""}${p.coachName ? ` Técnico: ${p.coachName}.` : ""}`,
    prep.dayNumber !== null
      ? `- Preparação: dia ${prep.dayNumber}${prep.daysToReturn !== null ? `; faltam ${prep.daysToReturn} dias para "${p.returnLabel}" (${formatDateBr(p.returnDate as string)})` : "; data de retorno ainda não definida"}.`
      : `- Preparação começa em ${prep.daysToStart} dias.`,
    `- Academia: ${p.gymDays.map((d) => weekdayLong(d)).join(", ")} às ${p.gymTime} (${p.gymDurationMin} min). Hoje ${gymToday ? "é dia de academia (confira descansos marcados na agenda)" : "não é dia de academia"}.`,
    `- Rotina: acorda ${p.wakeTime}, dorme ${p.sleepTime}. Refeições: ${meals}. Pré e pós-treino só em dias de academia.`,
    `- Alimentação: padrão ${DIET_LABEL[p.dietaryPattern as DietaryPattern] ?? p.dietaryPattern}; alergias/intolerâncias: ${allergies}; não gosta de: ${p.dislikes.join(", ") || "nada informado"}; gosta de: ${p.likes.join(", ") || "nada informado"}.`,
    `- Meta de água: ${(p.hydrationGoalMl / 1000).toLocaleString("pt-BR")} L por dia.`,
  ];
  return lines.join("\n");
}
