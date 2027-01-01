import { describe, expect, it } from "vitest";
import { copyHeadline, copySteps, refusalReason, type CopiesStatus } from "@/lib/admin/copy-steps";
import { copyFileKind } from "@/lib/backup/file-kind";
import { keyFilePage, sealKeys } from "@/lib/backup/keys-file";

const when = (at: Date) => at.toISOString().slice(0, 16).replace("T", " ");
const at = (time: string) => new Date(`2026-12-23T${time}:00Z`);
const nothing: CopiesStatus = {
  keys: "nenhuma",
  keysCreatedAt: null,
  keysCreatedCurrent: false,
  keysCheckedAt: null,
  keysCreateRefused: null,
  keysCheckRefused: null,
  dataKeyVerified: false,
  database: "nenhuma",
  databaseCreatedAt: null,
  databaseRows: null,
  databaseAgeDays: null,
  databaseCheckedAt: null,
  databaseCheckedCopyAt: null,
  databaseCheckRefused: null,
};
const view = (s: Partial<CopiesStatus>) => copySteps({ ...nothing, ...s }, when);
/** [chaves criadas, banco criado, chaves conferidas, banco conferido] */
const done = (s: Partial<CopiesStatus>) => view(s).flatMap((step) => step.lines.map((l) => l.done));
const problems = (s: Partial<CopiesStatus>) => view(s).flatMap((step) => step.lines.map((l) => l.problem));

describe("etapas das cópias de segurança", () => {
  it("nada feito: faltam as duas etapas, sem erro inventado", () => {
    expect(done({})).toEqual([false, false, false, false]);
    expect(problems({})).toEqual([null, null, null, null]);
    expect(copyHeadline(view({}))).toBe("Faltam 2 de 2 etapas");
  });

  it("arquivo das chaves criado, conferência recusada e banco esquecido: diz exatamente o que falta", () => {
    // A situação real que motivou esta tela: a pessoa achava que tinha terminado.
    const status: Partial<CopiesStatus> = { keys: "nao_conferida", keysCreatedAt: at("16:21"), keysCreatedCurrent: true, keysCheckRefused: { at: at("19:44"), reason: "senha" } };
    const [save, check] = view(status);
    expect(done(status)).toEqual([true, false, false, false]);
    expect([save.done, check.done]).toEqual([false, false]);
    expect(save.lines[0]).toMatchObject({ label: "Arquivo das chaves", detail: "criado em 2026-12-23 16:21.", problem: null });
    expect(save.lines[1]).toMatchObject({ label: "Cópia do banco", detail: "ainda não foi criada." });
    expect(check.lines[0].problem).toBe("Última tentativa em 2026-12-23 19:44: a senha não abriu o arquivo.");
  });

  it("criar com o token errado aparece na própria etapa", () => {
    expect(view({ keysCreateRefused: { at: at("16:21"), reason: "token" } })[0].lines[0].problem).toMatch(/o token do servidor estava incorreto/);
  });

  it("uma etapa só termina com os dois arquivos", () => {
    const both: Partial<CopiesStatus> = { keys: "nao_conferida", keysCreatedAt: at("16:21"), keysCreatedCurrent: true, database: "nao_conferida", databaseCreatedAt: at("16:22"), databaseRows: 1234 };
    expect(view(both).map((s) => s.done)).toEqual([true, false]);
    expect(copyHeadline(view(both))).toBe("Falta 1 de 2 etapas");
    expect(view(both)[0].lines[1].detail).toBe("criada em 2026-12-23 16:22, com 1.234 registros.");
    expect(view({ ...both, keys: "conferida", keysCheckedAt: at("16:30") }).map((s) => s.done)).toEqual([true, false]);
  });

  it("tudo conferido: acabou, e recusas antigas não voltam a aparecer", () => {
    const status: Partial<CopiesStatus> = {
      keys: "conferida",
      keysCreatedAt: at("10:00"),
      keysCreatedCurrent: true,
      keysCheckedAt: at("10:05"),
      database: "conferida",
      databaseCreatedAt: at("10:10"),
      databaseCheckedAt: at("10:12"),
      databaseCheckedCopyAt: at("10:10"),
      databaseAgeDays: 0,
      databaseCheckRefused: { at: at("10:11"), reason: "arquivo" },
    };
    expect(done(status)).toEqual([true, true, true, true]);
    expect(problems(status)).toEqual([null, null, null, null]);
    expect(copyHeadline(view(status))).toBe("As duas cópias estão guardadas e conferidas");
  });

  it("criar outro arquivo depois de tudo conferido não desfaz o que já estava pronto", () => {
    expect(done({ keys: "conferida", keysCreatedAt: at("12:00"), keysCheckedAt: at("10:00"), database: "conferida", databaseCreatedAt: at("12:00"), databaseCheckedAt: at("10:00"), databaseCheckedCopyAt: at("09:00") })).toEqual([true, true, true, true]);
  });

  it("chaves trocadas e banco com mais de uma semana pedem de novo só o necessário", () => {
    const changed: Partial<CopiesStatus> = { keys: "desatualizada", keysCreatedAt: at("10:00"), keysCheckedAt: at("10:05"), database: "atrasada", databaseCreatedAt: at("09:00"), databaseAgeDays: 9 };
    expect(done(changed)).toEqual([false, false, false, false]);
    expect(view(changed)[0].lines[0].detail).toMatch(/as chaves do servidor mudaram/);
    expect(view(changed)[0].lines[1].detail).toMatch(/Já passou de uma semana/);
    // Arquivo novo criado, falta conferir.
    expect(done({ keys: "desatualizada", keysCreatedAt: at("11:00"), keysCreatedCurrent: true, keysCheckedAt: at("10:05") })).toEqual([true, false, false, false]);
  });

  it("só motivos conhecidos são lidos da auditoria", () => {
    expect(refusalReason("senha")).toBe("senha");
    for (const raw of ["<b>x</b>", "toString", null, undefined, 3]) expect(refusalReason(raw)).toBeNull();
  });
});

describe("reconhecer o arquivo escolhido", () => {
  const file = (parts: BlobPart[]) => new Blob(parts);
  const header = (json: string) => {
    const body = new TextEncoder().encode(json);
    const head = new Uint8Array(14);
    head.set(new TextEncoder().encode("P27BANCO1\n"));
    new DataView(head.buffer).setUint32(10, body.length);
    return [head, body, new Uint8Array(40)];
  };

  it("diz qual é a cópia e de quando ela é", async () => {
    const html = keyFilePage(await sealKeys({ APP_SECRET: "valor" }, "frase longa para o teste 2027", new Date("2026-12-23T16:21:57Z"), 100_000));
    expect(await copyFileKind(file([html]))).toEqual({ kind: "chaves", createdAt: "2026-12-23T16:21:57.000Z" });
    expect(await copyFileKind(file(header('{"criadoEm":"2026-12-24T00:54:22.000Z"}')))).toEqual({ kind: "banco", createdAt: "2026-12-24T00:54:22.000Z" });
  });

  it("qualquer outra coisa é só 'outro arquivo', sem erro", async () => {
    const random = new Uint8Array(2_000).map((_, i) => (i * 37) % 256);
    for (const parts of [[], ["<html>oi</html>"], ["{}"], ["null"], ['{"formato":"p27-chaves"}'], ['{"formato":"p27-chaves","criadoEm":"ontem"}'], [random], ["P27BANCO1\n"], header("isto não é json"), header("null"), ["x".repeat(300_000)]] as BlobPart[][]) {
      expect(await copyFileKind(file(parts))).toEqual({ kind: "outro" });
    }
  });
});
