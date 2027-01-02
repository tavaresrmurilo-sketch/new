/**
 * Economia de recursos: conforme as cotas do mês vão sendo usadas (lib/admin/consumption.ts), o app abre mão do que é
 * conforto antes que falte para o essencial. Nenhuma função some: no máximo, trocar de aba espera o servidor por um instante.
 */
export const ECONOMY_LEVELS = ["normal", "atencao", "economia"] as const;
export type EconomyLevel = (typeof ECONOMY_LEVELS)[number];

/** Quantas telas deixar prontas antes de a pessoa pedir, e a chance mínima de ela abrir cada uma em seguida. */
export type PreloadPolicy = { screens: number; chance: number };

export const PRELOAD: Record<EconomyLevel, PreloadPolicy> = {
  normal: { screens: 3, chance: 0.15 },
  atencao: { screens: 1, chance: 0.35 },
  economia: { screens: 0, chance: 1 },
};
