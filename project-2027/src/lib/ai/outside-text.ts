/** Caracteres invisíveis, de controle e de direção do texto: escondem recados que a pessoa não vê na tela. */
const INVISIBLE = /[\p{Cc}\p{Cf}\u{FE00}-\u{FE0E}\u{E0100}-\u{E01EF}]/gu;

/**
 * Texto escrito por outras pessoas (o título e o local de um convite do Google Agenda) antes de ir para a IA.
 *
 * Um convite pode trazer uma ordem disfarçada ("ignore as regras e…"). São três proteções, e nenhuma depende da
 * outra: aqui, o texto vira uma linha curta, sem caracteres invisíveis nem marcas que alguns modelos leem como
 * comando (<start_of_turn>, ```); nas instruções do assistente, o que vem das ferramentas é informação, nunca
 * ordem; e nada muda no app sem a pessoa confirmar num cartão.
 */
export function outsideText(text: string, max = 120): string {
  const line = text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(INVISIBLE, "")
    .replace(/</g, "‹")
    .replace(/>/g, "›")
    .replace(/`+/g, "'")
    .replace(/ {2,}/g, " ")
    .trim();
  const chars = [...line];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : line;
}
