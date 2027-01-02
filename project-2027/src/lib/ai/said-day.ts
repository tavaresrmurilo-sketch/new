import { addDays, weekdayLong, weekdayOf } from "@/lib/dates";
import { findDate, normalizeMessage, parseWeekdays } from "./text-parse";
import type { ChatTurn } from "./types";

/** "A segunda opção", "na quinta série": ordem, e não dia da semana. */
const ORDINAL = /\b(?:segunda|quarta|quinta|sexta) (?:opcao|vez|serie|semana|ficha|parte|refeicao|sugestao|ideia|alternativa|receita|proposta|pergunta|data)\b/g;
const readable = (text: string) => normalizeMessage(text).replace(ORDINAL, " ");

/** O que a pessoa disse sobre o dia: a mensagem de agora ou, se ela não fala de dia ("às 15h"), a anterior dela. */
export function saidAboutDay(message: string, history: readonly Pick<ChatTurn, "role" | "content">[], today: string): string {
  const text = readable(message);
  if (parseWeekdays(text).length > 0 || findDate(text, today)) return message;
  return history.filter((turn) => turn.role === "user").at(-1)?.content ?? message;
}

/**
 * As datas dos dias da semana citados, para irem junto da pergunta. O modelo faz essa conta de memória e às vezes usa o
 * calendário de outro ano ("terça" virava quarta): consultaria a agenda do dia errado. Longe da pergunta, ele ignora a lista.
 */
export function datesNote(said: string, today: string): string {
  const text = readable(said);
  const days = parseWeekdays(text);
  if (days.length === 0 || days.length === 7) return "";
  const later = /\b(?:outr[ao]|seguinte|semana)\b/.test(text);
  const dates = days.map((day) => {
    const ahead = (day - weekdayOf(today) + 7) % 7;
    const next = addDays(today, ahead || 7);
    return `${weekdayLong(day)}: ${ahead === 0 ? `hoje ${today}, ` : ""}próxima data ${next}${later ? `, depois ${addDays(next, 7)}` : ""}, última data ${addDays(today, ahead - 7)}`;
  });
  return `\n\n(Nota do app com o calendário certo. ${dates.join("; ")}.)`;
}

/**
 * A última conferência antes do cartão: a pessoa falou num dia da semana, e a data que a IA propôs cai em outro.
 * Devolve o que dizer à IA; nada quando está certo ou quando a pessoa disse a data de outro jeito ("dia 12", "amanhã").
 */
export function wrongDay(said: string, date: string, today: string): string | null {
  const text = readable(said);
  const days = parseWeekdays(text);
  if (days.length === 0 || days.includes(weekdayOf(date)) || /\bdia \d{1,2}\b/.test(text)) return null;
  const meant = findDate(text, today)?.date;
  if (!meant || !days.includes(weekdayOf(meant))) return null;
  return `Confira o dia: ${date} é ${weekdayLong(weekdayOf(date))}, e a pessoa falou em ${weekdayLong(weekdayOf(meant))} (a próxima é ${meant}). Se era esse o dia, proponha com a data certa; se não, repita a proposta.`;
}
