import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { KEY_FILE_ITERATIONS, keyFilePage, openKeys, parseKeyFile, passphraseProblem, sealKeys } from "@/lib/backup/keys-file";

const PASS = "frase longa com acentuação 2027";
const VALUES = { APP_SECRET: "valor-secreto-do-app", DATA_ENCRYPTION_KEY: "q83vEjRWeJCrze8SNFZ4kKvN7xI0VniQq83vEjRWeJA=" };
const FAST = 100_000;

describe("cópia cifrada das chaves", () => {
  it("vai e volta pelo arquivo .html, sem nenhum valor legível dentro dele", async () => {
    const html = keyFilePage(await sealKeys(VALUES, PASS, new Date("2026-12-22T18:00:00Z"), FAST));
    for (const v of [...Object.values(VALUES), PASS, ...Object.keys(VALUES)]) expect(html).not.toContain(v);
    expect(html).toContain("criada em 22 de dezembro de 2026 às 15:00");
    const file = parseKeyFile(html)!;
    expect(await openKeys(file, PASS)).toEqual(VALUES);
    // Espaços nas pontas e a forma de digitar o acento não atrapalham (iPhone e Windows diferem).
    expect(await openKeys(file, ` ${PASS.normalize("NFD")} `)).toEqual(VALUES);
  });

  it("senha errada ou qualquer campo alterado não abre", async () => {
    const file = await sealKeys(VALUES, PASS, new Date(), FAST);
    expect(await openKeys(file, `${PASS}!`)).toBeNull();
    expect(await openKeys({ ...file, criadoEm: "2020-01-01T00:00:00.000Z" }, PASS)).toBeNull();
    expect(await openKeys({ ...file, iteracoes: FAST + 1 }, PASS)).toBeNull();
    expect(await openKeys({ ...file, dados: file.dados.slice(0, -4) + "AAAA" }, PASS)).toBeNull();
  });

  it("cada cópia é diferente, mesmo com a mesma senha", async () => {
    const [a, b] = await Promise.all([sealKeys(VALUES, PASS, new Date(0), FAST), sealKeys(VALUES, PASS, new Date(0), FAST)]);
    expect(a.sal).not.toBe(b.sal);
    expect(a.iv).not.toBe(b.iv);
    expect(a.dados).not.toBe(b.dados);
  });

  it("o cálculo da senha é caro o bastante (padrão)", () => {
    // OWASP recomenda pelo menos 210 mil para PBKDF2-HMAC-SHA512.
    expect(KEY_FILE_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });

  it("recusa arquivos que não são cópias ou que pedem um cálculo absurdo", async () => {
    const file = await sealKeys(VALUES, PASS, new Date(), FAST);
    expect(parseKeyFile(JSON.stringify(file))).toEqual(file);
    for (const bad of ["", "<html></html>", "[]", "null", "{}", JSON.stringify({ ...file, formato: "outro" }), JSON.stringify({ ...file, iteracoes: 4_000_000_000 }), JSON.stringify({ ...file, iteracoes: 1 }), JSON.stringify({ ...file, sal: "AA" }), JSON.stringify({ ...file, dados: "<script>" })]) {
      expect(parseKeyFile(bad), bad.slice(0, 40)).toBeNull();
    }
  });

  it("senhas fracas são recusadas com o motivo", () => {
    expect(passphraseProblem("curta")).toMatch(/16 caracteres/);
    expect(passphraseProblem("aaaaaaaaaaaaaaaaaaaaaaaa")).toMatch(/repete demais/);
    expect(passphraseProblem("121212121212121212")).toMatch(/repete demais/);
    expect(passphraseProblem("x".repeat(201))).toMatch(/200 caracteres/);
    expect(passphraseProblem("KJ7PQ-9XWMT-4RHVN-C2FGD-8SBYL")).toBeNull();
    expect(passphraseProblem(PASS)).toBeNull();
  });

  it("a página não acessa a rede: política de conteúdo com o resumo exato do programa", async () => {
    const html = keyFilePage(await sealKeys(VALUES, PASS, new Date(), FAST));
    const script = /<\/script>\n<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    const hash = createHash("sha256").update(script, "utf8").digest("base64");
    expect(html).toContain(`default-src 'none'; script-src 'sha256-${hash}'`);
    expect(html).not.toMatch(/https?:\/\/|fetch\(|XMLHttpRequest|src=|href=/);
  });
});
