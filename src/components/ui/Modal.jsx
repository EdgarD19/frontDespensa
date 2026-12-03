import { useEffect } from "react";
import { X, Loader2 } from "lucide-react";

/**
 * Modal estándar del proyecto.
 * Panel oscuro (var(--bg-panel)), borde hairline (var(--border)), footer con Cancelar + acción positiva.
 * Cierra con Escape y hace submit con el form interno.
 */
export default function Modal({ titulo, onCerrar, onSubmit, children, textoOk, deshabilitado = false, enviando = false }) {
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onCerrar]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form onSubmit={onSubmit} className="flex w-full max-w-2xl flex-col overflow-hidden rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--text-1)]">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1.5 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-4 py-4">{children}</div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--border)] px-4 py-3">
          <button type="button" onClick={onCerrar}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2.5 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={deshabilitado || enviando}
            className="flex items-center gap-2 rounded-none bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
            {textoOk}
          </button>
        </div>
      </form>
    </div>
  );
}
