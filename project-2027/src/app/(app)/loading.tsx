export default function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label="Carregando">
      <div className="skeleton mb-2 h-3 w-28" />
      <div className="skeleton mb-8 h-10 w-64" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton h-44 rounded-[var(--radius-card)]" />
        ))}
      </div>
    </div>
  );
}
