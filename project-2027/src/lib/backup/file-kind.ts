/**
 * Que arquivo é este? Lê só a parte aberta das cópias de segurança (nada é decifrado nem enviado),
 * para a tela dizer na hora se a pessoa escolheu o arquivo certo. Roda no navegador e no servidor.
 */
export type CopyFileKind = { kind: "chaves" | "banco"; createdAt: string } | { kind: "outro" };

/** Começo de toda cópia do banco (ver db-file.ts). */
export const DATABASE_COPY_MAGIC = "P27BANCO1\n";
/** Bloco com os dados cifrados dentro do .html das chaves (ver keys-file.ts). */
export const KEY_FILE_BLOCK = /<script type="application\/json" id="dados">([\s\S]*?)<\/script>/;
export const KEY_FILE_MAX_BYTES = 200_000;

function createdAt(json: string): string | null {
  try {
    const value = (JSON.parse(json) as { criadoEm?: unknown } | null)?.criadoEm;
    return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
  } catch {
    return null;
  }
}

export async function copyFileKind(file: Blob): Promise<CopyFileKind> {
  const start = DATABASE_COPY_MAGIC.length + 4;
  const head = new Uint8Array(await file.slice(0, start).arrayBuffer());
  if (head.length === start && new TextDecoder().decode(head.subarray(0, DATABASE_COPY_MAGIC.length)) === DATABASE_COPY_MAGIC) {
    const size = new DataView(head.buffer).getUint32(DATABASE_COPY_MAGIC.length);
    const at = size <= 5_000_000 ? createdAt(await file.slice(start, start + size).text()) : null;
    return at ? { kind: "banco", createdAt: at } : { kind: "outro" };
  }
  if (file.size > KEY_FILE_MAX_BYTES) return { kind: "outro" };
  const text = await file.text();
  const block = KEY_FILE_BLOCK.exec(text)?.[1] ?? text;
  const at = block.includes('"p27-chaves"') ? createdAt(block) : null;
  return at ? { kind: "chaves", createdAt: at } : { kind: "outro" };
}
