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

  it("um texto enorme na mensagem do banco não trava o registro, e o endereço cortado não aparece", () => {
    const start = performance.now();
    const line = safeErrorMessage({ message: "erro", cause: { message: `invalid input syntax for type uuid: "${"-".repeat(1_000_000)}"` } });
    expect(line.length).toBeLessThanOrEqual(500);
    expect(safePath(`/${"-".repeat(1_000_000)}`)!.length).toBeLessThanOrEqual(200);
    expect(safeErrorMessage({ message: `${"4f8c0b8d2a9e4c7f9a1b3c5d7e9f1a2b3c4d5e6f ".repeat(48)} ${"x".repeat(8)} pessoa.teste@example.com` })).not.toContain("pessoa");
    expect(performance.now() - start).toBeLessThan(500);
  });
});

/**
 * Cada tela, rota e ação confere sozinha quem está pedindo. O layout e o middleware não bastam: o Next.js
 * pode montar a tela sem rodar o layout, e o middleware só vê se existe um cookie. Estes testes leem todos os
 * arquivos: uma tela, rota ou ação nova sem a própria checagem reprova aqui.
 */
describe("cada tela, rota e ação confere o acesso por conta própria", () => {
  const read = (file: string) => readFileSync(file, "utf8");
  const exportedFunctions = (code: string) =>
    [...code.matchAll(/export (?:async function|const) (\w+)/g)].map((m) => ({ name: m[1]!, body: code.slice(m.index).split(/\n}\n/)[0]! }));

  /** Funções exportadas que não passam pela checagem, nem direto nem por outra função do mesmo arquivo. */
  const without = (proof: RegExp, file: string): string[] => {
    const code = read(file);
    const all = [...code.matchAll(/^(?:export )?async function (\w+)[^\n]*(?:\n(?!}).*)*/gm)].map((m) => ({ name: m[1]!, body: m[0] }));
    const guarded = new Set(all.filter((f) => proof.test(f.body)).map((f) => f.name));
    for (let size = -1; size !== guarded.size; ) {
      size = guarded.size;
      for (const f of all) if ([...guarded].some((name) => f.body.includes(` ${name}(`))) guarded.add(f.name);
    }
    return exportedFunctions(code).map((f) => f.name).filter((name) => !guarded.has(name));
  };

  it("todas as páginas do painel exigem um administrador", () => {
    const pages = globSync("src/app/admin/**/page.tsx").filter((f) => !f.includes("/ativar/"));
    expect(pages.length).toBeGreaterThan(10);
    for (const file of pages) expect(read(file), file).toMatch(/await requireAdmin\(/);
  });

  it("abrir uma página do painel com dados de pessoas fica registrado; as outras não têm esses dados", () => {
    const WITHOUT_PEOPLE = ["comunicados", "copias", "dispositivos", "planos", "versoes"].map((name) => `src/app/admin/(painel)/${name}/page.tsx`);
    const pages = globSync("src/app/admin/(painel)/**/page.tsx");
    const silent = pages.filter((file) => !/await logAdminView\(/.test(read(file)));
    expect(silent.sort()).toEqual([...WITHOUT_PEOPLE, "src/app/admin/(painel)/page.tsx"].sort());
    // Nenhuma delas lê e-mail, nome ou outro campo pessoal da tabela de contas.
    for (const file of silent) expect(read(file), file).not.toMatch(/users\.(?:email|name|birthDate|guardian)|from\(users\)/);
  });

  it("todas as ações do painel exigem um administrador na primeira linha", () => {
    const files = globSync("src/app/admin/**/*actions.ts");
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) {
      for (const { name, body } of exportedFunctions(read(file))) {
        // Ativação do primeiro administrador: exige login e o token do servidor (testada em admin.test.ts).
        // adminOrConfirm devolve null quando falta confirmar a identidade: a linha seguinte precisa parar ali.
        const guard = name === "claimFirstAdmin" ? /await getSession\(\)/ : /^[^\n]*\n\s*(?:(?:const admin = )?await requireAdmin\(|const admin = await adminOrConfirm\(\w+\);\n\s*if \(!admin\) return )/;
        expect(body, `${file}: ${name}`).toMatch(guard);
      }
    }
  });

  it("todas as telas do app exigem login; as exceções são conteúdo público", () => {
    const PUBLIC = ["src/app/(app)/ajuda/contato/page.tsx", "src/app/(app)/recuperacao/mobilidade/[slug]/page.tsx"];
    const pages = globSync(["src/app/(app)/**/page.tsx", "src/app/familia/**/page.tsx", "src/app/onboarding/**/page.tsx"]);
    expect(pages.length).toBeGreaterThan(35);
    const open = pages.filter((file) => !/await (?:requireUser|requireProfile|requireGuardian|getContext|getSession)\(/.test(read(file)));
    expect(open.sort()).toEqual(PUBLIC);
  });

  it("todas as ações do app exigem login ou uma prova própria (link do profissional, convite do responsável)", () => {
    const files = globSync("src/app/**/*actions.ts").filter((f) => !/\/admin\/|\(auth\)\/(?:actions|acesso-actions)\.ts/.test(f));
    // Conta criada a partir do convite: quem confere o convite é o serviço da família (familia.test.ts).
    const PROVED_INSIDE = ["createGuardianAccountAction"];
    expect(files.length).toBeGreaterThan(12);
    const PROOF = /require(?:ActionUser|Guardian)\(|get(?:Action)?Context\(|getSession\(|resolveShareLink\(|peekFamilyInvite\(/;
    for (const file of files) expect(without(PROOF, file).filter((name) => !PROVED_INSIDE.includes(name)), file).toEqual([]);
  });

  it("todas as ações do app contam no teto diário de alterações, menos as que têm limite próprio", () => {
    const OWN_LIMIT = [
      "changePassword",
      "deleteAccount",
      "inviteGuardianToPanel",
      "logoutEverywhere",
      "resendGuardianEmail",
      "resendVerificationEmail",
      "revokeOtherSessions",
      "revokeSession",
      "searchFoodsAction", // chamada a cada letra digitada; não grava nada
      "sendConfirmationCode",
      "unlinkGoogleLogin",
    ];
    const files = globSync(["src/app/(app)/**/*actions.ts", "src/app/familia/**/*actions.ts", "src/app/onboarding/**/*actions.ts"]);
    expect(files.length).toBeGreaterThan(14);
    expect(files.flatMap((file) => without(/requireActionUser\(|getActionContext\(/, file)).sort()).toEqual(OWN_LIMIT);
  });

  it("ações que acumulam textos longos contam o tamanho deles no teto diário", () => {
    // Gostos alimentares: trocam o texto da própria conta, não acumulam.
    const REPLACED = ["src/app/(app)/ajustes/actions.ts", "src/app/onboarding/actions.ts"];
    const LONG_TEXT = /zOptionalText\((?:\)|[1-9][\d_]{3,}\))|z\.string\((?:(?!z\.)[^\n])*?\.max\([1-9][\d_]{3,}/;
    const long = globSync(["src/app/(app)/**/*actions.ts", "src/app/onboarding/**/*actions.ts"]).filter((file) => LONG_TEXT.test(read(file)));
    expect(long).toHaveLength(7);
    expect(long.filter((file) => !read(file).includes("countText(")).sort()).toEqual(REPLACED);
  });

  it("todas as rotas têm dono: sessão, administrador, segredo do servidor ou, de propósito, públicas", () => {
    const PUBLIC = [
      "src/app/api/auth/google/route.ts", // começa o login com Google
      "src/app/api/health/route.ts", // situação do servidor, sem dados
      "src/app/api/metricas/landing/route.ts", // contagem anônima da página inicial
      "src/app/convite/[codigo]/route.ts", // link de indicação
    ];
    const routes = globSync("src/app/**/route.ts");
    expect(routes.length).toBeGreaterThan(20);
    const open = routes.filter((file) => !/await (?:getSession|checkAdmin)\(|cronAuthorized\(|safeEqual\(/.test(read(file)));
    expect(open.sort()).toEqual(PUBLIC);
    // Rotas que mudam algo com o cookie da sessão também conferem a origem do pedido (CSRF).
    const writes = routes.filter((file) => /export async function (?:POST|PUT|PATCH|DELETE)/.test(read(file)) && /getSession\(|checkAdmin\(/.test(read(file)));
    expect(writes.length).toBeGreaterThan(5);
    expect(writes.filter((file) => !/sameOrigin\(/.test(read(file)))).toEqual([]);
  });
});
