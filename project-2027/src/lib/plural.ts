import { decimalText } from "@/lib/number";

/** "1 dia", "2 dias": o número já formatado em português, com a palavra certa. */
export const plural = (n: number, one: string, many: string) => `${decimalText(n, 0)} ${n === 1 ? one : many}`;
