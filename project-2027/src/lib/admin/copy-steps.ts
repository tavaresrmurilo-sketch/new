/**
 * As duas etapas das cópias de segurança (criar e guardar; conferir o que foi guardado) e a situação de cada
 * arquivo nelas. Só regras e textos: a situação vem da auditoria (backups.ts), então o que a tela mostra é o que
 * o servidor de fato registrou.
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

export type CopyFileId = "chaves" | "banco";
export type CopyStepId = "guardar" | "conferir";
/** A situação de um dos arquivos numa etapa. */
export type CopyLine = { file: CopyFileId; label: string; done: boolean; detail: string; problem: string | null };
export type CopyStep = { id: CopyStepId; title: string; done: boolean; lines: [keys: CopyLine, database: CopyLine] };

/** Motivo guardado na auditoria, ou null se não for um dos conhecidos. */
export function refusalReason(raw: unknown): CopyRefusal | null {
  return typeof raw === "string" && Object.hasOwn(REFUSAL, raw) ? (raw as CopyRefusal) : null;
}

export function copySteps(s: CopiesStatus, when: (at: Date) => string): [save: CopyStep, check: CopyStep] {
  const rows = s.databaseRows === null ? "" : `, com ${s.databaseRows.toLocaleString("pt-BR")} registros`;
  const line = (file: CopyFileId, done: boolean, detail: string, refused: RefusedAttempt | null = null): CopyLine => ({
    file,
    label: file === "chaves" ? "Arquivo das chaves" : "Cópia do banco",
    done,
    detail,
    problem: !done && refused ? `Última tentativa em ${when(refused.at)}: ${REFUSAL[refused.reason]}.` : null,
  });
  const step = (id: CopyStepId, title: string, keys: CopyLine, database: CopyLine): CopyStep => ({ id, title, done: keys.done && database.done, lines: [keys, database] });
  const keysChecked = s.keys === "conferida";
  const databaseChecked = s.database === "conferida";
  return [
    step(
      "guardar",
      "Criar e guardar os dois arquivos",
      line(
        "chaves",
        keysChecked || (s.keysCreatedAt !== null && s.keysCreatedCurrent),
        s.keysCreatedAt === null
          ? "ainda não foi criado."
          : s.keysCreatedCurrent || keysChecked
            ? `criado em ${when(s.keysCreatedAt)}.`
            : `as chaves do servidor mudaram depois do último, de ${when(s.keysCreatedAt)}. Crie outro.`,
        s.keysCreateRefused,
      ),
      line(
        "banco",
        databaseChecked || s.database === "nao_conferida",
        databaseChecked && s.databaseCheckedCopyAt
          ? `criada em ${when(s.databaseCheckedCopyAt)}.`
          : s.databaseCreatedAt === null
            ? "ainda não foi criada."
            : s.database === "atrasada"
              ? `a última é de ${when(s.databaseCreatedAt)}. Já passou de uma semana, faça uma nova.`
              : `criada em ${when(s.databaseCreatedAt)}${rows}.`,
      ),
    ),
    step(
      "conferir",
      "Conferir os arquivos guardados",
      line(
        "chaves",
        keysChecked,
        keysChecked && s.keysCheckedAt
          ? `conferido em ${when(s.keysCheckedAt)}. Abre com a senha e tem todas as chaves em uso.`
          : s.keys === "desatualizada"
            ? "as chaves mudaram depois da última conferência. Confira o arquivo novo."
            : "falta provar que o arquivo guardado abre com a senha.",
        s.keysCheckRefused,
      ),
      line(
        "banco",
        databaseChecked,
        databaseChecked && s.databaseCheckedAt ? `conferida em ${when(s.databaseCheckedAt)}. O arquivo guardado está inteiro.` : "falta provar que o arquivo guardado está inteiro.",
        s.databaseCheckRefused,
      ),
    ),
  ];
}

/** Título da situação geral: diz sem rodeios se acabou ou quanto falta. */
export function copyHeadline(steps: CopyStep[]): string {
  const missing = steps.filter((s) => !s.done).length;
  if (missing === 0) return "As duas cópias estão guardadas e conferidas";
  return missing === 1 ? "Falta 1 de 2 etapas" : "Faltam 2 de 2 etapas";
}
