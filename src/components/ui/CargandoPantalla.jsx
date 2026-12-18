import { Skeleton } from "./Skeleton";

/**
 * Fallback estándar mientras baja el chunk de una pantalla (React.lazy).
 * Muestra un esqueleto de página (no bloquea el sidebar al navegar).
 */
export default function CargandoPantalla() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando">
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-3 w-72 max-w-full" />
      </div>
      <div className="border border-[var(--border)] bg-[var(--bg-panel)]">
        <div className="border-b border-[var(--border)] px-4 py-3 flex gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-3 w-20" />
          ))}
        </div>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="border-b border-[var(--border)] last:border-0 px-4 py-3 flex gap-4">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
