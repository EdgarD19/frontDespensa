import { X } from "lucide-react";

export default function ConfirmModal({
  abierto,
  titulo,
  mensaje,
  confirmarLabel = "Confirmar",
  confirmarClass = "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]",
  cargando = false,
  onConfirmar,
  onCerrar,
}) {
  if (!abierto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={onCerrar}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-sm shadow-2xl"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
          <h2 className="text-sm font-semibold text-[var(--text-1)]">{titulo}</h2>
          <button type="button" onClick={onCerrar}
            className="p-1 rounded-none text-[var(--text-3)] hover:text-[var(--text-1)] hover:bg-[var(--bg-hover)] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-4">
          <p className="text-sm text-[var(--text-2)]">{mensaje}</p>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--border)]">
          <button type="button" onClick={onCerrar} disabled={cargando}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-1.5 text-sm text-[var(--text-2)] hover:text-[var(--text-1)] disabled:opacity-40 transition-colors">
            Cancelar
          </button>
          <button type="button" onClick={onConfirmar} disabled={cargando}
            className={`rounded-none px-4 py-1.5 text-sm font-semibold disabled:opacity-40 transition-colors ${confirmarClass}`}>
            {cargando ? "Procesando..." : confirmarLabel}
          </button>
        </div>
      </div>
    </div>
  );
}