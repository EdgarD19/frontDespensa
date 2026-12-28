import { useMemo } from "react";
import { ToggleLeft, ToggleRight, Pencil, Trash2 } from "lucide-react";
import Pagination from "../../../../components/ui/Pagination";
import { THEAD_ROW } from "../../../../components/ui/styles";
import TableCard from "../../../../components/ui/TableCard";
import SearchField from "../../../../components/ui/SearchField";

/* Nombre visible del cliente (FÍSICA: nombre + apellido; JURÍDICA: solo razón
   social — en la base apellido == razón social, y unirlos la duplica). */
function nombreDe(c) {
  const esJuridica = c.tipoCliente === "JURIDICA" || c.tipoDocumento === "RUC";
  if (esJuridica) {
    return c.nombre ?? c.razonSocial ?? c.firstName ?? "—";
  }
  return [c.nombre ?? c.firstName ?? c.name, c.apellido ?? c.lastName]
    .filter(Boolean)
    .join(" ") || "—";
}

export default function ClientesTabla({
  clientes = [],
  loading = false,
  search = "",
  onSearch,
  onSeleccionar,
  onToggleActivo,
  onNuevo,
  paginacion = { page: 0, totalPages: 0 },
  onPageChange,
  totalItems = 0,
  pageSize = 10,
}) {
  // Orden alfabético visible por el nombre mostrado (insensible a
  // mayúsculas/acentos) — el back ordena por idCliente por defecto.
  const ordenados = useMemo(
    () => [...clientes].sort((a, b) =>
      nombreDe(a).localeCompare(nombreDe(b), "es", { sensitivity: "base" })
    ),
    [clientes]
  );

  return (
    <div className="flex flex-col gap-4">

      {/* Barra superior */}
      <div className="flex items-center gap-3 py-3">
        <SearchField
          value={search}
          onChange={onSearch}
          placeholder="Buscar por Nombre / Razón Social, apellido o CI / RUC"
          ariaLabel="Buscar cliente por nombre, razón social, apellido o CI/RUC"
          wrapperClass="relative flex-1"
        />

        <button
          onClick={onNuevo}
          className="flex items-center gap-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)]
                    text-black text-sm font-medium px-4 py-2 rounded-none
                    transition-opacity whitespace-nowrap"
        >
          Nuevo cliente
        </button>
      </div>

      {/* Tabla */}
      <TableCard>
        <table className="w-full text-sm">
          <thead>
            <tr className={THEAD_ROW}>
              <th className="px-4 py-3 font-medium">Nombre / Razón Social</th>
              <th className="px-4 py-3 font-medium">Celular</th>
              <th className="px-4 py-3 font-medium">CI / RUC</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 font-medium w-20">Acciones</th>
            </tr>
          </thead>

          <tbody>
            {loading && (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                  {Array.from({ length: 6 }).map((_, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-4 bg-[var(--bg-hover)] rounded-none animate-pulse w-3/4" />
                    </td>
                  ))}
                </tr>
              ))
            )}

            {!loading && clientes.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[var(--text-4)]">
                  No se encontraron clientes.
                </td>
              </tr>
            )}

            {!loading && ordenados.map((c) => {
              const esJuridica = c.tipoCliente === "JURIDICA" || c.tipoDocumento === "RUC";
              const nombre = nombreDe(c);
              const doc = c.numeroDocumento || c.documentNumber || "—";
              const activo = c.activo !== false;

              return (
                <tr
                  key={c.id ?? c.idCliente}
                  onClick={() => onSeleccionar(c)}
                  className={`border-b border-[var(--border)] hover:bg-[var(--bg-hover)] last:border-0
 cursor-pointer transition-colors ${
                    !activo ? "opacity-60" : ""
                  }`}
                >
                  <td className="px-4 py-3 text-[var(--text-1)]">{nombre}</td>
                  <td className="px-4 py-3 text-[var(--text-2)]">{c.celular || "—"}</td>
                  <td className="px-4 py-3 text-[var(--text-2)]">{doc}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      esJuridica
                        ? "bg-[var(--state-sky-dim)] text-[var(--state-sky)]"
                        : "bg-[var(--accent-dim)] text-[var(--accent-text)]"
                    }`}>
                      {esJuridica ? "Jurídica" : "Física"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      activo
                        ? "bg-[var(--accent-dim)] text-[var(--accent-text)]"
                        : "bg-[var(--state-red-dim)] text-[var(--state-red)]"
                    }`}>
                      {activo ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSeleccionar?.(c);
                        }}
                        className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--state-sky)] hover:bg-[var(--state-sky-dim)] transition-colors"
                        title="Editar cliente"
                        aria-label="Editar cliente"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleActivo?.(c);
                        }}
                        className={`p-1.5 rounded-none transition-colors ${
                          activo
                            ? "text-[var(--accent-text)] hover:bg-[var(--accent-dim)]"
                            : "text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent-dim)]"
                        }`}
                        title={activo ? "Inactivar cliente" : "Activar cliente"}
                        aria-label={activo ? "Inactivar cliente" : "Activar cliente"}
                      >
                        {activo ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></TableCard>

      {/* Paginación */}
      {paginacion.totalPages > 0 && (
        <Pagination
          page={paginacion.page}
          totalPages={paginacion.totalPages}
          onPageChange={onPageChange}
          pageSize={pageSize}
          totalItems={totalItems || undefined}
        />
      )}
    </div>
  );
}
