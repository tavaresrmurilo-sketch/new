import type { PoolConfig } from "pg";

/**
 * O pg já trata `sslmode=require` como `verify-full` (certificado verificado), mas imprime um
 * aviso a cada conexão porque isso mudará na próxima versão. Deixamos o modo explícito: mesmo
 * comportamento seguro, sem o aviso. Afeta só URLs com `sslmode=require` (ex.: Neon).
 */
export function normalizeConnectionString(url: string): string {
  return url.replace(/([?&])sslmode=require(?=&|$)/i, "$1sslmode=verify-full");
}

/** Opções do pool. Em funções serverless (Vercel), poucas conexões e fechamento rápido das ociosas. */
export function poolOptions(url: string, opts: { serverless?: boolean } = {}): PoolConfig {
  const serverless = opts.serverless ?? Boolean(process.env.VERCEL);
  return {
    connectionString: normalizeConnectionString(url),
    max: serverless ? 5 : 10,
    idleTimeoutMillis: serverless ? 5_000 : 10_000,
    // O banco da Neon pode estar "dormindo": acordar leva de meio segundo a alguns segundos.
    connectionTimeoutMillis: 15_000,
  };
}
