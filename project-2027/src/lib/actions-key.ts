import { hkdfSync } from "node:crypto";

/**
 * Chave com que o Next dá nome às ações do servidor (o identificador que cada tela usa para salvar).
 * Sozinho, ele sorteia outra chave a cada 14 dias ou quando o cache da compilação se perde: todos os nomes mudam
 * de uma vez, e quem está com o app aberto durante a publicação não consegue mais salvar. Aqui ela sai do segredo
 * do app por um caminho sem volta: cada ambiente tem a sua, e trocar o segredo troca também os nomes.
 */
export function serverActionsKey(secret: string | undefined): string | undefined {
  const value = secret?.trim();
  if (!value || value.length < 32) return undefined;
  return Buffer.from(hkdfSync("sha256", value, "", "p27:acoes-do-servidor:v1", 32)).toString("base64");
}
