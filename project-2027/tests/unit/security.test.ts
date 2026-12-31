import { afterEach, describe, expect, it, vi } from "vitest";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { decrypt, encrypt, hashToken, safeEqual } from "@/lib/crypto";
import { hashShareToken, newShareToken, resolveShareLink } from "@/lib/share-links";
import { isPushServiceEndpoint } from "@/lib/push-endpoints";

describe("senhas", () => {
  it("hash scrypt confere a senha certa e recusa a errada", async () => {
    const stored = await hashPassword("salto2027ok");
    expect(stored.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("salto2027ok", stored)).toBe(true);
    expect(await verifyPassword("salto2027OK", stored)).toBe(false);
    expect(await verifyPassword("x", "formato-invalido")).toBe(false);
  });

  it("recusa as senhas mais comuns, mesmo enfeitadas, e as repetitivas", () => {
    for (const p of ["Senha@123", "senha 1234", "Brasil2026", "q1w2e3r4", "PROJECT-2027", "aaaaaaa1", "Password.123"]) expect(passwordProblem(p), p).toMatch(/muito comum/);
    for (const p of ["senha-forte-2027", "tres cavalos azuis 7", "Teste123456x"]) expect(passwordProblem(p), p).toBeNull();
  });

  it("exige tamanho mínimo, letras e números", () => {
    expect(passwordProblem("curta1")).toMatch(/8 caracteres/);
    expect(passwordProblem("somenteletras")).toMatch(/letras e números/);
    expect(passwordProblem("letras123")).toBeNull();
  });
});

describe("criptografia dos tokens guardados", () => {
  it("AES-256-GCM: ida e volta, e detecta adulteração", () => {
    const sealed = encrypt("refresh-token-do-google");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("refresh-token");
    expect(decrypt(sealed)).toBe("refresh-token-do-google");
    const [v, iv, tag, data] = sealed.split(".");
    // Um único bit trocado em cada parte já basta. (Trocar letras do base64 podia, por acaso, dar no mesmo texto.)
    const flip = (part: string) => {
      const bytes = Buffer.from(part, "base64url");
      bytes[0]! ^= 1;
      return bytes.toString("base64url");
    };
    for (const parts of [[v, flip(iv!), tag, data], [v, iv, flip(tag!), data], [v, iv, tag, flip(data!)]]) expect(() => decrypt(parts.join("."))).toThrow();
    // O selo de integridade tem sempre 16 bytes: um pedaço dele, mais fácil de adivinhar, não é aceito.
    for (const size of [4, 8, 12, 15]) expect(() => decrypt([v, iv, Buffer.from(tag!, "base64url").subarray(0, size).toString("base64url"), data].join("."))).toThrow();
  });

  it("hash de token determinístico e comparação segura", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe(hashToken("abd"));
    expect(safeEqual("igual", "igual")).toBe(true);
    expect(safeEqual("igual", "outro")).toBe(false);
  });
});

describe("links do instrutor", () => {
  it("token de 32 bytes aleatórios; no banco fica só o SHA-256", () => {
    const token = newShareToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newShareToken()).not.toBe(token);
    expect(hashShareToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("token com formato inválido é recusado sem consultar o banco", async () => {
    expect(await resolveShareLink("abc")).toBeNull();
    expect(await resolveShareLink("../../etc/passwd")).toBeNull();
  });
});

describe("autorização dos crons", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("exige o CRON_SECRET no cabeçalho Authorization", async () => {
    const { cronAuthorized } = await import("@/lib/cron-auth");
    const req = (auth?: string) => new Request("https://app.test/api/cron/reminders", { headers: auth ? { authorization: auth } : {} });
    vi.stubEnv("CRON_SECRET", "");
    expect(cronAuthorized(req("Bearer x"))).toBe("missing_secret");
    vi.stubEnv("CRON_SECRET", "segredo-de-teste-123");
    expect(cronAuthorized(req())).toBe("denied");
    expect(cronAuthorized(req("Bearer errado"))).toBe("denied");
    expect(cronAuthorized(req("segredo-de-teste-123"))).toBe("denied");
    expect(cronAuthorized(req("Bearer segredo-de-teste-123"))).toBe("ok");
  });
});

describe("endereços de notificação push", () => {
  it("aceita os serviços de push dos navegadores", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc123",
      "https://fcm.googleapis.com/wp/abc123",
      "https://android.googleapis.com/gcm/send/abc",
      "https://web.push.apple.com/QGq2abc",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
      "https://wns2-bl2p.notify.windows.com/w/?token=BQYAAA",
    ]) {
      expect(isPushServiceEndpoint(endpoint), endpoint).toBe(true);
    }
  });

  it("recusa qualquer outro endereço", () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evil.example/fcm.googleapis.com",
      "https://localhost:8443/push",
      "https://user:pass@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://169.254.169.254/latest",
      "não é endereço",
    ]) {
      expect(isPushServiceEndpoint(endpoint), endpoint).toBe(false);
    }
  });
});
