import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

/**
 * Cabecera estándar de página: flecha atrás + título (+ subtítulo) y un slot
 * derecho para acciones (botón "Nuevo...", meta, etc.).
 */
export default function PageHeader({ backTo = "/", title, subtitle, right = null, backLabel = "Volver" }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-5">
      <div className="flex items-center gap-4">
        <Link to={backTo} aria-label={backLabel}
          className="rounded-none p-2 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]">
          <ArrowLeft size={20} />
        </Link>
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-[var(--text-1)] tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-[var(--text-3)]">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}
