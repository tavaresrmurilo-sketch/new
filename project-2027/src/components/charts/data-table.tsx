/** Tabela acessível com os mesmos dados do gráfico (recolhida por padrão). */
export function DataTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: Array<Array<string | number>> }) {
  if (rows.length === 0) return null;
  return (
    <details className="group mt-1">
      <summary className="-mb-2 flex min-h-11 cursor-pointer list-none items-center text-[11px] group-open:mb-0 font-semibold text-dim hover:text-muted [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">Ver dados em tabela</span>
        <span className="hidden group-open:inline">Ocultar tabela</span>
      </summary>
      <div className="max-h-64 overflow-auto rounded-xl border border-line">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-surface-2 text-muted">
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col" className="px-3 py-2 font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) => (
                  <td key={j} className={j === 0 ? "px-3 py-1.5 text-muted" : "px-3 py-1.5 tabular-nums text-fg"}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
