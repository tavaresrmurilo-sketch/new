/**
 * Erros de digitação comuns no endereço de e-mail (gmail.con, hotmial.com, gmail sem ".com"). O
 * acesso é por código enviado ao e-mail: um endereço errado significa um código que nunca chega. É
 * só uma pergunta — quem confirma o que digitou segue em frente.
 */

const KNOWN = [
  "gmail.com",
  "hotmail.com",
  "hotmail.com.br",
  "outlook.com",
  "outlook.com.br",
  "yahoo.com.br",
  "yahoo.com",
  "icloud.com",
  "live.com",
  "uol.com.br",
  "bol.com.br",
  "terra.com.br",
  "ig.com.br",
  "globo.com",
  "proton.me",
  "protonmail.com",
].map((domain) => {
  const dot = domain.indexOf(".");
  return { domain, name: domain.slice(0, dot), end: domain.slice(dot + 1) };
});

/** Endereços de verdade que se parecem com os de cima: não são erro de digitação. */
const REAL = new Set(["mail.com", "ymail.com", "email.com", "googlemail.com", "live.com.br"]);

/** O ".br" que sobra ou falta. */
const SWAP: Record<string, string> = {
  "gmail.com.br": "gmail.com",
  "icloud.com.br": "icloud.com",
  "globo.com.br": "globo.com",
  "uol.com": "uol.com.br",
  "bol.com": "bol.com.br",
  "terra.com": "terra.com.br",
  "ig.com": "ig.com.br",
};

/** Letras a trocar, tirar, pôr ou inverter para ir de uma palavra à outra. */
function distance(a: string, b: string): number {
  const rows: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = best;
    }
  }
  return rows[a.length]![b.length]!;
}

/** Endereço provável quando o digitado parece ter um erro; null quando está tudo bem. */
export function suggestEmail(raw: string): string | null {
  const email = raw.trim();
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const user = email.slice(0, at);
  const domain = email
    .slice(at + 1)
    .toLowerCase()
    .replace(/\.+$/, "");
  if (!domain || REAL.has(domain) || KNOWN.some((k) => k.domain === domain)) return null;
  if (SWAP[domain]) return `${user}@${SWAP[domain]}`;

  const dot = domain.indexOf(".");
  const name = dot < 0 ? domain : domain.slice(0, dot);
  const end = dot < 0 ? null : domain.slice(dot + 1);
  let best: { domain: string; far: number } | null = null;
  for (const known of KNOWN) {
    const inName = distance(known.name, name);
    // Uma letra errada no nome, e só em nomes longos: "sol.com.br" não é "uol.com.br".
    if (inName > (known.name.length >= 5 ? 1 : 0)) continue;
    // Sem ponto ("fulano@gmail"), falta o fim inteiro; com ponto, só vale um fim parecido.
    const inEnd = end === null ? 0 : distance(known.end, end);
    if (inEnd > (inName === 0 ? 2 : 1)) continue;
    const far = inName + inEnd;
    if (!best || far < best.far) best = { domain: known.domain, far };
  }
  return best ? `${user}@${best.domain}` : null;
}
