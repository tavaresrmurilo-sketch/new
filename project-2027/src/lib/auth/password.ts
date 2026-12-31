import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

/**
 * Senhas com scrypt (memory-hard, nativo do Node). Formato armazenado:
 * scrypt$N$r$p$salt$hash (base64).
 */
const N = 32768;
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 128 * N * R * 2;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password.normalize("NFKC"), salt, KEYLEN, { N: n, r, p, maxmem: MAXMEM }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), Number(n), Number(r), Number(p));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Hash fixo usado para igualar o tempo de resposta quando o e-mail não existe. */
export const DUMMY_HASH =
  "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + Buffer.alloc(64).toString("base64");

/** Senhas que passam nas outras regras, mas são as primeiras que um ataque tenta (mundo e Brasil). */
const COMMON = new Set(
  `password1 password12 password123 passw0rd p4ssw0rd qwerty12 qwerty123 qwerty1234 1q2w3e4r 1q2w3e4r5t q1w2e3r4 q1w2e3r4t5 1qaz2wsx zaq12wsx 1qazxsw2 abc12345 abc123456 abcd1234 abcde123
  a1b2c3d4 a1234567 a12345678 a123456789 1234567a 12345678a 123456789a 123456ab 123456abc 12345abc 1234abcd 123abc456 aa123456 aa12345678 asdf1234 asdfgh123 zxcvbnm1 1234qwer 123qweasd qwe123456
  qweasd123 qazwsx123 iloveyou1 iloveyou2 welcome1 welcome123 admin123 admin1234 administrator1 root1234 user1234 letmein1 monkey123 dragon123 football1 baseball1 superman1 batman123 pokemon1
  pokemon123 minecraft1 master123 sunshine1 princess1 test1234 testing123 changeme1 changeme123 senha123 senha1234 senha12345 senha123456 minhasenha1 minhasenha123 123senha mudar123 mudar1234
  123mudar trocar123 teste123 teste1234 teste12345 123teste brasil10 brasil123 brasil2026 brasil2027 flamengo1 flamengo10 flamengo123 corinthians1 corinthians123 palmeiras1 palmeiras123 saopaulo1
  saopaulo123 santos123 gremio123 vasco123 cruzeiro1 cruzeiro123 internacional1 jesus123 jesuscristo1 jesusteamo1 deusefiel1 deusefiel123 deus1234 familia1 familia123 gabriel1 gabriel123 lucas123
  amor1234 teamo123 euteamo1 euteamo123 felicidade1 futebol1 futebol123 estrela1 estrela123 princesa1 princesa123 bemvindo1 bemvindo123 acesso123 usuario1 usuario123 cliente123 celular1 samsung1
  samsung123 iphone123 google123 facebook1 facebook123 instagram1 instagram123 whatsapp1 project2027 projeto2027 nexvita1 nexvita12 nexvita123 nexvita2026 nexvita2027 academia1 academia123 treino123 saude123 saude2027 musculacao1`.split(/\s+/),
);

export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (password.length > 128) return "A senha pode ter no máximo 128 caracteres.";
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Use letras e números na senha.";
  // "Senha@123" e "senha 123" são a mesma tentativa óbvia; "aaaaaaa1" também não protege nada.
  const simple = password.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (COMMON.has(simple) || new Set(simple).size < 4) return "Esta senha é muito comum e fácil de adivinhar. Escolha outra, como três palavras e um número.";
  return null;
}
