/**
 * Abre a cópia cifrada das chaves (criada em Administração › Cópias) pelo terminal, para quando não
 * houver navegador à mão. Mostra NOME=valor, pronto para um arquivo .env.
 *
 *   npm run chaves:abrir -- caminho/da/copia.html
 *
 * A senha é pedida na hora, sem aparecer (ou lida de SENHA_DA_COPIA, em automações).
 */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { openKeys, parseKeyFile } from "../src/lib/backup/keys-file";

function askHidden(question: string): Promise<string> {
  process.stderr.write(question);
  const muted = new Writable({ write: (_chunk, _encoding, callback) => callback() });
  const rl = createInterface({ input: process.stdin, output: muted, terminal: Boolean(process.stdin.isTTY) });
  return new Promise((resolve) => {
    rl.question("", (answer) => {
      rl.close();
      process.stderr.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Informe o arquivo: npm run chaves:abrir -- caminho/da/copia.html");
  const parsed = parseKeyFile(readFileSync(file, "utf8"));
  if (!parsed) throw new Error("Este arquivo não é uma cópia das chaves do PROJECT 2027.");
  const values = await openKeys(parsed, process.env.SENHA_DA_COPIA ?? (await askHidden("Senha da cópia: ")));
  if (!values) throw new Error("Senha incorreta ou arquivo alterado.");
  console.error(`# Cópia criada em ${parsed.criadoEm}. Não cole estes valores em conversas, e-mails nem no GitHub.`);
  for (const [name, value] of Object.entries(values)) console.log(`${name}=${value}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
