/**
 * Apelidos do ranking: sorteados pelo app, nunca escritos pela pessoa. Sem texto livre não há como
 * expor o próprio nome por engano, ofender alguém ou passar contato a desconhecidos.
 */

const NAMES = [
  "Andorinha", "Araucária", "Arara", "Beija-flor", "Bem-te-vi", "Bromélia", "Bússola", "Canário", "Cerejeira", "Colibri",
  "Cometa", "Cristal", "Curió", "Estrela", "Falcão", "Farol", "Girassol", "Golfinho", "Horizonte", "Ipê",
  "Jacarandá", "Jatobá", "Lince", "Lobo-guará", "Mandacaru", "Onça", "Orquídea", "Palmeira", "Pau-brasil", "Sabiá",
  "Samaúma", "Sempre-viva", "Tucano", "Vaga-lume", "Vitória-régia",
] as const;

const PLACES = [
  "da Serra", "do Vale", "da Mata", "do Rio", "da Praia", "do Cerrado", "da Manhã", "do Sul", "do Norte", "da Ilha",
  "do Lago", "da Montanha", "do Sertão", "da Lagoa", "do Pantanal", "da Colina", "do Litoral", "da Campina", "do Planalto", "da Aurora",
] as const;

export const NICKNAME_COMBINATIONS = NAMES.length * PLACES.length * 90;

/** Ex.: "Tucano da Serra 42". `pick(n)` devolve um inteiro de 0 a n − 1. */
export function drawNickname(pick: (n: number) => number): string {
  return `${NAMES[pick(NAMES.length)]} ${PLACES[pick(PLACES.length)]} ${10 + pick(90)}`;
}

/** Só aceita o que o sorteio pode produzir (o banco e as telas nunca recebem outro texto). */
export function isDrawnNickname(value: string): boolean {
  const m = /^(\S+) (d[ao] \S+) (\d{2})$/.exec(value);
  return Boolean(m && (NAMES as readonly string[]).includes(m[1]!) && (PLACES as readonly string[]).includes(m[2]!) && Number(m[3]) >= 10);
}
