import { randomBytes } from "node:crypto";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  availableKeyIds,
  currentKeyId,
  dataKeyProblem,
  encryptionMode,
  fromStored,
  isEnvelope,
  openRow,
  openRows,
  parseDataKey,
  Sealed,
  sealFor,
  toStored,
  type ColumnKind,
} from "@/lib/data-crypto";

const ANA = "11111111-1111-4111-8111-111111111111";
const BIA = "22222222-2222-4222-8222-222222222222";
const KEY = randomBytes(32).toString("base64");
const OTHER = randomBytes(32).toString("base64url");
const COLUMN = "journal_entries.content";
const saved = { ...process.env };

function configure(mode: string, key: string | null = KEY, old = "") {
  process.env.DATA_ENCRYPTION = mode;
  if (key === null) delete process.env.DATA_ENCRYPTION_KEY;
  else process.env.DATA_ENCRYPTION_KEY = key;
  process.env.DATA_ENCRYPTION_KEYS_OLD = old;
}

beforeEach(() => configure("ativa"));
afterEach(() => {
  for (const k of ["DATA_ENCRYPTION", "DATA_ENCRYPTION_KEY", "DATA_ENCRYPTION_KEYS_OLD"]) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("formato cifrado", () => {
  const samples: Array<[ColumnKind, unknown]> = [
    ["texto", "Hoje foi difícil. Dor no joelho 😣\nAmanhã eu descanso."],
    ["texto", "x"],
    ["texto", "ç".repeat(20_000)],
    ["json", { title: "Consulta", notes: null, dias: [1, 3], aninhado: { a: "é" } }],
    ["json", [{ id: "1", summary: "Tarefa", status: "pendente" }]],
    ["lista", ["ansiedade", "prova, física", 'aspas "duplas"']],
  ];

  it.each(samples)("vai e volta igual (%s)", (kind, value) => {
    const stored = toStored(COLUMN, ANA, kind, value);
    const envelope = kind === "lista" ? (stored as string[])[0] : stored;
    expect(isEnvelope(envelope)).toBe(true);
    if (kind === "lista") expect(stored).toHaveLength(1);
    expect(fromStored(COLUMN, ANA, kind, stored)).toEqual(value);
  });

  it("não repete o texto cifrado e não deixa nenhum trecho legível", () => {
    const text = "segredo que ninguém pode ler";
    const a = toStored(COLUMN, ANA, "texto", text) as string;
    const b = toStored(COLUMN, ANA, "texto", text) as string;
    expect(a).not.toBe(b);
    expect(a).not.toContain("segredo");
    expect(Buffer.from(a.split(".")[2]!, "base64url").toString("latin1")).not.toContain("segredo");
  });

  it("vazios ficam como estão (o banco usa como padrão)", () => {
    expect(toStored(COLUMN, ANA, "texto", "")).toBe("");
    expect(toStored(COLUMN, ANA, "lista", [])).toEqual([]);
    expect(toStored(COLUMN, ANA, "json", {})).toEqual({});
    expect(toStored(COLUMN, ANA, "json", [])).toEqual([]);
  });

  it("só abre com a pessoa, a coluna e a chave certas, e sem alteração", () => {
    const stored = toStored(COLUMN, ANA, "texto", "só da Ana") as string;
    expect(() => fromStored(COLUMN, BIA, "texto", stored)).toThrow(/Não foi possível abrir/);
    expect(() => fromStored(COLUMN, null, "texto", stored)).toThrow(/Não foi possível abrir/);
    expect(() => fromStored("ai_messages.content", ANA, "texto", stored)).toThrow(/Não foi possível abrir/);
    // Um bit trocado em qualquer parte (iv, selo ou dados) invalida.
    const [head, kid, body] = stored.split(".") as [string, string, string];
    const bytes = Buffer.from(body, "base64url");
    for (const at of [0, 13, bytes.length - 1]) {
      const changed = Buffer.from(bytes);
      changed[at]! ^= 1;
      expect(() => fromStored(COLUMN, ANA, "texto", `${head}.${kid}.${changed.toString("base64url")}`)).toThrow(/Não foi possível abrir/);
    }
    configure("ativa", OTHER);
    expect(() => fromStored(COLUMN, ANA, "texto", stored)).toThrow(/ausente no servidor/);
  });

  it("os erros não levam o conteúdo nem a pessoa", () => {
    const stored = toStored(COLUMN, ANA, "texto", "conteúdo íntimo") as string;
    try {
      fromStored(COLUMN, BIA, "texto", stored);
      expect.unreachable();
    } catch (error) {
      const text = `${(error as Error).message}\n${(error as Error).stack}`;
      expect(text).not.toContain("conteúdo íntimo");
      expect(text).not.toContain(stored);
      expect(text).not.toContain(ANA);
      expect(text).not.toContain(BIA);
      expect(text).not.toContain(KEY);
    }
  });
});

describe("modos", () => {
  it("vazio: grava texto comum e lê os dois formatos", () => {
    const encrypted = toStored(COLUMN, ANA, "texto", "antes");
    configure("");
    expect(encryptionMode()).toBe("inativa");
    expect(toStored(COLUMN, ANA, "texto", "depois")).toBe("depois");
    expect(fromStored(COLUMN, ANA, "texto", "depois")).toBe("depois");
    expect(fromStored(COLUMN, ANA, "texto", encrypted)).toBe("antes");
  });

  it("desfazer: volta a gravar texto comum e continua lendo o cifrado", () => {
    const encrypted = toStored(COLUMN, ANA, "texto", "antes");
    configure("desfazer");
    expect(toStored(COLUMN, ANA, "texto", "novo")).toBe("novo");
    expect(fromStored(COLUMN, ANA, "texto", encrypted)).toBe("antes");
  });

  it("ativa sem chave: recusa gravar em vez de gravar aberto", () => {
    configure("ativa", null);
    expect(() => toStored(COLUMN, ANA, "texto", "algo")).toThrow(/DATA_ENCRYPTION_KEY não configurada/);
  });

  it("valor errado em DATA_ENCRYPTION não desliga a proteção em silêncio", () => {
    configure("atva");
    expect(() => toStored(COLUMN, ANA, "texto", "algo")).toThrow(/DATA_ENCRYPTION precisa ser/);
  });

  it("chave fora do tamanho é recusada", () => {
    for (const bad of ["curta", randomBytes(16).toString("base64"), randomBytes(33).toString("base64"), "a".repeat(64)]) expect(() => parseDataKey(bad)).toThrow(/32 bytes/);
    expect(parseDataKey(KEY).kid).toMatch(/^[\w-]{8}$/);
    // base64 e base64url da mesma chave são a mesma chave.
    const raw = randomBytes(32);
    expect(parseDataKey(raw.toString("base64")).kid).toBe(parseDataKey(raw.toString("base64url")).kid);
  });

  it("troca de chave: a anterior continua lendo, a nova grava", () => {
    const old = toStored(COLUMN, ANA, "texto", "com a chave antiga") as string;
    configure("ativa", OTHER, KEY);
    expect(fromStored(COLUMN, ANA, "texto", old)).toBe("com a chave antiga");
    const fresh = toStored(COLUMN, ANA, "texto", "com a nova") as string;
    expect(fresh.split(".")[1]).toBe(currentKeyId());
    expect(fresh.split(".")[1]).not.toBe(old.split(".")[1]);
    expect(availableKeyIds()).toHaveLength(2);
  });
});

describe("texto digitado que imita o formato cifrado", () => {
  const fake = `p27c1.abcdefgh.${"A".repeat(60)}`;

  it("com chave, é sempre cifrado (mesmo com a proteção desligada) e volta igual", () => {
    for (const mode of ["", "ativa", "desfazer"]) {
      configure(mode);
      const stored = toStored(COLUMN, ANA, "texto", fake) as string;
      expect(stored).not.toBe(fake);
      expect(fromStored(COLUMN, ANA, "texto", stored)).toBe(fake);
      const tags = toStored(COLUMN, ANA, "lista", [fake]);
      expect(fromStored(COLUMN, ANA, "lista", tags)).toEqual([fake]);
    }
  });

  it("sem chave nenhuma, continua legível e não derruba a tela de ninguém", () => {
    configure("", null);
    expect(fromStored(COLUMN, ANA, "texto", toStored(COLUMN, ANA, "texto", fake))).toBe(` ${fake}`);
    expect(fromStored(COLUMN, ANA, "lista", toStored(COLUMN, ANA, "lista", [fake]))).toEqual([` ${fake}`]);
  });
});

describe("valor lacrado por pessoa", () => {
  it("abre só para a dona; recusa virar texto, JSON ou log", () => {
    const stored = Sealed.fromColumn<string>(COLUMN, "texto", toStored(COLUMN, ANA, "texto", "diário da Ana"));
    expect(stored.open(ANA)).toBe("diário da Ana");
    expect(stored.open(ANA.toUpperCase())).toBe("diário da Ana");
    expect(() => stored.open(BIA)).toThrow();
    const fresh = Sealed.seal(ANA, "diário da Ana");
    expect(() => fresh.open(BIA)).toThrow(/outra pessoa/);
    for (const v of [stored, fresh]) {
      expect(() => `${v}`).toThrow(/Valor protegido/);
      expect(() => JSON.stringify({ v })).toThrow(/Valor protegido/);
      expect(inspect({ v })).toContain("Sealed(protegido)");
      expect(inspect({ v }, { depth: 10, showHidden: true })).not.toContain("diário da Ana");
    }
  });

  it("não regrava um valor lido sem abrir e lacrar de novo", () => {
    const stored = Sealed.fromColumn<string>(COLUMN, "texto", "texto antigo");
    expect(() => stored.toColumn(COLUMN, "texto")).toThrow(/lacre de novo/);
  });

  it("abre linhas inteiras e preserva nulos e outros campos", () => {
    const seal = sealFor(ANA);
    expect(seal(null)).toBeNull();
    expect(seal(undefined)).toBeUndefined();
    const at = new Date();
    const row = { id: "1", title: seal("Título"), notes: seal(null as string | null), at };
    expect(openRow(ANA, row)).toEqual({ id: "1", title: "Título", notes: null, at });
    expect(openRows(ANA, [row, row])).toHaveLength(2);
    expect(() => openRow(BIA, row)).toThrow();
  });

  it("dono inválido é recusado", () => {
    expect(() => toStored(COLUMN, "", "texto", "x")).toThrow(/Dono inválido/);
    expect(() => toStored(COLUMN, "null", "texto", "x")).toThrow(/Dono inválido/);
  });
});

describe("trava de publicação em produção", () => {
  const verified = (kid: string) => ({ kid, backupVerifiedAt: new Date(), retiredAt: null });

  it("barra quando falta uma chave que ainda abre dados", () => {
    expect(dataKeyProblem([verified(currentKeyId()!)])).toBeNull();
    expect(dataKeyProblem([verified(currentKeyId()!), verified("outra123")])).toMatch(/Falta no servidor a chave de dados outra123/);
    expect(dataKeyProblem([verified(currentKeyId()!), { ...verified("outra123"), retiredAt: new Date() }])).toBeNull();
    configure("", null);
    expect(dataKeyProblem([])).toBeNull();
    expect(dataKeyProblem([verified("outra123")])).toMatch(/Falta no servidor/);
  });

  it("não deixa ligar a proteção sem chave ou sem cópia conferida", () => {
    expect(dataKeyProblem([])).toMatch(/ainda não tem cópia conferida/);
    expect(dataKeyProblem([{ ...verified(currentKeyId()!), backupVerifiedAt: null }])).toMatch(/ainda não tem cópia conferida/);
    configure("ativa", null);
    expect(dataKeyProblem([])).toMatch(/exige DATA_ENCRYPTION_KEY/);
    configure("ligada");
    expect(() => dataKeyProblem([])).toThrow(/DATA_ENCRYPTION precisa ser/);
  });
});
