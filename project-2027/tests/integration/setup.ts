import { afterAll, vi } from "vitest";
import { request } from "./request";

// As ações usam headers() e cookies() do Next; aqui elas leem a requisição simulada.
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": request.ip, "user-agent": request.userAgent, ...Object.fromEntries(request.headers) }),
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name)! } : undefined),
    getAll: () => [...request.cookies].map(([name, value]) => ({ name, value })),
    has: (name: string) => request.cookies.has(name),
    set: (name: string, value: string) => void request.cookies.set(name, value),
    delete: (name: string) => void request.cookies.delete(name),
  }),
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
  const { getDb } = await import("@/lib/db");
  await (getDb() as unknown as { $client: { end(): Promise<void> } }).$client.end();
});
