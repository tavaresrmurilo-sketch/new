import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, matchTotp, newRecoveryCode, normalizeRecoveryCode, normalizeTotp, otpauthUri, totpAt, totpStep } from "@/lib/auth/totp";
import { redactSensitive, safeErrorMessage, safePath } from "@/lib/safe-log";

describe("TOTP (RFC 6238)", () => {
  // Vetores de teste da RFC 6238 (SHA-1, segredo "12345678901234567890"), com 8 dígitos.
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  it("bate com os vetores oficiais", () => {
    expect(totpAt(secret, totpStep(59_000), 8)).toBe("94287082");
    expect(totpAt(secret, totpStep(1_111_111_109_000), 8)).toBe("07081804");
    expect(totpAt(secret, totpStep(1_234_567_890_000), 8)).toBe("89005924");
    expect(totpAt(secret, totpStep(2_000_000_000_000), 8)).toBe("69279037");
    expect(totpAt(secret, totpStep(59_000))).toBe("287082");
  });
  it("base32 vai e volta", () => {
    expect(base32Decode(base32Encode(Buffer.from("PROJECT 2027"))).toString()).toBe("PROJECT 2027");
  });
  it("aceita ±30 s, recusa código fora da janela e reuso do mesmo intervalo", () => {
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    expect(matchTotp(secret, totpAt(secret, step), now, null)).toBe(step);
    expect(matchTotp(secret, totpAt(secret, step - 1), now, null)).toBe(step - 1);
    expect(matchTotp(secret, totpAt(secret, step + 1), now, null)).toBe(step + 1);
    expect(matchTotp(secret, totpAt(secret, step + 3), now, null)).toBeNull();
    expect(matchTotp(secret, totpAt(secret, step), now, step)).toBeNull();
    expect(matchTotp(secret, "abc", now, null)).toBeNull();
  });
  it("formatos de código e endereço do QR", () => {
    expect(normalizeTotp(" 123 456 ")).toBe("123456");
    expect(normalizeTotp("12345")).toBeNull();
    const code = newRecoveryCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    expect(normalizeRecoveryCode(code.toLowerCase())).toBe(code.replace("-", ""));
    expect(otpauthUri("ABCD", "adm@example.com")).toBe("otpauth://totp/PROJECT%202027:adm%40example.com?secret=ABCD&issuer=PROJECT+2027&algorithm=SHA1&digits=6&period=30");
  });
});

describe("registros sem dados pessoais", () => {
  it("tira valores de consultas, e-mails e tokens", () => {
    const err = new Error("Failed query: select 1 where email = $1\nparams: ana@example.com");
    expect(safeErrorMessage(err)).toBe("Failed query: select 1 where email = $1\nparams: [omitidos]");
    expect(redactSensitive("token=4f8c0b8d2a9e4c7f9a1b3c5d7e9f1a2b3c4d5e6f para x@y.com")).toBe("token=[token] para [e-mail]");
    expect(redactSensitive('constraint "workout_sets_session_id_workout_sessions_id_fk"')).toContain("workout_sets_session_id_workout_sessions_id_fk");
    expect(safePath("/instrutor/abc123DEF456ghi789?x=1")).toBe("/instrutor/[token]");
  });
});

describe("painel administrativo", () => {
  it("toda página, rota e arquivo de ações do painel chama requireAdmin (não só o layout)", () => {
    const pages = globSync("src/app/admin/**/page.tsx").filter((f) => !f.includes("/ativar/"));
    expect(pages.length).toBeGreaterThan(10);
    for (const file of pages) expect(readFileSync(file, "utf8"), file).toMatch(/requireAdmin\(/);
    for (const file of ["src/app/admin/actions.ts", "src/app/admin/mfa-actions.ts"]) {
      const actions = readFileSync(file, "utf8");
      const exported = [...actions.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
      expect(exported.length, file).toBeGreaterThan(5);
      for (const name of exported) {
        const body = actions.slice(actions.indexOf(`export async function ${name}(`)).slice(0, 700);
        expect(body, name).toMatch(/requireAdmin\(|getSession\(/);
      }
    }
  });
});
