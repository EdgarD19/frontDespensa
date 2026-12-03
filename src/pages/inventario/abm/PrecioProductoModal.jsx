import { useEffect, useState } from "react";
import { TABLE_SHELL,THEAD_ROW } from "../../../components/ui/styles";
import { X, Save, History, Search, Clock } from "lucide-react";
import { getHistorialPrecios, updateProductoPrecio, cancelarProgramacionPrecio, getProductoById } from "../../../api/productosApi";
import { apiErrorMessage } from "../../../api/errors";
import { moneyGs } from "../../../utils/money";

const inputClass =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-2 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:border-[var(--accent)] outline-none transition-colors";

// ISO → DD/MM/AAAA (con hora si el valor la trae). Los "yyyy-MM-dd" crudos
// quedan solo para inputs/`type="date"` y comparaciones; lo visible se formatea.
function fmtFechaEs(v) {
  if (!v) return "—";
  const s = String(v).trim();

  // `new Date("YYYY-MM-DD")` se interpreta como UTC y en Paraguay mostraba el
  // día anterior. Las fechas sin hora se formatean sin pasar por Date.
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (soloFecha) return `${soloFecha[3]}/${soloFecha[2]}/${soloFecha[1]}`;

  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.replace("T", " ");
  const fecha = d.toLocaleDateString("es-PY", { day: "2-digit", month: "2-digit", year: "numeric" });
  const hora = s.includes("T") ? d.toLocaleTimeString("es-PY", { hour: "2-digit", minute: "2-digit" }) : "";
  return hora ? `${fecha} ${hora}` : fecha;
}

export default function PrecioProductoModal({ producto, onClose, onPrecioActualizado }) {
  const [nuevoPrecio, setNuevoPrecio] = useState("");
  const [fechaVigencia, setFechaVigencia] = useState("");
  const [historial, setHistorial] = useState([]);
  const [loading, setLoading] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [filtroFecha, setFiltroFecha] = useState("");

  const [productoActual, setProductoActual] = useState(producto);

  useEffect(() => {
    setProductoActual(producto);
  }, [producto]);

  useEffect(() => {
    if (!producto?.id) return;
    setNuevoPrecio(producto.precio ?? producto.precioVenta ?? "");
    setFechaVigencia("");
    cargarHistorial();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se reinicia solo al cambiar de producto; incluir precio/historial reiniciaría el input al tipear
  }, [producto?.id]);

  async function cargarHistorial() {
    if (!producto?.id) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await getHistorialPrecios(producto.id);
      setHistorial(rows);
    } catch (err) {
      setHistorial([]);
      setError(apiErrorMessage(err) || "No se pudo cargar el historial de precios.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelarProgramacion() {
    if (!productoActual?.id) return;
    setGuardando(true);
    setError(null);
    try {
      const updated = await cancelarProgramacionPrecio(productoActual.id);
      setProductoActual(updated);
      setAviso("Programación de precio cancelada.");
      await cargarHistorial();
      onPrecioActualizado?.(updated);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo cancelar la programación.");
    } finally {
      setGuardando(false);
    }
  }

  async function handleGuardar(e) {
    e.preventDefault();
    if (!productoActual?.id) return;
    const precio = Number(String(nuevoPrecio).replace(",", ".").trim());
    if (!Number.isFinite(precio) || precio <= 0) {
      setError("El precio de venta debe ser mayor que 0.");
      return;
    }
    if (!Number.isInteger(precio)) {
      setError("El precio de venta debe expresarse en guaraníes, sin decimales.");
      return;
    }
    let vigencia = null;
    if (fechaVigencia) {
      vigencia = new Date(fechaVigencia);
      if (Number.isNaN(vigencia.getTime())) {
        setError("La fecha de vigencia no es válida.");
        return;
      }
      if (vigencia.getTime() <= Date.now()) {
        setError("La fecha de vigencia debe ser futura (dejala vacía para aplicar el cambio ahora).");
        return;
      }
      // Formato ISO local sin zona: YYYY-MM-DDTHH:mm:ss
      const pad = (n) => String(n).padStart(2, "0");
      vigencia = `${vigencia.getFullYear()}-${pad(vigencia.getMonth() + 1)}-${pad(vigencia.getDate())}T${pad(vigencia.getHours())}:${pad(vigencia.getMinutes())}:${pad(vigencia.getSeconds())}`;
    }
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      await updateProductoPrecio(productoActual.id, precio, vigencia);
      let updated = null;
      try {
        updated = await getProductoById(productoActual.id);
      } catch {
        updated = null;
      }
      const base = updated?.id ? updated : productoActual;
      if (vigencia) {
        // Precio programado a futuro: NO reemplaza el precio vigente actual.
        // Si el GET del producto falló, igual reflejamos la programación local.
        const precioData = {
          ...base,
          id: productoActual.id,
          precioFuturo: base.precioFuturo ?? precio,
          fechaVigencia: base.fechaVigencia ?? vigencia,
        };
        setProductoActual(precioData);
        onPrecioActualizado?.(precioData);
        setAviso(`Precio programado: se aplicará el ${fmtFechaEs(vigencia)}.`);
        setNuevoPrecio("");
        setFechaVigencia("");
        await cargarHistorial();
        setGuardando(false);
      } else {
        const precioData = {
          ...base,
          id: productoActual.id,
          precioVenta: String(precio),
          precio: String(precio),
        };
        setProductoActual(precioData);
        onPrecioActualizado?.(precioData);
        setGuardando(false);
        onClose?.();
      }
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo actualizar el precio.");
      setGuardando(false);
    }
  }

  const historialFiltrado = filtroFecha
    ? historial.filter((h) => String(h.fecha || "").startsWith(filtroFecha))
    : historial;

  if (!producto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={() => { if (!guardando) onClose(); }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-sm font-semibold text-[var(--text-1)] truncate">
              Precio de venta — {producto.nombre}
            </h2>
          </div>
          <button type="button" onClick={onClose} disabled={guardando}
            className="p-1 rounded-none text-[var(--text-3)] hover:text-[var(--text-1)] hover:bg-[var(--bg-hover)] transition-colors shrink-0 disabled:opacity-40 disabled:pointer-events-none">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="text-xs text-[var(--state-red)] bg-[var(--state-red-dim)] border border-red-500/20 rounded-none px-3 py-2">
              {error}
            </div>
          )}
          {aviso && (
            <div className="text-xs text-[var(--accent-text)] bg-[var(--accent-dim)] border border-[var(--border-accent)] rounded-none px-3 py-2">
              {aviso}
            </div>
          )}
          {productoActual?.fechaVigencia && productoActual?.precioFuturo && (
            <div className="text-xs text-[var(--state-amber)] bg-[var(--state-amber-dim)] border border-amber-500/20 rounded-none px-3 py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                Precio a futuro pendiente: {moneyGs(productoActual.precioFuturo)} desde{" "}
                {fmtFechaEs(productoActual.fechaVigencia)}
              </span>
              <button type="button" onClick={handleCancelarProgramacion} disabled={guardando}
                className="shrink-0 rounded-none border border-amber-500/40 px-2 py-1 font-semibold text-[var(--state-amber)] hover:bg-amber-500/20 disabled:opacity-40 transition-colors">
                Cancelar
              </button>
            </div>
          )}

          {/* Actualizar precio */}
          <form onSubmit={handleGuardar} className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">Actualizar precio de venta</p>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
              <label className="block space-y-1">
                <span className="text-xs text-[var(--text-3)]">Nuevo precio de venta</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={nuevoPrecio}
                  onChange={(e) => setNuevoPrecio(e.target.value)}
                  placeholder="0"
                  className={`${inputClass} tabular-nums`}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[var(--text-3)]">Aplicar a futuro (opcional)</span>
                <input
                  type="datetime-local"
                  value={fechaVigencia}
                  onChange={(e) => setFechaVigencia(e.target.value)}
                  className={`${inputClass} [color-scheme:dark]`}
                />
              </label>
              <div className="flex items-end">
                <button type="submit" disabled={guardando}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-none bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors">
                  <Save className="w-4 h-4" />
                  {guardando ? "Guardando..." : fechaVigencia ? "Programar" : "Guardar"}
                </button>
              </div>
            </div>
          </form>

          <hr className="border-t border-[var(--border)]" />

          {/* Historial */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">
                Historial de precios
              </p>
              <label className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[var(--text-3)]" />
                <input
                  type="date"
                  value={filtroFecha}
                  onChange={(e) => setFiltroFecha(e.target.value)}
                  className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-2 py-1 text-xs text-[var(--text-1)] focus:border-[var(--accent)] outline-none transition-colors"
                />
              </label>
            </div>

            <div className={TABLE_SHELL}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={THEAD_ROW}>
                    <th className="px-4 py-3 font-medium">Fecha</th>
                    <th className="px-4 py-3 font-medium">Hora</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium">Anterior</th>
                    <th className="px-4 py-3 font-medium text-right">Precio venta</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-[var(--text-3)] text-sm">Cargando historial...</td>
                    </tr>
                  ) : historialFiltrado.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-[var(--text-3)] text-sm">
                        Sin registros de precio{historial.length === 0 ? " aún" : ""} para la fecha seleccionada.
                      </td>
                    </tr>
                  ) : (
                    historialFiltrado.map((h) => {
                      const esProgramado = h.estado === "PROGRAMADO";
                      const esVigente = h.estado === "VIGENTE";
                      const variacion = Number(h.variacionPorcentaje);
                      return (
                        <tr key={h.id} className={`border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-hover)] transition-colors ${esProgramado ? "bg-amber-500/5" : ""}`}>
                          <td className="px-4 py-3 text-[var(--text-1)]">{fmtFechaEs(h.fecha)}</td>
                          <td className="px-4 py-3 text-[var(--text-2)]">{h.hora || "—"}</td>
                          <td className="px-4 py-3">
                            {esProgramado ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--state-amber-dim)] border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-[var(--state-amber)]">
                                <Clock className="w-3 h-3" /> Programado
                              </span>
                            ) : esVigente ? (
                              <span className="rounded-full bg-[var(--accent-dim)] border border-[var(--border-accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                                Vigente
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-[var(--text-3)]">Histórico</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-[var(--text-2)] tabular-nums">
                            {h.precioVentaAnterior != null ? moneyGs(h.precioVentaAnterior) : "—"}
                            {Number.isFinite(variacion) && h.precioVentaAnterior != null && variacion !== 0 && (
                              <span className={`ml-1 text-[10px] ${variacion > 0 ? "text-[var(--accent-text)]" : "text-[var(--state-red)]"}`}>
                                ({variacion > 0 ? "+" : ""}{variacion}%)
                              </span>
                            )}
                          </td>
                          <td className={`px-4 py-3 text-right font-semibold tabular-nums ${esProgramado ? "text-[var(--state-amber)]" : "text-[var(--accent-text)]"}`}>
                            {moneyGs(h.precioVenta)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3 border-t border-[var(--border)] shrink-0">
          <button type="button" onClick={onClose}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2 text-sm text-[var(--text-2)] hover:text-[var(--text-1)] transition-colors">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}