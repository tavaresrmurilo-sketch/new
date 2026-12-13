/** Transição de entrada a cada navegação entre telas (CSS puro; desligada com "reduzir movimento"). */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
