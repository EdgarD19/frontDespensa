import {
  Pencil,
  Plus,
  Check,
  Ban,
} from "lucide-react";
import Pagination from "../../../components/ui/Pagination";
import { THEAD_ROW } from "../../../components/ui/styles";
import TableCard from "../../../components/ui/TableCard";
import SearchField from "../../../components/ui/SearchField";
import { moneyGs } from "../../../utils/money";

/* ───────────── Helpers ───────────── */

function getPrecio(p) {
  return Number(p.precioVenta ?? p.price ?? 0);
}

function formatPrecioVenta(p) {
  return moneyGs(getPrecio(p));
}

const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-none text-[var(--text-3)] transition-colors hover:bg-[var(--bg-hover)]";

/* ───────────── Componente principal ───────────── */

export default function ProductList({
  products = [],
  loading = false,
  search = "",
  onSearch,
  filtroEstado = "todos",
  onFiltroEstadoChange,
  onSeleccionar,
  onToggleActivo,
  cambiandoEstadoId = null,
  onPrecio,
  onNuevo,
  paginacion = { page: 0, totalPages: 0 },
  onPageChange,
  totalItems = 0,
  pageSize = 10,
}) {
  const { page = 0, totalPages = 0 } = paginacion;

  return (
    <div className="flex flex-col gap-6">

      {/* Barra superior */}
      <div className="flex items-end gap-3">
        <SearchField
          value={search}
          onChange={onSearch}
          placeholder="Buscar por nombre..."
          ariaLabel="Buscar producto por nombre"
          className="py-2.5"
          wrapperClass="relative flex-1"
        />

        <div className="w-36 shrink-0">
          <label
            htmlFor="filtro-estado-abm"
            className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]"
          >
            Estado
          </label>
          <select
            id="filtro-estado-abm"
            value={filtroEstado}
            onChange={(e) => onFiltroEstadoChange?.(e.target.value)}
            className="mt-1 h-10 w-full rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] px-2 text-sm text-[var(--text-1)] outline-none focus:border-[var(--accent)] transition-colors"
          >
            <option value="todos">Todos</option>
            <option value="activos">Activos</option>
            <option value="inactivos">Inactivos</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onNuevo}
          className="flex items-center gap-2 whitespace-nowrap rounded-none
            bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-black
            transition hover:bg-[var(--accent-hover)] focus:outline-none
            focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
        >
          <Plus className="h-4 w-4" />
          Nuevo producto
        </button>
      </div>

      {/* Tabla */}
      <TableCard>
        <table className="w-full text-sm">
          <thead>
            <tr className={THEAD_ROW}>
              <th className="w-36 px-4 py-3 font-medium">Código</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="w-40 px-4 py-3 font-medium">Categoría</th>
              <th className="w-32 px-4 py-3 font-medium">Unidad</th>
              <th className="w-40 px-4 py-3 text-right font-medium">Precio venta</th>
              <th className="w-32 px-4 py-3 font-medium">Estado</th>
              <th className="w-32 px-4 py-3 font-medium">Acciones</th>
            </tr>
          </thead>

          <tbody>
            {loading &&
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                  {Array.from({ length: 7 }).map((_, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-4 w-3/4 animate-pulse rounded-none bg-[var(--bg-hover)]" />
                    </td>
                  ))}
                </tr>
              ))}

            {!loading && products.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center">
                  <p className="text-[var(--text-2)]">No se encontraron productos.</p>
                  <p className="mt-1 text-xs text-[var(--text-4)]">
                    {search
                      ? "Probá con otro nombre o limpiá la búsqueda."
                      : "Agregá el primero con “Nuevo producto”."}
                  </p>
                </td>
              </tr>
            )}

            {!loading &&
              products.map((p) => {
                const activo = p.activo !== false;
                const sinPrecioVenta = getPrecio(p) <= 0;

                return (
                  <tr
                    key={p.id}
                    onClick={() => onSeleccionar?.(p)}
                    className={`cursor-pointer border-b border-[var(--border)] transition-colors last:border-0 ${
                      activo
                        ? "hover:bg-[var(--bg-hover)]"
                        : "bg-[var(--state-red-dim)] hover:bg-[var(--state-red)]/15"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-3)]">
                      {p.codigoBarras || "—"}
                    </td>

                    <td
                      className={`max-w-[14rem] truncate px-4 py-3 font-medium capitalize ${
                        activo ? "text-[var(--text-1)]" : "text-[var(--text-3)] italic"
                      }`}
                      title={p.nombre}
                    >
                      {p.nombre}
                    </td>

                    <td className="px-4 py-3">
                      {p.categoria ? (
                        <span className="inline-flex rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-2)] ring-1 ring-inset ring-[var(--border)]">
                          {p.categoria}
                        </span>
                      ) : (
                        <span className="text-[var(--text-4)]">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-[var(--text-2)]">{p.unidadMedida || "—"}</td>

                    <td className="px-4 py-3 text-right tabular-nums">
                      {sinPrecioVenta ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--state-amber-dim)] px-2.5 py-1 text-xs font-medium text-[var(--state-amber)] ring-1 ring-inset ring-amber-500/20">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                          Sin precio
                        </span>
                      ) : (
                        <span className="font-semibold text-[var(--text-1)]">
                          {formatPrecioVenta(p)}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                          activo
                            ? "bg-[var(--accent-dim)] text-[var(--accent-text)]"
                            : "bg-[var(--state-red-dim)] text-[var(--state-red)]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            activo ? "bg-[var(--accent)]" : "bg-red-400"
                          }`}
                        />
                        {activo ? "Activo" : "Inactivo"}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {/* Editar */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSeleccionar?.(p);
                          }}
                          className={`${iconBtn} !text-[var(--state-sky)]`}
                          title="Editar producto"
                          aria-label="Editar producto"
                        >
                          <Pencil size={16} />
                        </button>

                        {/* Precio de venta */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPrecio?.(p);
                          }}
                          className={`${iconBtn} ${
                            sinPrecioVenta
                              ? "bg-[var(--state-amber-dim)] !text-[var(--state-amber)]"
                              : "hover:!text-[var(--accent-text)]"
                          }`}
                          title={sinPrecioVenta ? "Definir precio de venta" : "Actualizar precio de venta"}
                          aria-label="Actualizar precio de venta"
                        >
                          <span className="text-sm leading-none font-semibold">Gs.</span>
                        </button>

                        {/* Activar / Desactivar */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleActivo?.(p);
                          }}
                          disabled={cambiandoEstadoId === p.id}
                          className={`${iconBtn} ${
                            activo ? "!text-[var(--state-red)]" : "!text-[var(--accent-text)]"
                          } disabled:opacity-30 disabled:pointer-events-none`}
                          title={activo ? "Desactivar producto" : "Activar producto"}
                          aria-label={activo ? "Desactivar producto" : "Activar producto"}
                        >
                          {activo ? <Ban size={16} /> : <Check size={16} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table></TableCard>


      {/* Paginación << < > >> */}
      {totalPages > 0 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={onPageChange}
          pageSize={pageSize}
          totalItems={totalItems || undefined}
        />
      )}
    </div>
  );
}
