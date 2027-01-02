/** O relógio confere a tela a cada minuto; o servidor é avisado a cada 5 minutos de uso ou quando a tela some. */
export const TICK_MS = 60_000;
export const REPORT_EVERY_MIN = 5;

/** Junta o tempo com a tela visível e diz quantos minutos inteiros ainda não foram para o servidor. */
export function screenTime(clock: () => number = Date.now) {
  let since: number | null = null;
  let pending = 0;
  const measure = () => {
    if (since === null) return;
    const now = clock();
    // Bem mais que um intervalo do relógio: o aparelho dormiu com a tela aberta, e esse tempo não é uso.
    pending += Math.min(Math.max(0, now - since), TICK_MS + 5_000);
    since = now;
  };
  return {
    show: () => void (since ??= clock()),
    hide: () => {
      measure();
      since = null;
    },
    measure,
    minutes: () => Math.floor(pending / TICK_MS),
    /** O servidor recebeu estes minutos. */
    sent: (minutes: number) => void (pending -= minutes * TICK_MS),
  };
}
