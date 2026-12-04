import { useMemo } from "react";
import { Search, ToggleLeft, ToggleRight, Pencil } from "lucide-react";
import SearchField from "../../../../components/ui/SearchField";
import { THEAD_ROW } from "../../../../components/ui/styles";
import TableCard from "../../../../components/ui/TableCard";
import Pagination from "../../../../components/ui/Pagination";

/* Nombre visible del proveedor (FÍSICA: nombre + apellido; JURÍDICA: razón social). */
function nombreDe(p) {
  return p.tipoPersona === "FISICA"
    ? [p.nombre, p.apellido].filter(Boolean).join(" ") || "—"
    : (p.nombre || "—");
}

export default function ProveedoresTabla({
  proveedores = [],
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
  // Orden alfabético visible: el back ordena por `nombre` crudo (que para
  // FÍSICA no incluye el apellido y diferencia mayúsculas); acá se reordena
  // por el NOMBRE MOSTRADO, insensible a mayúsculas/acentos (es-PY).
  const ordenados = useMemo(
    () => [...proveedores].sort((a, b) =>
      nombreDe(a).localeCompare(nombreDe(b), "es", { sensitivity: "base" })
    ),
    [proveedores]
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 py-3">
        <div className="relative flex-1">
          <SearchField
            value={search}
            onChange={onSearch}
            placeholder="Buscar por nombre, RUC, contacto, teléfono..."
            ariaLabel="Buscar proveedor"
            wrapperClass=""
          />
        </div>
        <button onClick={onNuevo}
          className="flex items-center gap-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-sm font-medium px-4 py-2 rounded-none transition-opacity whitespace-nowrap">
          Nuevo proveedor
        </button>
      </div>

      <TableCard>
        <table className="w-full text-sm">
          <thead>
            <tr className={THEAD_ROW}>
              <th className="px-4 py-3 font-medium">Nombre / Razón Social</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">Celular contacto</th>
              <th className="px-4 py-3 font-medium">Contacto</th>
              <th className="px-4 py-3 font-medium">Documento</th>
              <th className="whitespace-nowrap px-4 py-3 font-medium">Tipo de persona</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="w-24 px-4 py-3 text-right font-medium">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                {Array.from({ length: 7 }).map((_, j) => (
                  <td key={j} className="px-4 py-3"><div className="h-4 w-3/4 animate-pulse rounded-none bg-[var(--bg-hover)]" /></td>
                ))}
              </tr>
            ))}
            {!loading && proveedores.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-12 text-center text-[var(--text-4)]">No se encontraron proveedores.</td></tr>
            )}
            {!loading && ordenados.map((p) => {
              const activo = p.activo !== false;
              const esJuridica = p.tipoPersona === "JURIDICA";
              const nombre = nombreDe(p);
              // El celular del contacto viaja embebido en personaContacto
              // ("Nombre · cel +5959XXXXXXXX") — se separa para su columna.
              const m = /^(.*?)\s*·\s*cel\s*(\+5959\d{8})$/.exec(p.personaContacto ?? "");
              const contactoNombre = m ? m[1].trim() : (p.personaContacto ?? "");
              const contactoCelular = m ? m[2] : "";
              return (
                <tr key={p.id ?? p.idProveedor} onClick={() => onSeleccionar(p)}
                  className={`border-b border-[var(--border)] cursor-pointer transition-colors hover:bg-[var(--bg-hover)] last:border-0 ${!activo ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3 text-[var(--text-1)]">{nombre}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-[var(--text-2)]">
                    {contactoCelular
                      ? <span className="tabular-nums text-[var(--text-2)]">{contactoCelular}</span>
                      : <span className="text-[var(--text-4)]">—</span>}
                  </td>
                  <td className="px-4 py-3 text-[var(--text-2)]">{contactoNombre || "—"}</td>
                  <td className="px-4 py-3 text-[var(--text-2)]">{p.numeroDocumento || "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      esJuridica ? "bg-[var(--state-sky-dim)] text-[var(--state-sky)]" : "bg-[var(--accent-dim)] text-[var(--accent-text)]"
                    }`}>
                      {esJuridica ? "Jurídica" : "Física"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                      activo ? "bg-[var(--accent-dim)] text-[var(--accent-text)]" : "bg-[var(--state-red-dim)] text-[var(--state-red)]"
                    }`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${activo ? "bg-[var(--accent)]" : "bg-red-400"}`} />
                      {activo ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button type="button" onClick={(e) => { e.stopPropagation(); onSeleccionar(p); }}
                        className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent)]/10 transition-colors"
                        title="Editar proveedor" aria-label="Editar proveedor">
                        <Pencil size={16} />
                      </button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); onToggleActivo?.(p); }}
                        className={`p-1.5 rounded-none transition-colors ${activo ? "text-[var(--accent-text)] hover:bg-[var(--accent-dim)]" : "text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent-dim)]"}`}
                        title={activo ? "Inactivar proveedor" : "Activar proveedor"} aria-label={activo ? "Inactivar proveedor" : "Activar proveedor"}>
                        {activo ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></TableCard>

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
