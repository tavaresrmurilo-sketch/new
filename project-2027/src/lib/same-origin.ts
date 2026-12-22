import "server-only";

/**
 * A chamada veio do próprio site? O cookie de sessão já é SameSite=Lax; esta é a segunda barreira das
 * rotas que mudam dados (as Server Actions têm a conferência do próprio Next).
 *
 * `strict` recusa também quem não manda o cabeçalho Origin (os navegadores sempre mandam em POST).
 */
export function sameOrigin(request: Request, options: { strict?: boolean } = {}): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return !options.strict;
  try {
    const { host } = new URL(origin);
    return host === new URL(request.url).host || host === request.headers.get("host");
  } catch {
    return false;
  }
}
