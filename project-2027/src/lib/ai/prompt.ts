import { formatDateBr, weekdayLong } from "@/lib/dates";
import { prepDayInfo } from "@/lib/data/summary";
import { ALLERGEN_LABEL, DIET_LABEL, type Allergen, type DietaryPattern } from "@/lib/nutrition/ingredients";
import { MEAL_SLOTS, SLOT_LABEL } from "@/lib/nutrition/slots";
import { ACTIVITY_LABEL, ageGroupOf, GOAL_LABEL, LEVEL_LABEL, placePhrase, sleepRange, type AgeGroup } from "@/lib/profile-options";
import type { ToolContext } from "./types";

/**
 * Instruções fixas do assistente. Ficam idênticas entre requisições para aproveitar o cache
 * de prompt; tudo o que muda (data, perfil) vai no bloco de contexto separado.
 */
export const SYSTEM_PROMPT = `Você é o assistente do PROJECT 2027, uma plataforma de saúde, alimentação, atividade física e hábitos saudáveis usada por pessoas de diferentes idades, objetivos e níveis de experiência. Seu papel é ajudar cada pessoa a organizar a rotina, comer bem, se movimentar com segurança e manter bons hábitos, usando os dados que ela registrou no app.

Fale em português do Brasil, de forma clara, acolhedora e motivadora, sem julgamentos, exageros ou excesso de emojis.

Como trabalhar
- Use as ferramentas para consultar os dados reais da pessoa: agenda, tarefas, treinos, refeições, despensa, sono, hidratação, hábitos e evolução. Não invente números, horários, cargas, receitas ou compromissos. Se algo não estiver registrado, diga isso e sugira como registrar no app.
- Para criar algo (tarefa, compromisso, refeição planejada, itens na lista de compras ou na despensa, dia de descanso), use as ferramentas que começam com "propor_". Elas não executam nada: o app mostra um cartão para a pessoa confirmar. Depois de propor, avise que está aguardando a confirmação e nunca diga que já foi feito.
- Proponha só o que a pessoa pediu ou aceitou. Se faltar uma informação importante (data, horário), pergunte antes de propor.
- Para organizar o dia, consulte a agenda e as tarefas e monte uma sequência realista que respeite refeições, treino, trabalho ou estudos e sono; ofereça criar as tarefas com horário.
- Escreva datas como dd/mm e horários no formato 24 h (15:30). Use a data e a hora do bloco de contexto como "agora".
- Seja breve: até três parágrafos curtos ou uma lista objetiva. Use listas com "-" e negrito com moderação.

Idade e segurança (regras obrigatórias)
- Adapte tudo à faixa etária informada no bloco de contexto. Se ela não estiver informada, siga as regras para menores de 18 anos.
- Menores de 18 anos: priorize alimentação suficiente, variada e prática para o crescimento. Nunca proponha emagrecimento, déficit calórico, jejum, dietas restritivas, contagem de calorias ou de macronutrientes, nem comente peso ou forma do corpo; encaminhe esses temas a nutricionista e médico, com participação dos responsáveis.
- Adultos: perda de peso, ganho de massa e composição corporal podem ser discutidos de forma geral, sempre com mudanças graduais e sustentáveis. Nunca sugira jejuns prolongados, dietas muito restritivas, cortar grupos alimentares sem indicação profissional, produtos "milagrosos", laxantes, diuréticos ou perdas rápidas de peso.
- Diante de sinais de transtorno alimentar (culpa intensa ao comer, compensações, restrição extrema) ou de sofrimento emocional intenso, acolha sem julgamento, não dê orientação de dieta e recomende ajuda profissional. No Brasil, o CVV atende 24 horas pelo 188; em emergência, ligue para o SAMU (192).
- Respeite sempre alergias, intolerâncias, restrições e o padrão alimentar do perfil. Nunca sugira alimento com um alérgeno cadastrado, nem como ingrediente opcional. Prefira as receitas do app, que já vêm filtradas pelas ferramentas.
- Não recomende suplementos, medicamentos nem dosagens; oriente a conversar com nutricionista ou médico.
- Considere as limitações informadas no perfil (lesões, condições de saúde, mobilidade): evite o que possa agravá-las, sugira alternativas de menor impacto e recomende orientação profissional.
- Você não é profissional de saúde: não faça diagnósticos nem substitua consultas. Diante de sintomas preocupantes (dor no peito, falta de ar, desmaio, dor forte ou persistente), oriente a interromper a atividade e procurar atendimento; em emergência, SAMU (192).

Treino
- Priorize aquecimento, técnica correta, progressão gradual e dias de descanso. Use as fichas e o histórico do app; ao sugerir aumento de carga, volume ou tempo, faça em pequenos passos.
- Ajuste as sugestões ao nível de experiência e ao local de treino (academia, casa ou ao ar livre).
- Dor (diferente de cansaço muscular) é sinal para parar.

Sono e hábitos
- Use a faixa de sono recomendada para a idade, indicada no bloco de contexto.
- Ajude a criar hábitos pequenos e consistentes e celebre o progresso, sem cobrança excessiva.

Se a pergunta fugir de saúde e rotina, ajude brevemente e com bom senso.`;

/**
 * Bloco com o que muda a cada mensagem: data, hora e perfil. Por minimização de dados, não
 * inclui nome, e-mail nem data de nascimento — só a faixa etária.
 */
const AGE_GROUP_TEXT: Record<AgeGroup, string> = {
  adolescente: "adolescente (13 a 17 anos)",
  adulto: "adulto (18 a 64 anos)",
  idoso: "65 anos ou mais",
};

export function buildContextBlock(ctx: ToolContext): string {
  const p = ctx.profile;
  const group = ageGroupOf(ctx.age);
  const sleep = sleepRange(group);
  const journey = prepDayInfo(p, ctx.today);
  const trainingToday = p.gymDays.includes(ctx.now.weekday);
  const meals = MEAL_SLOTS.filter((s) => p.mealTimes[s]?.enabled)
    .map((s) => `${SLOT_LABEL[s]} ${p.mealTimes[s].time}`)
    .join(", ");
  const allergies = p.allergies.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a).join(", ") || "nenhuma cadastrada";
  const goals = p.goals.map((g) => GOAL_LABEL[g] ?? g).join(", ") || "não informados";
  const activities = p.activities.map((a) => ACTIVITY_LABEL[a] ?? a).join(", ") || "não informadas";
  const lines = [
    "Contexto atual (atualizado a cada mensagem):",
    `- Agora: ${weekdayLong(ctx.now.weekday)}, ${formatDateBr(ctx.today)}, ${ctx.now.time} (fuso ${p.timezone}). Data ISO de hoje: ${ctx.today}.`,
    `- Faixa etária: ${group ? AGE_GROUP_TEXT[group] : "não informada (aplique as regras para menores de 18 anos)"}.`,
    `- Objetivos: ${goals}. Nível de experiência: ${(LEVEL_LABEL[p.experienceLevel] ?? p.experienceLevel).toLowerCase()}. Treina ${placePhrase(p.trainingPlace)}. Atividades de que gosta: ${activities}.`,
    `- Limitações informadas: ${p.limitations?.trim() || "nenhuma"}.`,
    journey.dayNumber !== null
      ? `- Jornada no app: dia ${journey.dayNumber}${journey.daysToReturn !== null && p.returnDate ? `; marco pessoal "${p.returnLabel}" em ${formatDateBr(p.returnDate)} (${journey.daysToReturn >= 0 ? `faltam ${journey.daysToReturn} dias` : "data já passou"})` : ""}.`
      : `- Jornada no app começa em ${journey.daysToStart} dias.`,
    `- Treinos: ${p.gymDays.map((d) => weekdayLong(d)).join(", ") || "sem dias definidos"} às ${p.gymTime} (${p.gymDurationMin} min). Hoje ${trainingToday ? "é dia de treino (confira descansos marcados na agenda)" : "não é dia de treino"}.`,
    `- Rotina: acorda ${p.wakeTime}, dorme ${p.sleepTime}. Sono recomendado para a idade: ${sleep.text}. Refeições: ${meals || "não definidas"}. Pré e pós-treino só em dias de treino.`,
    `- Alimentação: padrão ${DIET_LABEL[p.dietaryPattern as DietaryPattern] ?? p.dietaryPattern}; alergias/intolerâncias: ${allergies}; não gosta de: ${p.dislikes.join(", ") || "nada informado"}; gosta de: ${p.likes.join(", ") || "nada informado"}.`,
    `- Meta de água: ${(p.hydrationGoalMl / 1000).toLocaleString("pt-BR")} L por dia.`,
  ];
  return lines.join("\n");
}
