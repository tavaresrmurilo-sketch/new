import type { PreloadPolicy } from "@/lib/economy";

/**
 * Para qual tela a pessoa costuma ir em seguida, neste aparelho: só essas são carregadas antes
 * (components/shell/smart-preload.tsx). Cada tela carregada e não aberta gasta o servidor e o banco à toa.
 *
 * Guarda só contagens, no próprio aparelho; a tela de entrada apaga.
 */
const KEY = "p27-telas";

/** Só as telas principais: não gravam nem contam nada ao serem montadas. A ordem vale até haver costume para comparar. */
export const PRELOADABLE = ["/hoje", "/treino", "/nutricao", "/agenda", "/evolucao", "/recuperacao"] as const;

/** As telas de dentro (um treino em andamento, os ajustes) contam juntas. */
const INNER = "outra";

/**
 * Um momento em que valeria deixar outra tela pronta: "/hoje" é logo depois de abrir a tela Hoje; "/hoje+", depois de
 * um registro feito nela, que descarta o que estava pronto. São costumes diferentes: muita gente registra e fecha.
 */
export type Moment = string;
/** `n`: quantas vezes o momento aconteceu. `to`: em quantas delas a pessoa foi para cada tela logo depois. */
type Habit = { n: number; to: Partial<Record<string, number>> };
export type Habits = Partial<Record<Moment, Habit>>;

/** Antes de conhecer a pessoa: quatro observações imaginárias, com chance maior para as primeiras abas. */
const IMAGINED = 4;
const FIRST_TABS = 3;
/** Passou disto, tudo cai pela metade: o que conta é o costume de agora, não o do ano passado. */
const MEMORY = 40;

const isScreen = (path: string) => PRELOADABLE.some((p) => p === path);
export const momentOf = (path: string, afterChange = false): Moment => `${isScreen(path) ? path : INNER}${afterChange ? "+" : ""}`;
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

export function parseHabits(raw: string | null): Habits {
  try {
    const kept: unknown = JSON.parse(raw ?? "{}");
    if (typeof kept !== "object" || kept === null) return {};
    const habits: Habits = {};
    for (const moment of [...PRELOADABLE, INNER].flatMap((path) => [path, `${path}+`])) {
      const habit = (kept as Record<string, Partial<Habit> | undefined>)[moment];
      if (!isCount(habit?.n) || typeof habit.to !== "object" || habit.to === null) continue;
      habits[moment] = { n: habit.n, to: Object.fromEntries(Object.entries(habit.to).filter(([path, n]) => isScreen(path) && isCount(n))) };
    }
    return habits;
  } catch {
    return {};
  }
}

/** O momento aconteceu. */
export function addMoment(habits: Habits, moment: Moment): Habits {
  const { n, to } = habits[moment] ?? { n: 0, to: {} };
  const keep = n >= MEMORY ? 0.5 : 1;
  return { ...habits, [moment]: { n: n * keep + 1, to: Object.fromEntries(Object.entries(to).map(([path, times]) => [path, (times ?? 0) * keep])) } };
}

/** Em seguida, a pessoa foi para esta tela. */
export function addMove(habits: Habits, moment: Moment, path: string): Habits {
  const habit = habits[moment];
  if (!habit || !isScreen(path)) return habits;
  return { ...habits, [moment]: { n: habit.n, to: { ...habit.to, [path]: (habit.to[path] ?? 0) + 1 } } };
}

/** As telas que vale deixar prontas neste momento, da mais provável para a menos. */
export function likelyNext(habits: Habits, moment: Moment, { screens, chance }: PreloadPolicy): string[] {
  const habit = habits[moment];
  return PRELOADABLE.filter((path) => path !== moment.replace("+", ""))
    .map((path, order) => ({ path, order, chance: ((habit?.to[path] ?? 0) + IMAGINED * (order < FIRST_TABS ? 0.3 : 0.1)) / ((habit?.n ?? 0) + IMAGINED) }))
    .filter((screen) => screen.chance >= chance)
    .sort((a, b) => b.chance - a.chance || a.order - b.order)
    .slice(0, screens)
    .map((screen) => screen.path);
}

function change(update: (habits: Habits) => Habits): Habits {
  try {
    const habits = update(parseHabits(localStorage.getItem(KEY)));
    localStorage.setItem(KEY, JSON.stringify(habits));
    return habits;
  } catch {
    // Sem armazenamento no aparelho, vale a ordem padrão.
    return {};
  }
}

export const recordMoment = (moment: Moment): Habits => change((habits) => addMoment(habits, moment));
export const recordMove = (moment: Moment, path: string): void => void change((habits) => addMove(habits, moment, path));

export function forgetHabits(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nada guardado.
  }
}
