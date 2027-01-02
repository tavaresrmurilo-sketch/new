/**
 * O pedido em andamento, como a hospedagem o entrega ao servidor. É o mesmo lugar que as ferramentas dela
 * (@vercel/functions) consultam; fora da hospedagem não existe.
 */
type HostContext = { deadline?: string | number | Date; waitUntil?: (promise: Promise<unknown>) => void };

const source = () => (globalThis as { [key: symbol]: { get?: () => HostContext | undefined } | undefined })[Symbol.for("@vercel/request-context")];

/**
 * Identifica o pedido em andamento: pelo prazo dele, que é contado do instante em que começou, ou pelo próprio registro
 * da hospedagem, se ela sempre devolver o mesmo. `null`: não há como saber.
 */
export function currentRequest(): unknown {
  const context = source()?.get?.();
  if (!context) return null;
  const deadline = context.deadline === undefined ? NaN : new Date(context.deadline).getTime();
  if (!Number.isNaN(deadline)) return deadline;
  return source()?.get?.() === context ? context : null;
}

/** Segura o servidor ligado até `work` terminar, mesmo que a resposta já tenha saído. */
export function keepServerOn(work: Promise<unknown>): void {
  source()?.get?.()?.waitUntil?.(work);
}
