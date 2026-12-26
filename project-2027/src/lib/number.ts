const byDigits = new Map<number, Intl.NumberFormat>();

/**
 * Número como se escreve no Brasil, com no máximo `maxDigits` casas: 1234.5 → "1.234,5". É o mesmo texto de
 * `toLocaleString("pt-BR", { maximumFractionDigits })`, que monta um formatador novo a cada chamada; aqui, um por
 * quantidade de casas serve a tela inteira (as de evolução escrevem centenas de números).
 */
export function decimalText(value: number, maxDigits: number): string {
  let format = byDigits.get(maxDigits);
  if (!format) {
    format = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: maxDigits });
    byDigits.set(maxDigits, format);
  }
  return format.format(value);
}
