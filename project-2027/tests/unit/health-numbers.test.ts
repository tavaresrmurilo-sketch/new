import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Sealed } from "@/lib/data-crypto";
import { bodyColumns, bodyOf, checkinColumns, openCheckin, openSleep, sleepColumns } from "@/lib/health-numbers";

/** Peso, altura, sono e check-in: a mesma leitura com a criptografia ligada, desligada ou no meio da troca. */
const ANA = "11111111-1111-4111-8111-111111111111";
const BIA = "22222222-2222-4222-8222-222222222222";
const saved = { mode: process.env.DATA_ENCRYPTION, key: process.env.DATA_ENCRYPTION_KEY };
const mode = (value: string) => void (process.env.DATA_ENCRYPTION = value);

beforeEach(() => void (process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64")));
afterEach(() => {
  process.env.DATA_ENCRYPTION = saved.mode;
  process.env.DATA_ENCRYPTION_KEY = saved.key;
});

const sleep = { bedtime: "23:10", wakeTime: "06:40", durationMin: 450, quality: 4 };
const answers = { energy: 5, soreness: 1, mood: 4, stress: 2, pain: true };
const row = { id: "x", userId: ANA, date: "2026-12-22", createdAt: new Date(0) };

describe("gravação", () => {
  it("ativa: lacra os números e esvazia as colunas comuns", () => {
    mode("ativa");
    const body = bodyColumns(ANA, { weightKg: 70.5, heightCm: 172 });
    expect(body).toMatchObject({ weightKg: null, heightCm: null, body: expect.any(Sealed) });
    expect(sleepColumns(ANA, sleep)).toMatchObject({ bedtime: "", wakeTime: "", durationMin: 0, quality: 0, details: expect.any(Sealed) });
    expect(checkinColumns(ANA, answers)).toMatchObject({ energy: 0, soreness: 0, mood: 0, stress: 0, pain: false, answers: expect.any(Sealed) });
    expect(body.body!.open(ANA)).toEqual({ weightKg: 70.5, heightCm: 172 });
    expect(() => body.body!.open(BIA)).toThrow(/outra pessoa/);
    // Sem nada informado não há o que proteger.
    expect(bodyColumns(ANA, { weightKg: null, heightCm: null })).toEqual({ weightKg: null, heightCm: null, body: null });
  });

  it("desligada ou em desfazer: números nas colunas comuns e campo lacrado vazio", () => {
    for (const value of ["", "desfazer"]) {
      mode(value);
      expect(bodyColumns(ANA, { weightKg: 70.5, heightCm: null })).toEqual({ weightKg: 70.5, heightCm: null, body: null });
      expect(sleepColumns(ANA, sleep)).toEqual({ ...sleep, details: null });
      expect(checkinColumns(ANA, answers)).toEqual({ ...answers, answers: null });
    }
  });
});

describe("leitura", () => {
  it("a mesma linha nos dois formatos, sem o campo lacrado", () => {
    for (const value of ["ativa", ""]) {
      mode(value);
      expect(openSleep(ANA, { ...row, ...sleepColumns(ANA, sleep), notes: null })).toEqual({ ...row, ...sleep, notes: null });
      expect(openCheckin(ANA, { ...row, ...checkinColumns(ANA, answers), painNotes: null, notes: null })).toEqual({ ...row, ...answers, painNotes: null, notes: null });
      expect(bodyOf(ANA, bodyColumns(ANA, { weightKg: null, heightCm: 180 }))).toEqual({ weightKg: null, heightCm: 180 });
    }
  });

  it("linha de outra pessoa não abre", () => {
    mode("ativa");
    expect(() => openSleep(BIA, { ...row, ...sleepColumns(ANA, sleep), notes: null })).toThrow(/outra pessoa/);
    expect(() => bodyOf(BIA, bodyColumns(ANA, { weightKg: 70, heightCm: 172 }))).toThrow(/outra pessoa/);
  });

  it("coluna comum preenchida vence: foi gravada depois, por uma versão anterior do app", () => {
    mode("ativa");
    const old = sleepColumns(ANA, sleep);
    expect(openSleep(ANA, { ...row, ...old, bedtime: "22:00", wakeTime: "06:00", durationMin: 480, quality: 3, notes: null })).toMatchObject({ bedtime: "22:00", durationMin: 480, quality: 3 });
  });
});
