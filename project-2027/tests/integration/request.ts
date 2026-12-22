/**
 * "Requisição" simulada para as ações do servidor: IP, navegador e cookies que `next/headers`
 * devolve nos testes de integração (ver setup.ts). Cada teste escolhe quem está logado.
 */
export const request = {
  ip: "198.51.100.1",
  userAgent: "vitest-integracao",
  cookies: new Map<string, string>(),
  /** De quem é o navegador em uso (ver actAs): quando o app renova a sessão, a pessoa fica com o cookie novo. */
  person: null as { token: string } | null,
  /** Cabeçalhos adicionais da requisição (ex.: o segredo dos testes automáticos). */
  headers: new Map<string, string>(),
  /** Tarefas que o app deixou para depois da resposta (`after()` do Next). */
  background: [] as Promise<unknown>[],
};

/** Espera terminar o que o app deixou para depois da resposta (e-mails de aviso, nova senha). */
export async function settled(): Promise<void> {
  while (request.background.length > 0) await Promise.all(request.background.splice(0));
}
