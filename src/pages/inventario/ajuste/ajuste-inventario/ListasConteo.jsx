import { useState } from "react";
import { TABLE_SHELL,THEAD_ROW } from "../../../../components/ui/styles";
import TableCard from "../../../../components/ui/TableCard";
import { ClipboardList, FileText, PenLine, Check, X, Save, Ban } from "lucide-react";
import Pagination from "../../../../components/ui/Pagination";
import CantidadInput from "../../../../components/ui/CantidadInput";
import PlanillaConteo from "./PlanillaConteo";
import { parseConteo, unidadAdmiteDecimales } from "./utils";
import { fmtCantidad, redondearCantidad } from "../../../../utils/cantidad";

const ITEMS_PER_PAGE = 10;

const MOTIVO_LABELS = {
  ROBO: "Robo",
  MERMA: "Merma",
  REGALO: "Regalo",
  ERROR: "Error",
  AJUSTE: "Ajuste",
  OTROS: "Otros",
};
function nombreMotivo(m) { return MOTIVO_LABELS[m] || m || "—"; }

function fmtFechaHora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleString("es-PY", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return String(iso);
}

function EstadoBadge({ estado }) {
  const confirmado = estado === "CONFIRMADO";
  const desactivada = estado === "DESACTIVADO";
  return (
    <span
      className={`inline-flex text-xs px-2 py-0.5 rounded-full font-medium ${
        confirmado
          ? "bg-[var(--accent)]/10 text-[var(--accent-text)]"
          : desactivada
            ? "bg-[#5a5a6e]/10 text-[var(--text-2)]"
            : "bg-[var(--state-amber-dim)] text-[var(--state-amber)]"
      }`}
    >
      {confirmado ? "Confirmado" : desactivada ? "Desactivado" : "Borrador"}
    </span>
  );
}

function calcDiff(it) {
  const f = parseConteo(it.stockFisico);
  const s = Number(it.stockSistema ?? 0);
  if (!Number.isFinite(f) || !Number.isFinite(s)) return NaN;
  return redondearCantidad(f - s);
}

function completo(s) {
  return s.items.every((it) => String(it.stockFisico ?? "").trim() !== "");
}

export default function ListasConteo({
  sesiones,
  total = 0,
  aplicandoId,
  desactivandoId = null,
  filtroEstado = "",
  onFiltroEstadoChange,
  fechaDesde = "",
  onFechaDesdeChange,
  fechaHasta = "",
  onFechaHastaChange,
  filtroMotivo = "",
  onFiltroMotivoChange,
  onChangeFisico,
  onAplicar,
  onDesactivar,
  error,
  rangoFechasInvalido = false,
}) {
  const [cargarId, setCargarId] = useState(null);
  const [confirmarId, setConfirmarId] = useState(null);
  const [desactivarId, setDesactivarId] = useState(null);
  const [verPdfId, setVerPdfId] = useState(null);
  const [currentPage, setCurrentPage] = useState(0);

  const cargar = sesiones.find((s) => s.id === cargarId) || null;
  const confirmar = sesiones.find((s) => s.id === confirmarId) || null;
  const desactivar = sesiones.find((s) => s.id === desactivarId) || null;
  const verPdf = sesiones.find((s) => s.id === verPdfId) || null;
  const aplicandoConfirmar = aplicandoId === confirmar?.id;
  const desactivandoConfirm = desactivandoId === desactivar?.id;

  const filtrosActivos =
    filtroEstado !== "" || filtroMotivo !== "" || fechaDesde !== "" || fechaHasta !== "";

  const totalItems = sesiones.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages - 1);
  const pageSesiones = sesiones.slice(
    safePage * ITEMS_PER_PAGE,
    (safePage + 1) * ITEMS_PER_PAGE
  );

  if (total === 0) {
    return (
      <div className="rounded-none border border-dashed border-[var(--border)] bg-[var(--bg-panel)]/50 p-10 text-center text-sm text-[var(--text-3)]">
        Aún no generaste listas de conteo. Usá el botón "Nueva lista" para
        crear la primera.
      </div>
    );
  }

  return (
    <div className={TABLE_SHELL}>
      <div className="px-5 py-4 border-b border-[var(--border)]">
        <div className="flex items-center gap-3 flex-wrap">
          <ClipboardList className="w-5 h-5 text-[var(--accent-text)] shrink-0" aria-hidden />
          <h2 className="text-base font-semibold text-[var(--text-1)]">Listas Generadas</h2>
          <span className="ml-auto text-xs text-[var(--text-3)] tabular-nums whitespace-nowrap">
            {total} lista{total !== 1 ? "s" : ""}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-3)]">
              Estado
            </span>
            <select
              value={filtroEstado}
              onChange={(e) => {
                onFiltroEstadoChange?.(e.target.value);
                setCurrentPage(0);
              }}
              className="w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-xs text-[var(--text-1)] focus:border-[var(--accent)] outline-none transition-colors"
            >
              <option value="">Todos</option>
              <option value="BORRADOR">Borradores</option>
              <option value="CONFIRMADO">Confirmadas</option>
              <option value="DESACTIVADO">Desactivadas</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-3)]">
              Motivo
            </span>
            <select
              value={filtroMotivo}
              onChange={(e) => {
                onFiltroMotivoChange?.(e.target.value);
                setCurrentPage(0);
              }}
              className="w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-xs text-[var(--text-1)] focus:border-[var(--accent)] outline-none transition-colors"
            >
              <option value="">Todos</option>
              {Object.entries(MOTIVO_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-3)]">
              Desde
            </span>
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => {
                onFechaDesdeChange?.(e.target.value);
                setCurrentPage(0);
              }}
              className="w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-xs text-[var(--text-1)] focus:border-[var(--accent)] outline-none transition-colors"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-3)]">
              Hasta
            </span>
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => {
                onFechaHastaChange?.(e.target.value);
                setCurrentPage(0);
              }}
              className="w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-xs text-[var(--text-1)] focus:border-[var(--accent)] outline-none transition-colors"
            />
          </label>
        </div>

        {rangoFechasInvalido ? (
          <p role="alert" className="mt-3 text-xs text-[var(--state-amber)]">
            La fecha "Desde" no puede ser posterior a la fecha "Hasta".
          </p>
        ) : null}

        {filtrosActivos ? (
          <button
            type="button"
            onClick={() => {
              onFiltroEstadoChange?.("");
              onFiltroMotivoChange?.("");
              onFechaDesdeChange?.("");
              onFechaHastaChange?.("");
              setCurrentPage(0);
            }}
            className="mt-3 text-xs font-medium text-[var(--accent-text)] hover:text-[var(--accent-text)] transition-colors"
          >
            Limpiar filtros
          </button>
        ) : null}
      </div>

      {verPdf ? (
        <div className="px-5 py-6 bg-[var(--bg-subtle)]">
          <PlanillaConteo
            sesion={verPdf}
            modo={verPdf.estado === "CONFIRMADO" ? "informe" : "conteo"}
            onVolver={() => setVerPdfId(null)}
          />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-3 font-medium">N° Registro</th>
                  <th className="px-4 py-3 font-medium">Fecha/Hora</th>
                  <th className="px-4 py-3 font-medium">Motivo</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {totalItems === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-[var(--text-3)]">
                      {rangoFechasInvalido
                        ? "Corregí el rango de fechas para ver las listas."
                        : filtrosActivos
                          ? "No se encontraron listas con esos filtros."
                          : "Aún no generaste listas de conteo."}
                    </td>
                  </tr>
                ) : (
                pageSesiones.map((s) => {
                  const listo = completo(s);
                  const aplicado = s.estado === "CONFIRMADO";
                  const desactivada = s.estado === "DESACTIVADO";
                  return (
                  <tr key={s.id} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 font-semibold text-[var(--text-1)] tabular-nums">
                      #{s.id}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-2)] whitespace-nowrap">
                      {fmtFechaHora(s.fechaHora)}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-1)]">
                      {nombreMotivo(s.motivo)}
                    </td>
                    <td className="px-4 py-3">
                      <EstadoBadge estado={s.estado} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setVerPdfId(s.id)}
                          className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent)]/10 transition-colors"
                          title="Planilla / PDF"
                          aria-label="Ver e imprimir la planilla de la lista"
                        >
                          <FileText size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCargarId(s.id)}
                          disabled={desactivada}
                          className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent)]/10 transition-colors disabled:opacity-25 disabled:pointer-events-none"
                          title={
                            aplicado
                              ? "Ver carga de stock"
                              : desactivada
                                ? "Lista desactivada"
                                : "Cargar stock físico"
                          }
                          aria-label="Cargar stock físico"
                        >
                          <PenLine size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmarId(s.id)}
                          disabled={aplicado || desactivada || !listo}
                          className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent)]/10 transition-colors disabled:opacity-25 disabled:pointer-events-none"
                          title={
                            desactivada
                              ? "Lista desactivada"
                              : listo
                                ? "Confirmar ajuste"
                                : "Cargá el stock físico primero"
                          }
                          aria-label="Confirmar ajuste"
                        >
                          <Check size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDesactivarId(s.id)}
                          disabled={aplicado || desactivada || desactivandoId === s.id}
                          className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--state-red)] hover:bg-[var(--state-red-dim)] transition-colors disabled:opacity-25 disabled:pointer-events-none"
                          title={
                            aplicado
                              ? "Un ajuste aplicado (confirmado) no se puede desactivar"
                              : desactivada
                                ? "Lista ya desactivada"
                                : "Desactivar esta lista pendiente"
                          }
                          aria-label="Desactivar lista"
                        >
                          <Ban size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>

          {totalItems > 0 && (
            <Pagination
              page={safePage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              pageSize={ITEMS_PER_PAGE}
              totalItems={totalItems}
              className="px-5 py-4 border-t border-[var(--border)]"
            />
          )}
        </>
      )}

      {/* Modal: cargar stock físico (solo producto + stock a cargar) */}
      {cargar && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-2xl max-h-[85vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text-1)]">
                  Cargar Stock Físico — Lista #{cargar.id}
                </h2>
                <p className="text-xs text-[var(--text-3)] mt-0.5">
                  {cargar.descripcion}
                  {cargar.motivo ? ` • ${cargar.motivo}` : ""}
                  {" • "}
                  {fmtFechaHora(cargar.fechaHora)}
                </p>
              </div>
              <button
                onClick={() => setCargarId(null)}
                className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className={THEAD_ROW}>
                    <th className="px-4 py-3 font-medium">Producto</th>
                    <th className="px-4 py-3 font-medium">Stock Físico a cargar</th>
                  </tr>
                </thead>
                <tbody>
                  {cargar.items.map((it) => (
                    <tr key={it.idProducto} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3 min-w-[12rem]">
                        <span className="font-medium text-[var(--text-1)] block truncate">
                          {it.nombre}
                        </span>
                        {it.unidadMedida ? (
                          <span className="text-xs text-[var(--text-3)]">
                            {it.unidadMedida}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 w-32">
                        {(() => {
                          const decimal = unidadAdmiteDecimales(it.unidadMedida);
                          return (
                            <CantidadInput
                              unidadMedida={decimal ? "KG" : "UN"}
                              value={it.stockFisico}
                              onChange={(v) => onChangeFisico(cargar.id, it.idProducto, v)}
                              disabled={cargar.estado === "CONFIRMADO"}
                              permitirCero
                              maxDecimales={2}
                              placeholder="contado"
                            />
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex items-center justify-between pt-1">
                <span className="text-sm text-[var(--text-3)]">
                  {cargar.items.filter((it) => String(it.stockFisico ?? "").trim() !== "").length} de {cargar.items.length} producto{cargar.items.length !== 1 ? "s" : ""} cargado{cargar.items.length !== 1 ? "s" : ""}
                </span>
                <button
                  type="button"
                  onClick={() => setCargarId(null)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black font-medium rounded-none transition-colors"
                >
                  Listo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: resumen y confirmación del ajuste */}
      {confirmar && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-3xl max-h-[85vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text-1)]">
                  Confirmar Ajuste — Lista #{confirmar.id}
                </h2>
                <p className="text-xs text-[var(--text-3)] mt-0.5">
                  {confirmar.descripcion}
                  {confirmar.motivo ? ` • ${confirmar.motivo}` : ""}
                  {" • "}
                  {fmtFechaHora(confirmar.fechaHora)}
                </p>
              </div>
              <button
                onClick={() => setConfirmarId(null)}
                className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]"
                >
                  {error}
                </div>
              )}

              <TableCard>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className={THEAD_ROW}>
                        <th className="px-4 py-3 font-medium">Producto</th>
                        <th className="px-4 py-3 text-right font-medium">Cant. en sistema</th>
                        <th className="px-4 py-3 text-right font-medium">Stock físico cargado</th>
                        <th className="px-4 py-3 text-right font-medium">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {confirmar.items.map((it) => {
                        const diff = calcDiff(it);
                        const diffValida = Number.isFinite(diff);
                        const diffCls =
                          !diffValida
                            ? "text-[var(--text-2)]"
                            : diff > 0
                              ? "text-[var(--accent-text)]"
                              : diff < 0
                                ? "text-[var(--state-red)]"
                                : "text-[var(--text-2)]";
                        return (
                          <tr key={it.idProducto} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                            <td className="px-4 py-3 min-w-[12rem]">
                              <span className="font-medium text-[var(--text-1)] block truncate">
                                {it.nombre}
                              </span>
                              {it.unidadMedida ? (
                                <span className="text-xs text-[var(--text-3)]">
                                  {it.unidadMedida}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-[var(--text-1)] whitespace-nowrap">
                              {fmtCantidad(it.stockSistema)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-[var(--text-1)] whitespace-nowrap">
                              {fmtCantidad(parseConteo(it.stockFisico))}
                            </td>
                            <td
                              className={`px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${diffCls}`}
                            >
                              {!diffValida
                                ? "—"
                                : diff > 0
                                  ? `+${fmtCantidad(diff)}`
                                  : fmtCantidad(diff)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div></TableCard>


              <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
                {confirmar.estado === "CONFIRMADO" ? (
                  <>
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--accent-text)]">
                      Lista aplicada.
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmarId(null)}
                      className="inline-flex items-center gap-2 px-6 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black font-medium rounded-none transition-colors"
                    >
                      Cerrar
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-sm text-[var(--text-3)]">
                      Al confirmar, el stock se actualiza al conteo físico.
                    </span>
                    <button
                      type="button"
                      onClick={() => onAplicar(confirmar.id)}
                      disabled={aplicandoConfirmar}
                      className="inline-flex items-center gap-2 px-6 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:pointer-events-none text-black font-medium rounded-none transition-colors"
                    >
                      <Save className="w-4 h-4" />
                      {aplicandoConfirmar ? "Aplicando…" : "Confirmar ajuste"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    {/* Modal: confirmar desactivación de una lista pendiente */}
      {desactivar && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text-1)]">
                  Desactivar Lista #{desactivar.id}
                </h2>
                <p className="text-xs text-[var(--text-3)] mt-0.5">
                  {desactivar.descripcion}
                  {desactivar.motivo ? ` • ${desactivar.motivo}` : ""}• {fmtFechaHora(desactivar.fechaHora)}
                </p>
              </div>
              <button
                onClick={() => setDesactivarId(null)}
                className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-[var(--text-2)]">
                ¿Desactivar esta lista pendiente? No se aplicará al stock.
              </p>
              <div className="flex items-center justify-end gap-3 pt-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setDesactivarId(null)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-[var(--text-2)] font-medium rounded-none transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDesactivar(desactivar.id);
                    setDesactivarId(null);
                  }}
                  disabled={desactivandoConfirm}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-red-500 hover:bg-red-400 disabled:opacity-40 disabled:pointer-events-none text-white font-semibold rounded-none transition-colors"
                >
                  <Ban className="w-4 h-4" />
                  {desactivandoConfirm ? "Desactivando…" : "Desactivar lista"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
