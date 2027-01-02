/**
 * Tetos por conta contra abusos. Ficam bem acima do uso real: existem para que uma única conta não
 * encha o banco nem sobrecarregue o app para as outras pessoas.
 */
export const LIMITS = {
  /** Alterações por dia (uma pessoa muito ativa faz umas 200). Importar fichas conta cada exercício. */
  actionsPerDay: 2_000,
  /** O mesmo teto enquanto uma cota está para acabar (ver growthBrake em flags.ts). */
  actionsPerDayOnBrake: 300,
  plans: 100,
  itemsPerPlan: 60,
  /** Treinos iniciados no mesmo dia (os descartados não contam). */
  workoutsPerDay: 20,
  /** Aparelhos com notificações e aparelhos conectados: ao passar disso, sai o mais antigo sem uso. */
  pushDevices: 10,
  sessions: 20,
  /** Alterações por hora em cada link do profissional. */
  instructorChangesPerHour: 300,
} as const;

/** Identifica, na tela de erro, que o teto diário foi atingido. */
export const DAILY_LIMIT_DIGEST = "LIMITE_DIARIO";

export const PLANS_FULL = `O limite é de ${LIMITS.plans} fichas por conta. Exclua as que não são mais usadas para criar outra.`;
export const PLAN_ITEMS_FULL = `Cada ficha pode ter até ${LIMITS.itemsPerPlan} exercícios.`;
export const WORKOUTS_FULL = `Você já registrou ${LIMITS.workoutsPerDay} treinos hoje.`;
