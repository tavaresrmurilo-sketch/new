import { diffDays, isValidDate } from "@/lib/dates";
import { ageOn } from "@/lib/profile-options";

/**
 * Data de nascimento digitada (dd/mm/aaaa). No celular, o calendário do sistema abre no mês atual e
 * obriga a voltar décadas; digitar oito números é mais rápido e mostra a data do jeito que se lê aqui.
 */

/**
 * Formata enquanto a pessoa digita. Também entende a data que o navegador preenche sozinho
 * (aaaa-mm-dd), a que vier colada (15.06.1990) e quem digita as barras (5/8/1990 → 05/08/1990).
 */
export function typeBirthDate(raw: string): string {
  const iso = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const size = [2, 2, 4];
  const parts = ["", "", ""];
  let at = 0;
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      if (parts[at]!.length === size[at]) {
        if (at === 2) break;
        at += 1;
      }
      parts[at] += ch;
    } else if (at < 2 && parts[at] !== "") {
      parts[at] = parts[at]!.padStart(2, "0");
      at += 1;
    }
  }
  return parts.slice(0, at + 1).join("/");
}

/** dd/mm/aaaa → aaaa-mm-dd, ou null enquanto a data não estiver completa ou não existir. */
export function birthDateFrom(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return isValidDate(iso) ? iso : null;
}

/** aaaa-mm-dd → dd/mm/aaaa (vazio se não for uma data). */
export function birthDateText(iso: string | null | undefined): string {
  return iso && isValidDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "";
}

export type BirthDateRead = { iso: string | null; age: number | null; problem: string | null };

/** O que a data digitada quer dizer hoje: a idade, ou o que precisa ser conferido. */
export function readBirthDate(text: string, today: string): BirthDateRead {
  const none = { iso: null, age: null };
  if (!text.trim()) return { ...none, problem: null };
  if (text.length < 10) return { ...none, problem: "Complete a data: dia, mês e ano com 4 números." };
  const iso = birthDateFrom(text);
  if (!iso) return { ...none, problem: "Essa data não existe. Confira o dia e o mês." };
  if (today && iso > today) return { ...none, problem: "Essa data ainda não chegou. Confira o ano." };
  if (today && diffDays(iso, today) > 120 * 366) return { ...none, problem: "Confira o ano de nascimento." };
  return { iso, age: today ? ageOn(iso, today) : null, problem: null };
}
