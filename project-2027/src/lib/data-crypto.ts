/**
 * Criptografia dos textos pessoais no banco (diário, conversas, saúde, suporte, agenda...).
 *
 * O Neon já cifra o disco. Esta camada protege também contra quem consiga LER o banco (cópia
 * vazada, senha do banco exposta, falha de consulta): sem DATA_ENCRYPTION_KEY, que fica só no
 * servidor, o conteúdo é ilegível.
 *
 * Duas formas de proteção (as colunas são declaradas em lib/db/schema.ts):
 *  - `sealed*`: a chave depende da PESSOA dona da linha. O valor sai do banco lacrado (`Sealed`) e
 *    só abre com `.open(idDaPessoa)`; se uma consulta trouxer a linha de outra pessoa, não abre.
 *  - `protectedText`: a chave depende da coluna; abre sozinha ao ler (tipo `string` normal).
 *
 * AES-256-GCM com chave derivada por HKDF-SHA256. O texto autenticado inclui coluna e pessoa, então
 * um valor copiado para outra linha, coluna ou conta também não abre.
 *
 * DATA_ENCRYPTION: vazio = lê os dois formatos e grava texto comum; "ativa" = grava cifrado;
 * "desfazer" = volta a gravar texto comum. A conversão do que já existe está em data-crypto-job.ts.
 *
 * Sem "server-only" porque scripts/migrate.ts também carrega o schema; `node:crypto` já impede o
 * uso no navegador.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { inspect } from "node:util";
import { customType } from "drizzle-orm/pg-core";

/* ---------------------------------- Chaves --------------------------------- */

export type EncryptionMode = "inativa" | "ativa" | "desfazer";

type DataKey = { kid: string; key: Buffer };

/** Erro de leitura de dado cifrado: nunca carrega o conteúdo, só a coluna e o identificador da chave. */
export class DataCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataCryptoError";
  }
}

export function encryptionMode(): EncryptionMode {
  const value = (process.env.DATA_ENCRYPTION ?? "").trim().toLowerCase();
  if (value === "ativa" || value === "desfazer") return value;
  // Um valor digitado errado não pode desligar a proteção em silêncio.
  if (value !== "") throw new DataCryptoError('DATA_ENCRYPTION precisa ser "ativa", "desfazer" ou vazia.');
  return "inativa";
}

/** 32 bytes em base64 ou base64url (o que `npm run secret` gera). */
export function parseDataKey(raw: string): DataKey {
  const value = raw.trim();
  const key = /^[A-Za-z0-9+/_-]{43}=?$/.test(value) ? Buffer.from(value, "base64") : Buffer.alloc(0);
  if (key.length !== 32) throw new DataCryptoError("Chave de dados inválida: use 32 bytes em base64 (npm run secret).");
  return { kid: createHash("sha256").update("p27:dados:v1:kid:").update(key).digest("base64url").slice(0, 8), key };
}

let ringCache: { raw: string; ring: { current: DataKey | null; all: Map<string, Buffer> } } | null = null;

/** Chave atual (DATA_ENCRYPTION_KEY) e anteriores, usadas só para ler (DATA_ENCRYPTION_KEYS_OLD, separadas por vírgula). */
function keyring() {
  const raw = `${process.env.DATA_ENCRYPTION_KEY ?? ""}\n${process.env.DATA_ENCRYPTION_KEYS_OLD ?? ""}`;
  if (ringCache?.raw === raw) return ringCache.ring;
  const [currentRaw, oldRaw] = raw.split("\n") as [string, string];
  const current = currentRaw.trim() ? parseDataKey(currentRaw) : null;
  const old = oldRaw.split(",").filter((k) => k.trim()).map(parseDataKey);
  const ring = { current, all: new Map([...old, ...(current ? [current] : [])].map((k) => [k.kid, k.key])) };
  ringCache = { raw, ring };
  derived.clear();
  return ring;
}

export function currentKeyId(): string | null {
  return keyring().current?.kid ?? null;
}

/** Identificadores das chaves disponíveis no servidor (nunca as chaves). */
export function availableKeyIds(): string[] {
  return [...keyring().all.keys()];
}

const derived = new Map<string, Buffer>();

function derive(kid: string, master: Buffer, scope: string): Buffer {
  const id = `${kid}|${scope}`;
  let key = derived.get(id);
  if (!key) {
    key = Buffer.from(hkdfSync("sha256", master, "p27:dados:v1", scope, 32));
    if (derived.size >= 1000) derived.clear();
    derived.set(id, key);
  }
  return key;
}

/** Chave que cifra a cópia do banco: a atual ao criar; a indicada no arquivo ao restaurar. */
export function databaseCopyKey(kid?: string): DataKey {
  const { current, all } = keyring();
  if (kid === undefined) {
    if (!current) throw new DataCryptoError("DATA_ENCRYPTION_KEY não configurada: não é possível criar a cópia cifrada.");
    return current;
  }
  const key = all.get(kid);
  if (!key) throw new DataCryptoError(`Esta cópia do banco abre com a chave ${kid}, que não está configurada aqui (DATA_ENCRYPTION_KEY ou DATA_ENCRYPTION_KEYS_OLD).`);
  return { kid, key };
}

export type RegisteredKey = { kid: string; backupVerifiedAt: Date | null; retiredAt: Date | null };

/**
 * Motivo para barrar uma publicação em produção (null = pode publicar): falta no servidor uma chave
 * que ainda abre dados, ou a proteção foi ligada sem cópia conferida da chave atual.
 */
export function dataKeyProblem(registered: RegisteredKey[]): string | null {
  const available = new Set(availableKeyIds());
  const missing = registered.filter((r) => !r.retiredAt && !available.has(r.kid)).map((r) => r.kid);
  if (missing.length > 0) {
    return `Falta no servidor a chave de dados ${missing.join(", ")}, que ainda abre dados gravados. Recoloque-a em DATA_ENCRYPTION_KEY (ou em DATA_ENCRYPTION_KEYS_OLD) antes de publicar.`;
  }
  if (encryptionMode() !== "ativa") return null;
  const kid = currentKeyId();
  if (!kid) return "DATA_ENCRYPTION=ativa exige DATA_ENCRYPTION_KEY.";
  if (!registered.some((r) => r.kid === kid && r.backupVerifiedAt)) {
    return `A chave de dados ${kid} ainda não tem cópia conferida. Faça e confira a cópia em Administração › Cópias antes de ligar DATA_ENCRYPTION=ativa.`;
  }
  return null;
}

/* --------------------------------- Envelope -------------------------------- */

export const ENVELOPE_PREFIX = "p27c1.";
/** p27c1.<chave>.<base64url(iv de 12 bytes | selo de 16 | dados)> */
const ENVELOPE = /^p27c1\.([A-Za-z0-9_-]{8})\.([A-Za-z0-9_-]{39,})$/;

export function isEnvelope(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(ENVELOPE_PREFIX) && ENVELOPE.test(value);
}

/** Dona da linha (uuid) ou null para as colunas com chave por coluna. */
type Owner = string | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function scopeOf(column: string, owner: Owner): string {
  if (owner === null) return `coluna:${column}`;
  if (!UUID.test(owner)) throw new DataCryptoError(`Dono inválido ao proteger ${column}.`);
  return `pessoa:${owner.toLowerCase()}`;
}

const aad = (kid: string, column: string, scope: string) => Buffer.from(`p27c1|${kid}|${column}|${scope}`, "utf8");

function encryptText(column: string, owner: Owner, plaintext: string): string {
  const { current } = keyring();
  if (!current) throw new DataCryptoError("DATA_ENCRYPTION_KEY não configurada: não é possível gravar com segurança.");
  const scope = scopeOf(column, owner);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive(current.kid, current.key, scope), iv);
  cipher.setAAD(aad(current.kid, column, scope));
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `${ENVELOPE_PREFIX}${current.kid}.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")}`;
}

function decryptText(column: string, owner: Owner, envelope: string): string {
  const match = ENVELOPE.exec(envelope);
  if (!match) throw new DataCryptoError(`Dado cifrado em formato inválido (${column}).`);
  const kid = match[1]!;
  const master = keyring().all.get(kid);
  if (!master) throw new DataCryptoError(`Chave ${kid} ausente no servidor para ler ${column}. Veja docs/recuperacao-de-desastre.md.`);
  const raw = Buffer.from(match[2]!, "base64url");
  const scope = scopeOf(column, owner);
  try {
    const decipher = createDecipheriv("aes-256-gcm", derive(kid, master, scope), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(aad(kid, column, scope));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    // Nunca devolve um texto no lugar: quem editasse gravaria por cima do original.
    throw new DataCryptoError(`Não foi possível abrir ${column}: dado de outra pessoa, alterado ou chave errada.`);
  }
}

/* ------------------------ Formatos de coluna do Postgres ------------------- */

export type ColumnKind = "texto" | "json" | "lista";

const isEmpty = (value: unknown) =>
  value === "" || (Array.isArray(value) && value.length === 0) || (typeof value === "object" && value !== null && Object.keys(value).length === 0);

/** O valor guardado está cifrado? (json guarda o envelope como texto JSON; lista, como único item) */
export function storedEnvelope(kind: ColumnKind, stored: unknown): string | null {
  const candidate = kind === "lista" ? (Array.isArray(stored) && stored.length === 1 ? stored[0] : null) : stored;
  return isEnvelope(candidate) ? candidate : null;
}

/** Valor como o banco deve guardar, conforme o modo atual. `force` é usado pela conversão. */
export function toStored(column: string, owner: Owner, kind: ColumnKind, value: unknown, force?: "cifrar" | "abrir"): unknown {
  if (isEmpty(value)) return value;
  const lookalike = storedEnvelope(kind, value) !== null;
  const encrypt = force ? force === "cifrar" : encryptionMode() === "ativa";
  if (encrypt || (lookalike && !force && keyring().current)) {
    const envelope = encryptText(column, owner, kind === "texto" ? String(value) : JSON.stringify(value));
    return kind === "lista" ? [envelope] : envelope;
  }
  // Sem chave, um texto digitado que imite o formato cifrado ganha um espaço e continua legível.
  if (lookalike) return kind === "lista" ? [` ${(value as string[])[0]}`] : ` ${String(value)}`;
  return value;
}

/** Valor original a partir do que está guardado (cifrado ou texto comum). */
export function fromStored(column: string, owner: Owner, kind: ColumnKind, stored: unknown): unknown {
  const envelope = storedEnvelope(kind, stored);
  if (envelope === null) return stored;
  const text = decryptText(column, owner, envelope);
  return kind === "texto" ? text : JSON.parse(text);
}

/* --------------------------- Valor lacrado por pessoa ---------------------- */

const NEVER = "Valor protegido: use .open(idDaPessoa) antes de usar.";

/** Conteúdo que só abre com o id da pessoa dona. Recusa virar texto ou JSON por engano. */
export class Sealed<T> {
  readonly #open: (owner: string) => T;
  readonly #store: (column: string, kind: ColumnKind) => unknown;

  private constructor(open: (owner: string) => T, store: (column: string, kind: ColumnKind) => unknown) {
    this.#open = open;
    this.#store = store;
  }

  /** Para gravar: `value` pertence a `owner`. */
  static seal<T>(owner: string, value: T): Sealed<T> {
    return new Sealed<T>(
      (who) => {
        if (who.toLowerCase() !== owner.toLowerCase()) throw new DataCryptoError("Conteúdo de outra pessoa.");
        return value;
      },
      (column, kind) => toStored(column, owner, kind, value),
    );
  }

  /** Vindo do banco (uso interno das colunas). */
  static fromColumn<T>(column: string, kind: ColumnKind, stored: unknown): Sealed<T> {
    return new Sealed<T>(
      (who) => fromStored(column, who, kind, stored) as T,
      () => {
        throw new DataCryptoError(`Abra ${column} e lacre de novo antes de gravar.`);
      },
    );
  }

  open(owner: string): T {
    return this.#open(owner);
  }

  /** Uso interno das colunas do schema. */
  toColumn(column: string, kind: ColumnKind): unknown {
    return this.#store(column, kind);
  }

  toJSON(): never {
    throw new DataCryptoError(NEVER);
  }

  toString(): never {
    throw new DataCryptoError(NEVER);
  }

  [inspect.custom](): string {
    return "Sealed(protegido)";
  }
}

type Unsealed<V> = V extends Sealed<infer T> ? T : V;
/** A mesma linha com os campos lacrados já abertos. */
export type Opened<R> = { [K in keyof R]: Unsealed<R[K]> };

/** Lacra valores de uma pessoa para gravar (null e undefined passam direto). */
export function sealFor(owner: string) {
  return <T>(value: T): T extends null | undefined ? T : Sealed<T & {}> =>
    (value === null || value === undefined ? value : Sealed.seal(owner, value)) as T extends null | undefined ? T : Sealed<T & {}>;
}

/** Abre todos os campos lacrados de uma linha que pertence a `owner`. */
export function openRow<R extends object>(owner: string, row: R): Opened<R> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) out[key] = value instanceof Sealed ? value.open(owner) : value;
  return out as Opened<R>;
}

export function openRows<R extends object>(owner: string, rows: readonly R[]): Opened<R>[] {
  return rows.map((row) => openRow(owner, row));
}

/* ----------------------------- Colunas do schema --------------------------- */

export type ProtectedColumn = { table: string; column: string; kind: ColumnKind; byOwner: boolean };

/** Todas as colunas protegidas, preenchido ao carregar o schema: a conversão e os testes usam esta lista. */
export const PROTECTED_COLUMNS: ProtectedColumn[] = [];

const SQL_TYPE: Record<ColumnKind, string> = { texto: "text", json: "jsonb", lista: "text[]" };

function register(table: string, column: string, kind: ColumnKind, byOwner: boolean): string {
  if (!PROTECTED_COLUMNS.some((c) => c.table === table && c.column === column)) PROTECTED_COLUMNS.push({ table, column, kind, byOwner });
  return `${table}.${column}`;
}

/** json chega ao banco como texto JSON; lista e texto, como estão. */
const driverValue = (kind: ColumnKind, stored: unknown) => (kind === "json" ? JSON.stringify(stored) : stored);

function sealedColumn<T>(table: string, column: string, kind: ColumnKind) {
  const context = register(table, column, kind, true);
  return customType<{ data: Sealed<T>; driverData: unknown }>({
    dataType: () => SQL_TYPE[kind],
    toDriver: (value) => driverValue(kind, value.toColumn(context, kind)),
    fromDriver: (stored) => Sealed.fromColumn<T>(context, kind, stored),
  })(column);
}

/** Texto que só abre com o id da pessoa dona da linha. */
export const sealedText = (table: string, column: string) => sealedColumn<string>(table, column, "texto");
/** JSON que só abre com o id da pessoa dona da linha. */
export const sealedJson = <T>(table: string, column: string) => sealedColumn<T>(table, column, "json");
/** Lista de textos que só abre com o id da pessoa dona da linha. */
export const sealedTextArray = (table: string, column: string) => sealedColumn<string[]>(table, column, "lista");

/**
 * Texto cifrado no banco e legível no servidor. Não use em WHERE nem em ORDER BY: cada gravação gera
 * um valor diferente (tests/unit/data-crypto-uso.test.ts confere isso).
 */
export const protectedText = (table: string, column: string) => protectedColumn<string>(table, column, "texto");
/** Lista de textos cifrada no banco e legível no servidor (mesma regra de `protectedText`). */
export const protectedTextArray = (table: string, column: string) => protectedColumn<string[]>(table, column, "lista");

function protectedColumn<T>(table: string, column: string, kind: ColumnKind) {
  const context = register(table, column, kind, false);
  return customType<{ data: T; driverData: unknown }>({
    dataType: () => SQL_TYPE[kind],
    toDriver: (value) => driverValue(kind, toStored(context, null, kind, value)),
    fromDriver: (stored) => fromStored(context, null, kind, stored) as T,
  })(column);
}

/** Para INSERT em SQL puro: o valor como a coluna `protectedText` guardaria. */
export function protectedValue(context: string, value: string): string {
  return toStored(context, null, "texto", value) as string;
}
