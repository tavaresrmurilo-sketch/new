import "server-only";

type Waiting<T> = { start: string; end: string; resolve: (rows: T[]) => void; reject: (error: unknown) => void };

/**
 * Junta as consultas por período feitas no mesmo ciclo da renderização — várias seções da tela
 * pedindo a mesma tabela com datas diferentes — numa única ida ao banco, do menor início ao maior
 * fim. Cada chamada recebe só as linhas do seu período, na ordem original.
 *
 * Segurança: o agrupamento é por pessoa (userId) e dura um ciclo do event loop; nada fica guardado
 * entre requisições, e linhas de uma pessoa nunca vão para outra.
 */
export function batchedByRange<T>(load: (userId: string, start: string, end: string) => Promise<T[]>, dateOf: (row: T) => string) {
  const waiting = new Map<string, Waiting<T>[]>();

  async function flush(userId: string) {
    const queue = waiting.get(userId) ?? [];
    waiting.delete(userId);
    if (queue.length === 0) return;
    let start = queue[0]!.start;
    let end = queue[0]!.end;
    for (const q of queue) {
      if (q.start < start) start = q.start;
      if (q.end > end) end = q.end;
    }
    try {
      const rows = await load(userId, start, end);
      for (const q of queue) {
        q.resolve(
          rows.filter((row) => {
            const date = dateOf(row);
            return date >= q.start && date <= q.end;
          }),
        );
      }
    } catch (error) {
      for (const q of queue) q.reject(error);
    }
  }

  return (userId: string, start: string, end: string): Promise<T[]> =>
    new Promise<T[]>((resolve, reject) => {
      let queue = waiting.get(userId);
      if (!queue) {
        queue = [];
        waiting.set(userId, queue);
        setImmediate(() => void flush(userId));
      }
      queue.push({ start, end, resolve, reject });
    });
}

/** Mesma ideia para consultas sem período (ex.: a lista de hábitos ativos): uma ida ao banco por ciclo. */
export function batchedPerUser<T>(load: (userId: string) => Promise<T>) {
  const waiting = new Map<string, Promise<T>>();
  return (userId: string): Promise<T> => {
    const pending = waiting.get(userId);
    if (pending) return pending;
    const promise = new Promise<T>((resolve, reject) => {
      setImmediate(() => {
        waiting.delete(userId);
        load(userId).then(resolve, reject);
      });
    });
    waiting.set(userId, promise);
    return promise;
  };
}
