/**
 * O pedido em andamento, como a hospedagem o entrega ao servidor. É o mesmo lugar que as ferramentas dela
 * (@vercel/functions) consultam; fora da hospedagem não existe.
 */
type HostContext = { deadline?: string | number | Date; waitUntil?: (promise: Promise<unknown>) => void };

const source = () => (globalThis as { [key: symbol]: { get?: () => HostContext | undefined } | undefined })[Symbol.for("@vercel/request-context")];

const deadlines = new WeakMap<object, number>();

/**
 * Identifica o pedido em andamento: pelo registro que a hospedagem fez dele ou pelo prazo, que é contado do instante em
 * que ele começou. O prazo decide quando ela monta um registro novo a cada consulta ou usa o mesmo para todos os pedidos.
 * `null`: não há como saber.
 */
export function currentRequest(): unknown {
  const context = source()?.get?.();
  if (!context) return null;
  const own = source()?.get?.() === context;
  const deadline = context.deadline === undefined ? NaN : new Date(context.deadline).getTime();
  if (Number.isNaN(deadline)) return own ? context : null;
  if (!own || (deadlines.get(context) ?? deadline) !== deadline) return deadline;
  deadlines.set(context, deadline);
  return context;
}

/** Segura o servidor ligado até `work` terminar, mesmo que a resposta já tenha saído. */
export function keepServerOn(work: Promise<unknown>): void {
  source()?.get?.()?.waitUntil?.(work);
}

/**
 * O resultado de `work`, se ele sair em até `ms`. Se demorar mais, devolve `null` para quem chamou responder, e o servidor
 * fica ligado até o trabalho terminar. Um erro depois disso precisa ter sido registrado pelo próprio trabalho.
 */
export async function withinTime<T extends object>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, ms, null);
  });
  const result = await Promise.race([work, late]).finally(() => clearTimeout(timer));
  if (!result) keepServerOn(work.catch(() => undefined));
  return result;
}
