/**
 * "Requisição" simulada para as ações do servidor: IP, navegador e cookies que `next/headers`
 * devolve nos testes de integração (ver setup.ts). Cada teste escolhe quem está logado.
 */
export const request = {
  ip: "198.51.100.1",
  userAgent: "vitest-integracao",
  cookies: new Map<string, string>(),
  /** Cabeçalhos adicionais da requisição (ex.: o segredo dos testes automáticos). */
  headers: new Map<string, string>(),
};
