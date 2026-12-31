// Fim da compilação: deixa no registro uma "impressão" da chave e dos identificadores das ações do servidor.
// Mesma chave da publicação anterior: quem estiver com o app aberto continua salvando durante a troca de versão.
// (docs/versao-1.2.md, "Versão 1.2.1".) As impressões não revelam a chave nem os identificadores.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const print = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);

try {
  const { node, encryptionKey } = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8"));
  const ids = Object.keys(node).sort();
  console.log(`Ações do servidor: ${ids.length} | chave ${print(encryptionKey)} | identificadores ${print(ids.join("\n"))}`);
} catch (error) {
  // É só uma informação: não impede a publicação.
  console.warn("Ações do servidor: não foi possível ler os identificadores.", error instanceof Error ? error.message : error);
}
