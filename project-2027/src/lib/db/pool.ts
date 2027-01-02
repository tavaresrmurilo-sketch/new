import type { PoolConfig } from "pg";

/**
 * O pg já trata `sslmode=require` como `verify-full` (certificado verificado), mas imprime um
 * aviso a cada conexão porque isso mudará na próxima versão. Deixamos o modo explícito: mesmo
 * comportamento seguro, sem o aviso. Afeta só URLs com `sslmode=require` (ex.: Neon).
 */
export function normalizeConnectionString(url: string): string {
  return url.replace(/([?&])sslmode=require(?=&|$)/i, "$1sslmode=verify-full");
}

/**
 * O endereço passa pelo intermediário de conexões da Neon? Ele aceita milhares de conexões paradas sem ocupar o banco nem
 * impedi-lo de dormir, então o app pode deixar as dele abertas (ver reuse.ts). Num banco acessado direto, não.
 */
export function hasConnectionPooler(url: string): boolean {
  try {
    return /^[^.]+-pooler\./.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * Opções do pool. No servidor da hospedagem (Vercel), poucas conexões: elas ficam abertas quando há um intermediário
 * (`keepOpen`) ou são fechadas depois de 1 s paradas, porque ele só congela depois de fechá-las.
 */
export function poolOptions(url: string, opts: { serverless?: boolean; keepOpen?: boolean } = {}): PoolConfig {
  const serverless = opts.serverless ?? Boolean(process.env.VERCEL);
  return {
    connectionString: normalizeConnectionString(url),
    max: serverless ? 5 : 10,
    // Zero: o pool nunca fecha por conta própria.
    idleTimeoutMillis: serverless ? (opts.keepOpen ? 0 : 1_000) : 10_000,
    // O banco da Neon pode estar "dormindo": acordar leva de meio segundo a alguns segundos.
    connectionTimeoutMillis: 15_000,
  };
}
