import { getEstadoStock } from "../utils";
import { THEAD_ROW } from "../../../components/ui/styles";
import TableCard from "../../../components/ui/TableCard";
import Pagination from "../../../components/ui/Pagination";
import { fmtCantidad } from "../../../utils/cantidad";

const estadoStockConfig = {
  normal: { label: "Normal", cls: "bg-[var(--accent-dim)] text-[var(--accent-text)]" },
  bajo: { label: "Bajo", cls: "bg-[var(--state-amber-dim)] text-[var(--state-amber)]" },
  sin: { label: "Sin stock", cls: "bg-[var(--state-red-dim)] text-[var(--state-red)]" },
  desconocido: { label: "Desconocido", cls: "bg-[var(--bg-hover)] text-[var(--text-3)]" },
};

export default function ConsultaInventarioReport({
  productos,
  loading,
  currentPage = 0,
  totalPages = 1,
  totalItems = 0,
  setCurrentPage,
}) {
  const count = productos?.length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <TableCard>
        <table className="w-full text-sm">
          <thead>
            <tr className={THEAD_ROW}>
              <th className="px-4 py-3 font-medium">Código</th>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 font-medium">Categoría</th>
              <th className="px-4 py-3 font-medium">Unidad</th>
              <th className="px-4 py-3 font-medium text-right">Stock actual</th>
              <th className="px-4 py-3 font-medium">Estado</th>
            </tr>
          </thead>

          <tbody>
            {loading && (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                  {Array.from({ length: 6 }).map((_, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-4 bg-[var(--bg-hover)] rounded-none animate-pulse w-3/4" />
                    </td>
                  ))}
                </tr>
              ))
            )}

            {!loading && count === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[var(--text-4)]">
                  No hay productos que coincidan con los filtros.
                </td>
              </tr>
            )}

            {!loading &&
              productos.map((p) => {
                const rawStock = p.stockActual ?? p.stock;
                const stockUnknown =
                  rawStock === "" || rawStock === undefined || rawStock === null;
                const stock = Number(rawStock ?? 0);
                // El back guarda numeric(...,2): mostrar hasta 2 decimales,
                // sin arrastrar ceros innecesarios.
                const stockText =
                  stockUnknown || !Number.isFinite(stock) ? "—" : fmtCantidad(stock);
                const estado = getEstadoStock(p);
                const estadoCfg = estadoStockConfig[estado] || estadoStockConfig.desconocido;

                return (
                  <tr
                    key={p.id}
                    className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-3)] font-mono text-xs">
                      {p.codigoBarras || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[var(--text-1)] font-medium truncate max-w-[14rem]" title={p.nombre}>
                        {p.nombre}
                      </p>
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
                    <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">
                      {stockText}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${estadoCfg.cls}`}>
                        {estadoCfg.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table></TableCard>


      {!loading && totalItems > 0 && (
        <Pagination
          page={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          pageSize={10}
          totalItems={totalItems}
        />
      )}
    </div>
  );
}
