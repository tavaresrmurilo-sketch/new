/**
 * Quais telas a pessoa mais abre neste aparelho, para carregar essas antes (components/shell/smart-preload.tsx).
 * Guarda só quantas vezes cada uma foi aberta, no próprio aparelho; a tela de entrada apaga.
 */
const KEY = "p27-telas";

/** Só as telas principais: não gravam nem contam nada ao serem montadas. A ordem vale até haver uso para comparar. */
export const PRELOADABLE = ["/hoje", "/treino", "/nutricao", "/agenda", "/evolucao", "/recuperacao"] as const;

type Visits = Partial<Record<string, number>>;

export function parseVisits(raw: string | null): Visits {
  try {
    const kept: unknown = JSON.parse(raw ?? "{}");
    if (typeof kept !== "object" || kept === null) return {};
    return Object.fromEntries(PRELOADABLE.map((path) => [path, (kept as Visits)[path]]).filter(([, n]) => typeof n === "number" && n > 0));
  } catch {
    return {};
  }
}

/** Soma uma visita. De tempos em tempos tudo cai pela metade: o que conta é o costume de agora, não o do ano passado. */
export function addVisit(visits: Visits, path: string): Visits {
  if (!PRELOADABLE.some((p) => p === path)) return visits;
  const next = { ...visits, [path]: (visits[path] ?? 0) + 1 };
  const total = Object.values(next).reduce<number>((sum, n) => sum + (n ?? 0), 0);
  return total <= 80 ? next : Object.fromEntries(Object.entries(next).map(([p, n]) => [p, (n ?? 0) / 2]));
}

/** As telas mais abertas, sem a atual. */
export function mostUsed(visits: Visits, current: string, count: number): string[] {
  return PRELOADABLE.filter((path) => path !== current)
    .map((path, order) => ({ path, order, visits: visits[path] ?? 0 }))
    .sort((a, b) => b.visits - a.visits || a.order - b.order)
    .slice(0, count)
    .map((screen) => screen.path);
}

export function readVisits(): Visits {
  try {
    return parseVisits(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

export function recordVisit(path: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(addVisit(readVisits(), path)));
  } catch {
    // Sem armazenamento no aparelho, vale a ordem padrão.
  }
}

export function forgetVisits(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nada guardado.
  }
}
