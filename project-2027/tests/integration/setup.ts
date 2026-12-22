import { afterAll, vi } from "vitest";
import { request, settled } from "./request";

const SESSION_COOKIE = "p27_session";

// As ações usam headers() e cookies() do Next; aqui elas leem a requisição simulada.
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": request.ip, "user-agent": request.userAgent, ...Object.fromEntries(request.headers) }),
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name)! } : undefined),
    getAll: () => [...request.cookies].map(([name, value]) => ({ name, value })),
    has: (name: string) => request.cookies.has(name),
    set: (name: string, value: string) => {
      if (request.person && name === SESSION_COOKIE && request.cookies.get(name) === request.person.token) request.person.token = value;
      request.cookies.set(name, value);
    },
    delete: (name: string) => void request.cookies.delete(name),
  }),
}));

// Tarefas para depois da resposta: começam em seguida, e quem precisa do resultado chama settled().
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => void request.background.push(task()),
}));

// Fora do servidor do Next não há cache de páginas para invalidar.
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  revalidateTag: () => {},
  updateTag: () => {},
  refresh: () => {},
}));

// Fecha as conexões do pool ao fim de cada arquivo (o processo termina sem esperar o tempo ocioso).
afterAll(async () => {
  await settled();
  const { getDb } = await import("@/lib/db");
  await (getDb() as unknown as { $client: { end(): Promise<void> } }).$client.end();
});
