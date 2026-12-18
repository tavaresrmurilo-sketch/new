/**
 * Minimização de dados no que vai para a IA externa. Contatos e documentos escritos pela pessoa
 * (e-mail, telefone, CPF, CNPJ, cartão, CEP) viram marcadores como "[telefone 1]" antes do envio:
 * o modelo não precisa deles para responder. Os valores reais ficam só no servidor do app e voltam
 * no lugar dos marcadores na resposta e nas propostas (ex.: uma tarefa "Ligar para [telefone 1]"
 * é criada com o número verdadeiro, depois da confirmação da pessoa).
 *
 * Os padrões não casam com ids (UUID), datas, horários, cargas ou quantidades.
 */

type Kind = "e-mail" | "telefone" | "documento" | "cartão" | "CEP";

// Sem letra, dígito, "-" ou "/" colado antes e depois: não pega pedaços de ids, datas ou faixas.
const B = String.raw`(?<![\w\-/@.])`;
const A = String.raw`(?![\w\-/@])`;

const PATTERNS: Array<{ kind: Kind; re: RegExp }> = [
  { kind: "e-mail", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { kind: "cartão", re: new RegExp(`${B}(?:\\d{4}[ .-]){3}\\d{1,7}${A}|${B}\\d{15,19}${A}`, "g") },
  { kind: "documento", re: new RegExp(`${B}\\d{2}\\.\\d{3}\\.\\d{3}/\\d{4}-\\d{2}${A}|${B}\\d{3}\\.\\d{3}\\.\\d{3}-\\d{2}${A}|${B}\\d{14}${A}`, "g") },
  {
    kind: "telefone",
    re: new RegExp(`(?:\\+?55[\\s-]?)?(?:\\(\\d{2}\\)|${B}\\d{2})[\\s-]?9?\\d{4}[\\s-]\\d{4}${A}|${B}9\\d{4}-\\d{4}${A}|${B}\\d{10,11}${A}`, "g"),
  },
  { kind: "CEP", re: new RegExp(`${B}\\d{5}-\\d{3}${A}`, "g") },
];

const TOKEN = /\[(e-mail|telefone|documento|cartão|CEP) (\d{1,3})\]/g;

export class Redactor {
  private readonly byValue = new Map<string, string>();
  private readonly byToken = new Map<string, string>();
  private readonly counters = new Map<Kind, number>();

  /** Quantos dados foram trocados por marcadores neste envio. */
  get count(): number {
    return this.byToken.size;
  }

  redact(text: string): string {
    let out = text;
    for (const { kind, re } of PATTERNS) {
      out = out.replace(re, (match) => {
        const value = match.trim();
        const known = this.byValue.get(value);
        if (known) return known;
        const n = (this.counters.get(kind) ?? 0) + 1;
        this.counters.set(kind, n);
        const token = `[${kind} ${n}]`;
        this.byValue.set(value, token);
        this.byToken.set(token, value);
        return token;
      });
    }
    return out;
  }

  /** Volta os valores reais no lugar dos marcadores conhecidos (marcadores inventados ficam como estão). */
  restore(text: string): string {
    if (this.byToken.size === 0) return text;
    return text.replace(TOKEN, (token) => this.byToken.get(token) ?? token);
  }

  /** Restaura dentro de um valor qualquer (argumentos de ferramenta já lidos do JSON). */
  restoreDeep<T>(value: T): T {
    if (this.byToken.size === 0) return value;
    if (typeof value === "string") return this.restore(value) as T;
    if (Array.isArray(value)) return value.map((v) => this.restoreDeep(v)) as T;
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, this.restoreDeep(v)])) as T;
    }
    return value;
  }

  /**
   * Restauração em fluxo (texto que chega aos pedaços): segura um "[" ainda sem fechar por até
   * 24 caracteres, para não mostrar meio marcador. `flush()` devolve o que sobrou no fim.
   */
  streamRestorer(): { push: (delta: string) => string; flush: () => string } {
    let pending = "";
    return {
      push: (delta: string) => {
        pending += delta;
        const open = pending.lastIndexOf("[");
        if (open >= 0 && pending.indexOf("]", open) < 0 && pending.length - open <= 24) {
          const ready = pending.slice(0, open);
          pending = pending.slice(open);
          return this.restore(ready);
        }
        const ready = pending;
        pending = "";
        return this.restore(ready);
      },
      flush: () => {
        const rest = pending;
        pending = "";
        return this.restore(rest);
      },
    };
  }
}

/** Aviso para o modelo sobre os marcadores (vai no bloco de contexto quando há algum). */
export const REDACTION_NOTE =
  "- Privacidade: contatos e documentos escritos pela pessoa chegam trocados por marcadores como [telefone 1] ou [e-mail 1]. Use os marcadores exatamente como estão (o app coloca os dados verdadeiros de volta) e não peça esses dados.";
