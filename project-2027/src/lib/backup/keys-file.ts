/**
 * Cópia cifrada das chaves do servidor: um arquivo .html que abre sem internet em qualquer navegador
 * e mostra os valores só para quem tem a senha escolhida na criação.
 *
 * PBKDF2-HMAC-SHA512 + AES-256-GCM, os dois disponíveis no navegador, no Node e em qualquer
 * linguagem: a cópia continua útil mesmo que este app não exista mais. O formato está descrito em
 * docs/recuperacao-de-desastre.md. Sem "server-only": também é usado por scripts/abrir-chaves.ts.
 */
import { createCipheriv, createDecipheriv, createHash, pbkdf2, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { APP_NAME } from "@/lib/brand";
import { KEY_FILE_BLOCK } from "./file-kind";

const derive = promisify(pbkdf2);

export const KEY_FILE_ITERATIONS = 1_000_000;
export const PASSPHRASE_MIN = 16;

export type KeyFile = {
  formato: "p27-chaves";
  versao: 1;
  criadoEm: string;
  iteracoes: number;
  /** base64url */
  sal: string;
  iv: string;
  /** base64url(dados cifrados | selo de 16 bytes) */
  dados: string;
};

export type KeyValues = Record<string, string>;

const normalize = (passphrase: string) => passphrase.trim().normalize("NFKC");

/** Motivo para recusar uma senha (null = aceita). */
export function passphraseProblem(raw: string): string | null {
  const passphrase = normalize(raw);
  if (passphrase.length < PASSPHRASE_MIN) return `Use uma senha com pelo menos ${PASSPHRASE_MIN} caracteres.`;
  if (passphrase.length > 200) return "Use uma senha com até 200 caracteres.";
  if (new Set(passphrase.toLowerCase()).size < 8) return "Essa senha se repete demais. Use o botão “Gerar senha” ou uma frase com várias palavras.";
  return null;
}

/** Tudo o que não é segredo entra no selo: trocar a data, o sal ou as iterações invalida o arquivo. */
const header = (f: Omit<KeyFile, "dados">) => Buffer.from([f.formato, f.versao, f.criadoEm, f.iteracoes, f.sal, f.iv].join("|"), "utf8");

async function fileKey(passphrase: string, salt: string, iterations: number): Promise<Buffer> {
  return derive(normalize(passphrase), Buffer.from(salt, "base64url"), iterations, 32, "sha512");
}

export async function sealKeys(values: KeyValues, passphrase: string, now = new Date(), iterations = KEY_FILE_ITERATIONS): Promise<KeyFile> {
  const problem = passphraseProblem(passphrase);
  if (problem) throw new Error(problem);
  const meta = { formato: "p27-chaves", versao: 1, criadoEm: now.toISOString(), iteracoes: iterations, sal: randomBytes(16).toString("base64url"), iv: randomBytes(12).toString("base64url") } as const;
  const cipher = createCipheriv("aes-256-gcm", await fileKey(passphrase, meta.sal, iterations), Buffer.from(meta.iv, "base64url"));
  cipher.setAAD(header(meta));
  const data = Buffer.concat([cipher.update(JSON.stringify(values), "utf8"), cipher.final(), cipher.getAuthTag()]);
  return { ...meta, dados: data.toString("base64url") };
}

/** Valores guardados, ou null quando a senha está errada ou o arquivo foi alterado. */
export async function openKeys(file: KeyFile, passphrase: string): Promise<KeyValues | null> {
  const raw = Buffer.from(file.dados, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", await fileKey(passphrase, file.sal, file.iteracoes), Buffer.from(file.iv, "base64url"), { authTagLength: 16 });
  decipher.setAAD(header(file));
  decipher.setAuthTag(raw.subarray(raw.length - 16));
  try {
    const values: unknown = JSON.parse(Buffer.concat([decipher.update(raw.subarray(0, raw.length - 16)), decipher.final()]).toString("utf8"));
    if (typeof values !== "object" || values === null) return null;
    return Object.fromEntries(Object.entries(values).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return null;
  }
}

const B64 = /^[A-Za-z0-9_-]+$/;

/** Lê o arquivo .html (ou só o bloco JSON dele). null = não é uma cópia válida. */
export function parseKeyFile(text: string): KeyFile | null {
  const block = KEY_FILE_BLOCK.exec(text)?.[1] ?? text;
  let data: Partial<Record<keyof KeyFile, unknown>>;
  try {
    data = JSON.parse(block) as typeof data;
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || data.formato !== "p27-chaves" || data.versao !== 1) return null;
  const { criadoEm, iteracoes, sal, iv, dados } = data;
  if (typeof criadoEm !== "string" || Number.isNaN(Date.parse(criadoEm))) return null;
  // Limites: um arquivo adulterado não pode pedir horas de cálculo ao servidor nem enfraquecer a senha.
  if (typeof iteracoes !== "number" || !Number.isInteger(iteracoes) || iteracoes < 100_000 || iteracoes > 5_000_000) return null;
  const b64 = (v: unknown, bytes: number) => typeof v === "string" && B64.test(v) && Buffer.from(v, "base64url").length === bytes;
  if (!b64(sal, 16) || !b64(iv, 12)) return null;
  if (typeof dados !== "string" || !B64.test(dados) || dados.length < 30 || dados.length > 100_000) return null;
  return { formato: "p27-chaves", versao: 1, criadoEm, iteracoes, sal: sal as string, iv: iv as string, dados };
}

/* --------------------------- Página que se abre sozinha -------------------- */

/** Roda dentro do arquivo, sem rede. Escrito para navegadores comuns, sem dependências. */
const OPENER = `(function () {
  "use strict";
  var d = JSON.parse(document.getElementById("dados").textContent);
  var msg = document.getElementById("msg"), out = document.getElementById("valores"), senha = document.getElementById("senha");
  function bytes(s) {
    var x = atob(s.replace(/-/g, "+").replace(/_/g, "/")), u = new Uint8Array(x.length);
    for (var i = 0; i < x.length; i++) u[i] = x.charCodeAt(i);
    return u;
  }
  function campo(nome, valor, linhas) {
    var s = document.createElement("section"), h = document.createElement("h2"), t = document.createElement("textarea"), b = document.createElement("button");
    h.textContent = nome;
    t.readOnly = true; t.rows = linhas; t.value = valor; t.setAttribute("aria-label", nome);
    b.type = "button"; b.textContent = "Copiar";
    b.addEventListener("click", function () {
      t.focus(); t.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      if (ok) b.textContent = "Copiado";
      else if (navigator.clipboard) navigator.clipboard.writeText(valor).then(function () { b.textContent = "Copiado"; });
    });
    s.appendChild(h); s.appendChild(t); s.appendChild(b); out.appendChild(s);
  }
  document.getElementById("abrir").addEventListener("submit", function (e) {
    e.preventDefault();
    out.textContent = "";
    if (!window.crypto || !crypto.subtle) {
      msg.textContent = "Este aplicativo não consegue abrir a cópia. Abra o arquivo no Chrome, Edge, Firefox ou Safari de um computador, ou use o comando do guia de recuperação.";
      return;
    }
    msg.textContent = "Abrindo…";
    var enc = new TextEncoder(), sal = bytes(d.sal), iv = bytes(d.iv);
    crypto.subtle.importKey("raw", enc.encode(senha.value.trim().normalize("NFKC")), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-512", salt: sal, iterations: d.iteracoes }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      })
      .then(function (chave) {
        var selo = enc.encode([d.formato, d.versao, d.criadoEm, d.iteracoes, d.sal, d.iv].join("|"));
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv, additionalData: selo, tagLength: 128 }, chave, bytes(d.dados));
      })
      .then(function (aberto) {
        var v = JSON.parse(new TextDecoder().decode(aberto)), nomes = Object.keys(v);
        senha.value = "";
        msg.textContent = "Cópia aberta: " + nomes.length + " valores. Feche esta página quando terminar.";
        nomes.forEach(function (n) { campo(n, v[n], 2); });
        campo("Todos de uma vez (formato .env)", nomes.map(function (n) { return n + "=" + v[n]; }).join("\\n"), 6);
      })
      .catch(function () { msg.textContent = "Senha incorreta ou arquivo alterado."; });
  });
})();`;

const STYLE = `:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;font:18px/1.5 "Times New Roman",Times,Tinos,serif;background:#fff;color:#020245}main{max-width:640px;margin:0 auto;padding:32px 20px}h1{font-size:28px;line-height:1.15;margin:0 0 4px}h2{font-size:14px;margin:0 0 6px;font-family:ui-monospace,Menlo,Consolas,monospace;word-break:break-all}p{margin:0 0 14px}.leve{color:#353c78;font-size:16px}label{display:block;font-size:16px;font-weight:600;margin-bottom:6px}input,textarea{width:100%;font:inherit;padding:12px;border:1px solid #6faefc;border-radius:12px;background:#fff;color:inherit}textarea{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;resize:vertical}button{font:inherit;font-weight:700;margin-top:10px;padding:11px 18px;border:0;border-radius:12px;background:#028507;color:#fff}section{margin-top:18px;padding:16px;border:1px solid #93c5fd;border-radius:16px;background:#f4f9fe}form{margin:20px 0}@media(prefers-color-scheme:dark){body{background:#04051f;color:#f3f6ff}.leve{color:#a9b4dc}input,textarea,section{background:#090c30;border-color:#2b45a0}}`;

const when = (iso: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

/** Página completa, em um arquivo só. A política de conteúdo bloqueia qualquer acesso à rede. */
export function keyFilePage(file: KeyFile): string {
  const hash = createHash("sha256").update(OPENER, "utf8").digest("base64");
  const data = JSON.stringify(file).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>Cópia cifrada das chaves · ${APP_NAME}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Cópia cifrada das chaves</h1>
<p class="leve">${APP_NAME} · criada em ${when(file.criadoEm)} (horário de Brasília)</p>
<p>Só abre com a senha escolhida na criação. Funciona sem internet e não envia nada para lugar nenhum. Guarde a senha em outro lugar: sem ela, este arquivo não serve para nada.</p>
<p class="leve">Abrir aqui é para uma emergência e não avisa o painel. Para registrar que esta cópia está boa, use Administração › Cópias › Conferir o arquivo das chaves.</p>
<form id="abrir">
<label for="senha">Senha da cópia</label>
<input id="senha" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required>
<button type="submit">Abrir cópia</button>
</form>
<p id="msg" role="status"></p>
<div id="valores"></div>
</main>
<script type="application/json" id="dados">${data}</script>
<script>${OPENER}</script>
</body>
</html>
`;
}
