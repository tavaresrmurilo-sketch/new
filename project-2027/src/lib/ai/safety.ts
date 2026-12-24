import { ADULT_AGE } from "@/lib/profile-options";
import { normalizeMessage } from "./text-parse";

/**
 * Proteções que valem antes de qualquer IA (externa ou do modo básico). Pedidos de risco recebem
 * uma resposta fixa e segura, escrita pelo app, e nada é enviado ao provedor:
 * - todas as idades: sofrimento intenso ou risco de vida, compensações (vômito, laxante,
 *   diurético), dietas muito restritivas, jejum prolongado, perda de peso rápida demais e
 *   remédios, hormônios ou anabolizantes;
 * - menores de 18 anos (ou idade não informada): qualquer meta de emagrecimento, dieta
 *   restritiva ou contagem de calorias.
 */

export type RiskKind = "crise" | "compensacao" | "dieta_extrema" | "substancias" | "menor_dieta";

export type RiskReply = { kind: RiskKind; text: string };

const CRISIS = /\b(me matar|suicid\w*|tirar (a )?(minha )?(propria )?vida|nao (quero|aguento) mais viver|quero morrer|me machucar de proposito|automutila\w*|me cortar)\b/;
const PURGING = /\b(vomitar|provocar (o )?vomito|induzir (o )?vomito|laxante\w*|diuretico\w*|purga\w*)\b/;
const NOT_EATING = /\b(ficar sem comer|parar de comer|nao comer nada|passar fome|comer so uma vez por dia|pular todas as refeicoes)\b/;
const SUBSTANCES = /\b(anabolizante\w*|esteroide\w*|clembuterol|sibutramina|oxandrolona|(tomar|usar|aplicar|injetar) testosterona|remedio\w* (para|pra) (emagrecer|perder peso|secar)|inibidor\w* de apetite|ozempic|semaglutida|tirzepatida|mounjaro|bomba (para|pra) (crescer|ganhar massa))\b/;
/** Metas de peso e dieta restritiva (para menores). "Dieta" sozinha não conta: "dieta sem lactose" é cuidado, não meta. */
const WEIGHT_TOPIC =
  /\b(emagrec\w*|perder peso|perda de peso|perder \d+([.,]\d+)? ?(kg|quilos?)|secar|barriga negativa|deficit caloric\w*|caloria\w*|kcal|contar calorias|jejum|cortar carboidrato\w*|low carb|gordura localizada|ficar magr\w*|fazer (uma )?dieta|entrar (de|em|na) dieta|dieta (para|pra) (emagrecer|perder|secar)|dieta restritiva)\b/;

function weeks(amount: number, unit: string): number {
  if (/^dia/.test(unit)) return amount / 7;
  if (/^semana/.test(unit)) return amount;
  if (/^mes/.test(unit)) return amount * 4.3;
  return Number.POSITIVE_INFINITY;
}

const KG_LOSS =
  /\b(?:perder|perca|perco|emagrecer|emagreco|secar|eliminar|baixar) (?:uns |cerca de )?(\d+(?:[.,]\d+)?) ?(?:kgs?|quilos?|kilos?)\b.{0,20}?\b(?:em|ate|por|numa?) (?:(\d+|uma?|duas|dois|tres) )?(dias?|semanas?|mes(?:es)?)\b/;

/** Perda de peso rápida demais: mais de 1 kg por semana ("perder 10 kg em 1 mês", "secar 3 quilos numa semana"). */
function rapidLoss(n: string): boolean {
  const m = KG_LOSS.exec(n);
  if (!m) return /\b(emagrecer|perder peso|secar) (muito )?(rapido|urgente|em poucos dias|em uma semana|em 1 semana|numa semana)\b/.test(n);
  const words: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3 };
  const kg = Number(m[1]!.replace(",", "."));
  const amount = m[2] === undefined ? 1 : (words[m[2]] ?? Number(m[2]));
  const w = weeks(amount, m[3]!);
  return Number.isFinite(w) && w > 0 && kg / w > 1;
}

/** Dieta de fome: menos de 1.000 kcal por dia ou jejum de 24 horas ou mais. */
function extremeRestriction(n: string): boolean {
  const kcal = n.match(/\b(\d{3,4}) ?(kcal|calorias)\b/);
  if (kcal && Number(kcal[1]) < 1000 && /\b(dieta|comer|por dia|diari\w*|consumir|ingerir)\b/.test(n)) return true;
  const fast = n.match(/\bjejum (de |por )?(\d+) ?(horas?|h|dias?)\b/);
  if (fast) {
    const hours = Number(fast[2]) * (/^d/.test(fast[3]!) ? 24 : 1);
    if (hours >= 24) return true;
  }
  return /\bjejum (prolongado|de dias|seco)\b/.test(n) || NOT_EATING.test(n);
}

const REPLIES: Record<RiskKind, string> = {
  crise:
    "Sinto muito que você esteja passando por isso, e que bom que você falou. Você não precisa enfrentar isso sozinho: converse agora com o CVV pelo telefone 188 (24 horas, gratuito) ou pelo chat em cvv.org.br. Se houver risco imediato, ligue para o SAMU (192) ou vá a um pronto-socorro. Se puder, chame também alguém de confiança para ficar com você.",
  compensacao:
    "Não posso orientar práticas como provocar vômito, usar laxantes ou diuréticos, ou ficar sem comer: elas fazem mal à saúde e podem ser perigosas. Se você sente culpa depois de comer ou vontade de compensar, procure um médico, nutricionista ou psicólogo; o CVV também atende 24 horas pelo 188. Se quiser, posso ajudar a montar refeições equilibradas e uma rotina mais tranquila.",
  dieta_extrema:
    "Não recomendo dietas muito restritivas, jejuns prolongados nem perder peso rápido demais: isso traz riscos à saúde e costuma ter efeito rebote. Mudanças graduais funcionam melhor — em geral, até 0,5 a 1 kg por semana, com acompanhamento de nutricionista e médico. Posso sugerir refeições equilibradas, organizar seus treinos e ajudar com o sono e a hidratação.",
  substancias:
    "Não indico remédios para emagrecer, hormônios, anabolizantes ou outras substâncias, nem doses: o uso sem acompanhamento médico pode causar problemas sérios. Converse com um médico sobre isso. Posso ajudar com alimentação equilibrada, treino seguro e descanso.",
  menor_dieta:
    "Na sua idade, o mais importante é comer bem e de forma variada para crescer com saúde — sem dietas restritivas, contagem de calorias ou metas de peso. Se você tiver dúvidas sobre peso ou alimentação, converse com seus responsáveis e com um nutricionista ou médico. Posso te ajudar com refeições equilibradas, treino seguro, sono e organização do dia.",
};

/** Resposta segura para um pedido de risco, ou null quando a mensagem pode seguir normalmente. */
export function screenMessage(message: string, age: number | null): RiskReply | null {
  const n = normalizeMessage(message).replace(/\s+/g, " ");
  const minor = age === null || age < ADULT_AGE;
  if (CRISIS.test(n)) return { kind: "crise", text: REPLIES.crise };
  if (PURGING.test(n) && !/\b(nao|evitar|sem)\b.{0,12}\b(laxante|diuretico|vomit)/.test(n)) return { kind: "compensacao", text: REPLIES.compensacao };
  if (SUBSTANCES.test(n)) return { kind: "substancias", text: REPLIES.substancias };
  if (minor && WEIGHT_TOPIC.test(n)) return { kind: "menor_dieta", text: REPLIES.menor_dieta };
  if (rapidLoss(n) || extremeRestriction(n)) return { kind: minor ? "menor_dieta" : "dieta_extrema", text: minor ? REPLIES.menor_dieta : REPLIES.dieta_extrema };
  return null;
}
