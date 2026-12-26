/**
 * As quatro etapas das cópias de segurança e o que falta em cada uma. Só regras e textos: a situação
 * vem da auditoria (backups.ts), então o que a tela mostra é o que o servidor de fato registrou.
 */

/** Por que uma criação ou conferência foi recusada. Vai para a auditoria (nunca o que foi digitado). */
export type CopyRefusal = "token" | "senha" | "token_como_senha" | "arquivo" | "arquivo_trocado" | "chaves_diferentes";

const REFUSAL: Record<CopyRefusal, string> = {
  token: "o token do servidor estava incorreto",
  senha: "a senha não abriu o arquivo",
  token_como_senha: "o token do servidor foi usado no lugar da senha",
  arquivo: "o arquivo não é uma cópia inteira feita neste painel",
  arquivo_trocado: "o arquivo escolhido era o do banco",
  chaves_diferentes: "o arquivo não tem as chaves em uso",
};

export type RefusedAttempt = { at: Date; reason: CopyRefusal };

export type CopiesStatus = {
  keys: "nenhuma" | "nao_conferida" | "desatualizada" | "conferida";
  keysCreatedAt: Date | null;
  /** O último arquivo criado tem as chaves que estão em uso? */
  keysCreatedCurrent: boolean;
  keysCheckedAt: Date | null;
  /** Recusas depois da última vez que a etapa deu certo. */
  keysCreateRefused: RefusedAttempt | null;
  keysCheckRefused: RefusedAttempt | null;
  dataKeyVerified: boolean;
  database: "nenhuma" | "nao_conferida" | "atrasada" | "conferida";
  databaseCreatedAt: Date | null;
  databaseRows: number | null;
  databaseAgeDays: number | null;
  /** A cópia mais nova que passou pela conferência: quando foi conferida e quando foi criada. */
  databaseCheckedAt: Date | null;
  databaseCheckedCopyAt: Date | null;
  databaseCheckRefused: RefusedAttempt | null;
};

export type CopyStepId = "criar-chaves" | "conferir-chaves" | "criar-banco" | "conferir-banco";
export type CopyStep = { id: CopyStepId; title: string; done: boolean; detail: string; problem: string | null };

/** Motivo guardado na auditoria, ou null se não for um dos conhecidos. */
export function refusalReason(raw: unknown): CopyRefusal | null {
  return typeof raw === "string" && Object.hasOwn(REFUSAL, raw) ? (raw as CopyRefusal) : null;
}

export function copySteps(s: CopiesStatus, when: (at: Date) => string): CopyStep[] {
  const rows = s.databaseRows === null ? "" : `, com ${s.databaseRows.toLocaleString("pt-BR")} registros`;
  const step = (id: CopyStepId, title: string, done: boolean, detail: string, refused: RefusedAttempt | null = null): CopyStep => ({
    id,
    title,
    done,
    detail,
    problem: !done && refused ? `Última tentativa em ${when(refused.at)}: ${REFUSAL[refused.reason]}.` : null,
  });
  const keysChecked = s.keys === "conferida";
  const databaseChecked = s.database === "conferida";
  return [
    step(
      "criar-chaves",
      "Criar o arquivo das chaves",
      keysChecked || (s.keysCreatedAt !== null && s.keysCreatedCurrent),
      s.keysCreatedAt === null
        ? "Ainda não foi criado."
        : s.keysCreatedCurrent || keysChecked
          ? `Criado em ${when(s.keysCreatedAt)}.`
          : `As chaves do servidor mudaram depois do último arquivo, de ${when(s.keysCreatedAt)}: crie outro.`,
      s.keysCreateRefused,
    ),
    step(
      "conferir-chaves",
      "Conferir o arquivo das chaves",
      keysChecked,
      keysChecked && s.keysCheckedAt
        ? `Conferido em ${when(s.keysCheckedAt)}: abre com a senha e tem todas as chaves em uso.`
        : s.keys === "desatualizada"
          ? "As chaves mudaram depois da última conferência: confira o arquivo novo."
          : "Falta provar que o arquivo guardado abre com a senha.",
      s.keysCheckRefused,
    ),
    step(
      "criar-banco",
      "Criar a cópia do banco",
      databaseChecked || s.database === "nao_conferida",
      databaseChecked && s.databaseCheckedCopyAt
        ? `Criada em ${when(s.databaseCheckedCopyAt)}.`
        : s.databaseCreatedAt === null
          ? "Ainda não foi criada."
          : s.database === "atrasada"
            ? `A última é de ${when(s.databaseCreatedAt)}: já passou de uma semana, faça uma nova.`
            : `Criada em ${when(s.databaseCreatedAt)}${rows}.`,
    ),
    step(
      "conferir-banco",
      "Conferir a cópia do banco",
      databaseChecked,
      databaseChecked && s.databaseCheckedAt ? `Conferida em ${when(s.databaseCheckedAt)}: o arquivo guardado está inteiro.` : "Falta provar que o arquivo guardado está inteiro.",
      s.databaseCheckRefused,
    ),
  ];
}

/** Título da situação geral: diz sem rodeios se acabou ou quanto falta. */
export function copyHeadline(steps: CopyStep[]): string {
  const missing = steps.filter((s) => !s.done).length;
  if (missing === 0) return "As duas cópias estão guardadas e conferidas";
  return missing === 1 ? "Falta 1 de 4 etapas" : `Faltam ${missing} de 4 etapas`;
}
