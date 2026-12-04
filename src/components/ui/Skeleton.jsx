/**
 * Bloques de carga (skeleton) para estados "cargando".
 * Usan los tokens del tema, así se ven bien en dark y light.
 */
export function Skeleton({ className = "" }) {
  return <div aria-hidden="true" className={`animate-pulse bg-[var(--bg-hover)] rounded-none ${className}`} />;
}

/** Varias líneas de skeleton (listas simples). */
export function SkeletonLines({ rows = 4, className = "h-4 w-full" }) {
  return (
    <div className="space-y-2 py-2" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton
          key={i}
          className={`${className} ${i === rows - 1 ? "w-2/3" : ""}`}
        />
      ))}
    </div>
  );
}

/** Filas de skeleton para una tabla (usar dentro de <tbody>). */
export function SkeletonTableRows({ rows = 5, cols = 5 }) {
  return Array.from({ length: rows }).map((_, i) => (
    <tr key={i} className="border-b border-[var(--border)] last:border-0" aria-hidden="true">
      {Array.from({ length: cols }).map((_, j) => (
        <td key={j} className="px-4 py-3">
          <Skeleton className={`h-4 ${j === 0 ? "w-3/4" : "w-2/3"}`} />
        </td>
      ))}
    </tr>
  ));
}
