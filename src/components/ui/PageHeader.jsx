import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

/**
 * Cabecera estándar de página: flecha atrás + título (+ subtítulo) y un slot
 * derecho para acciones (botón "Nuevo...", meta, etc.).
 *
 * API:
 * - `title`: título de la página (obligatorio).
 * - `onBack`: función que se ejecuta al tocar la flecha. También acepta
 *   `true` para volver al historial. Si no hay `onBack` ni `backTo`, no se
 *   muestra flecha (páginas raíz / hubs).
 * - `backTo`: ruta explícita para la flecha (compatibilidad con el uso previo).
 * - `actions`: slot derecho. `right` se mantiene como alias por compatibilidad.
 * - `subtitle`: texto secundario opcional.
 */
export default function PageHeader({
  backTo,
  onBack,
  title,
  subtitle,
  right = null,
  actions = null,
  backLabel = "Volver",
}) {
  const navigate = useNavigate();
  const slot = actions ?? right;
  const tieneVolver = Boolean(backTo || onBack);

  const claseVolver =
    "rounded-none p-2 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]";

  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        {tieneVolver &&
          (onBack ? (
            <button
              type="button"
              aria-label={backLabel}
              onClick={() => (typeof onBack === "function" ? onBack() : navigate(-1))}
              className={claseVolver}
            >
              <ArrowLeft size={20} />
            </button>
          ) : (
            <Link to={backTo} aria-label={backLabel} className={claseVolver}>
              <ArrowLeft size={20} />
            </Link>
          ))}
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-[var(--text-1)] tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-[var(--text-3)]">{subtitle}</p>}
        </div>
      </div>
      {slot && <div className="shrink-0">{slot}</div>}
    </header>
  );
}
