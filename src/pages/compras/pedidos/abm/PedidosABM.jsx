
import PageHeader from "../../../../components/ui/PageHeader";
import SearchField from "../../../../components/ui/SearchField";
import { THEAD_ROW } from "../../../../components/ui/styles";
import TableCard from "../../../../components/ui/TableCard";
import { Link } from "react-router-dom";
import { Plus, XCircle, PenLine, Trash2, X, Search, PackageCheck } from "lucide-react";
import {
  getPedidos,
  getPedido,
  getPedidoParaRecibir,
  crearPedido,
  modificarPedido,
  cancelarPedido,
  apiErrorMessage,
} from "../../../../api/comprasApi";
import { getProveedores, getProveedorId, getProveedorNombre } from "../../../../api/proveedoresApi";
import { getProductos } from "../../../../api/productosApi";
import RecepcionPedidoModal from "../recepcion/RecepcionPedidoModal";
import Pagination from "../../../../components/ui/Pagination";
import CantidadInput from "../../../../components/ui/CantidadInput";
import { esPesable, CANTIDAD_MINIMA_KG } from "../../utils";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";

const ESTADOS = ["solicitado", "recibido", "cancelado"];

/* ───────────── Helpers ───────────── */

const fmtFecha = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("es-PY", { day: "2-digit", month: "2-digit", year: "numeric" });
};

function normEstado(e) {
  if (!e) return "solicitado";
  const v = String(e).toLowerCase();
  if (v === "recibida" || v === "recibido") return "recibido";
  if (v === "cancelado" || v === "cancelada") return "cancelado";
  return "solicitado";
}

// Clases completas para que Tailwind las detecte.
const ESTADO_STYLES = {
  solicitado: { label: "Solicitado", badge: "bg-[var(--state-amber-dim)] text-[var(--state-amber)]", dot: "bg-amber-400" },
  recibido: { label: "Recibido", badge: "bg-[var(--accent-dim)] text-[var(--accent-text)]", dot: "bg-[var(--accent)]" },
  cancelado: { label: "Cancelado", badge: "bg-[var(--state-red-dim)] text-[var(--state-red)]", dot: "bg-red-400" },
};

function EstadoBadge({ estado }) {
  const s = ESTADO_STYLES[normEstado(estado)];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

// Encabezado estándar de tabla: mismo color/peso que el resto de los listados
// (THEAD_ROW ya aporta fondo, tamaño, uppercase y color).
const thClass = "px-4 py-3 font-medium";

const actionBase = "flex h-8 w-8 items-center justify-center rounded-none transition-colors";

const fieldClass =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-2.5 text-sm text-[var(--text-1)] " +
  "placeholder:text-[var(--text-4)] outline-none transition focus:border-[var(--accent)]/60 focus:ring-2 focus:ring-[var(--accent)]/15";

/* ───────────── Página ───────────── */

export default function PedidosABM() {
  const [pedidos, setPedidos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [sinBackend, setSinBackend] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState("");
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalPedidos, setTotalPedidos] = useState(0);

  const [modal, setModal] = useState(false);     // false | "crear" | "editar"
  const [pedidoSel, setPedidoSel] = useState(null);
  const [recibirSel, setRecibirSel] = useState(null);
  const [cancelarSel, setCancelarSel] = useState(null);
  const [cancelando, setCancelando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [proveedores, setProveedores] = useState([]);
  const proveedoresMap = useMemo(() => {
    const m = {};
    for (const pr of proveedores) {
      const id = getProveedorId(pr) ?? pr.idProveedor;
      if (id != null) m[id] = pr;
    }
    return m;
  }, [proveedores]);

  function nombrePedidoProveedor(p) {
    if (!p) return "—";
    const id = p.idProveedor ?? p.id;
    const fromMap = id != null ? proveedoresMap[id] : null;
    if (fromMap) return getProveedorNombre(fromMap) || p.nombreProveedor || "—";
    return p.nombreProveedor || "—";
  }
  const [prodSearch, setProdSearch] = useState("");
  const [prodResults, setProdResults] = useState([]);
  const [prodPage, setProdPage] = useState(0);
  const [prodTotalPages, setProdTotalPages] = useState(0);
  const [prodTotalItems, setProdTotalItems] = useState(0);
  const [showProd, setShowProd] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPedidos({ estado: filtroEstado || undefined, page, pageSize: 15 });
      setPedidos(res.content);
      setTotalPages(res.totalPages);
      setTotalPedidos(typeof res.totalElements === "number" ? res.totalElements : 0);
      setSinBackend(false);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudieron cargar los pedidos");
      setPedidos([]);
      setTotalPages(0);
      setTotalPedidos(0);
      setSinBackend(true);
    } finally {
      setLoading(false);
    }
  }, [filtroEstado, page]);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    (async () => {
      try {
        const p = await getProveedores({ pageSize: 100 });
        const list = p?.content || p?.data?.content || p || [];
        setProveedores(list.filter((x) => x.activo !== false));
      } catch {
        setProveedores([]);
      }
    })();
  }, []);

  useEffect(() => {
    if (!showProd) { setProdResults([]); return; }
    setProdTotalPages(0);
    setProdTotalItems(0);
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        // signal: cancela la búsqueda anterior mientras se escribe (sin carreras).
        const res = await getProductos({ search: prodSearch || undefined, page: prodPage, pageSize: 8, signal: ac.signal });
        setProdResults(res.content || []);
        setProdTotalPages(res.totalPages ?? 0);
        setProdTotalItems(typeof res.totalElements === "number" ? res.totalElements : 0);
      } catch (err) {
        if (err?.code === "ERR_CANCELED" || err?.name === "CanceledError") return;
        setProdResults([]);
      }
    }, prodSearch.length > 0 ? 350 : 0);
    return () => { ac.abort(); clearTimeout(t); };
  }, [prodSearch, showProd, prodPage]);

  function abrirCrear() {
    setPedidoSel(null);
    setModal("crear");
    setError(null);
  }

  async function abrirEditar(id) {
    try {
      const data = await getPedido(id);
      setPedidoSel(data);
      setModal("editar");
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo cargar el pedido");
    }
  }

  async function confirmarCancelar() {
    if (!cancelarSel) return;
    setCancelando(true);
    setError(null);
    try {
      await cancelarPedido(cancelarSel.idPedido);
      setCancelarSel(null);
      await cargar();
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo cancelar el pedido");
    } finally {
      setCancelando(false);
    }
  }

  async function abrirRecepcion(p) {
    setError(null);
    try {
      const data = await getPedidoParaRecibir(p.idPedido);
      setRecibirSel(data);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo cargar el pedido para recepcionar");
    }
  }

  const filas = loading ? [] : pedidos;

  return (
    <div className="space-y-6">

      {/* Encabezado */}
      <PageHeader backTo="/compras" title="Pedidos" subtitle="Seguimiento de pedidos a proveedores" />

      {error && !sinBackend && (
        <div className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">{error}</div>
      )}

      {/* Barra superior: filtro de estado + acción principal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por estado">
          {[{ value: "", label: "Todos" }, ...ESTADOS.map((e) => ({ value: e, label: ESTADO_STYLES[e].label }))].map((opt) => {
            const activo = filtroEstado === opt.value;
            return (
              <button
                key={opt.value || "todos"}
                type="button"
                aria-pressed={activo}
                onClick={() => { setFiltroEstado(opt.value); setPage(0); }}
                className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                  activo
                    ? "border-[var(--accent)]/40 bg-[var(--accent)]/10 font-medium text-[var(--accent-text)]"
                    : "border-[var(--border)] bg-[var(--bg-panel)] text-[var(--text-2)] hover:border-[#3a3a44] hover:text-[var(--text-1)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={abrirCrear}
          className="flex items-center gap-2 whitespace-nowrap rounded-none bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-[var(--accent-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
        >
          <Plus className="h-4 w-4" />
          Generar pedido
        </button>
      </div>

      {/* Tabla */}
      <TableCard>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={THEAD_ROW}>
                <th className={`${thClass} w-24`}>N°</th>
                <th className={thClass}>Proveedor</th>
                <th className={`${thClass} w-36`}>Emisión</th>
                <th className={`${thClass} w-40`}>Estado</th>
                <th className={thClass}>Observación</th>
                <th className={`${thClass} w-40 text-right`}>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    {Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="px-4 py-3">
                        <div className="h-4 w-3/4 animate-pulse rounded-none bg-[var(--bg-hover)]" />
                      </td>
                    ))}
                  </tr>
                ))}

              {!loading && filas.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    {sinBackend ? (
                      <>
                        <p className="text-[var(--text-2)]">No se pudieron cargar los pedidos.</p>
                        <p className="mt-1 text-xs text-[var(--text-4)]">{error}</p>
                      </>
                    ) : (
                      <>
                        <p className="text-[var(--text-2)]">
                          No hay pedidos{filtroEstado ? ` con estado "${ESTADO_STYLES[filtroEstado].label.toLowerCase()}"` : ""}.
                        </p>
                        <p className="mt-1 text-xs text-[var(--text-4)]">
                          {filtroEstado
                            ? "Probá con otro estado o mirá todos los pedidos."
                            : "Creá el primero con “Generar pedido”."}
                        </p>
                      </>
                    )}
                  </td>
                </tr>
              )}

              {filas.map((p) => {
                const e = normEstado(p.estado);
                const editable = p.puedeEditarse ?? (e === "solicitado");
                const cancelable = p.puedeCancelarse ?? (e === "solicitado");
                const recibible = p.puedeRecibirse ?? (e === "solicitado");
                const sinAcciones = !recibible && !editable;

                return (
                  <tr
                    key={p.idPedido}
                    className={`border-b border-[var(--border)] transition-colors last:border-0 hover:bg-[var(--bg-hover)] ${
                      e === "cancelado" ? "opacity-60" : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text-2)]">#{p.idPedido}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-1)]">{nombrePedidoProveedor(p)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--text-2)]">{fmtFecha(p.fechaCreacion)}</td>
                    <td className="px-4 py-3">
                      <EstadoBadge estado={p.estado} />
                    </td>
                    <td
                      className="max-w-[220px] truncate px-4 py-3 text-xs text-[var(--text-3)]"
                      title={p.observaciones || undefined}
                    >
                      {p.observaciones || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {recibible && (
                          <button
                            type="button"
                            onClick={() => abrirRecepcion(p)}
                            title="Recepcionar pedido"
                            aria-label="Recepcionar pedido"
                            className={`${actionBase} bg-[var(--accent)]/10 text-[var(--accent-text)] hover:bg-[var(--accent)]/20`}
                          >
                            <PackageCheck className="h-4 w-4" />
                          </button>
                        )}
                        {editable && (
                          <button
                            type="button"
                            onClick={() => abrirEditar(p.idPedido)}
                            title="Editar pedido"
                            aria-label="Editar pedido"
                            className={`${actionBase} text-[var(--text-3)] hover:bg-[var(--state-sky-dim)] hover:text-[var(--state-sky)]`}
                          >
                            <PenLine className="h-4 w-4" />
                          </button>
                        )}
                        {editable && cancelable && (
                          <button
                            type="button"
                            onClick={() => setCancelarSel(p)}
                            title="Cancelar pedido"
                            aria-label="Cancelar pedido"
                            className={`${actionBase} text-[var(--text-3)] hover:bg-[var(--state-red-dim)] hover:text-[var(--state-red)]`}
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                        {sinAcciones && <span className="pr-2 text-xs text-[var(--text-3)]">—</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div></TableCard>

      {!sinBackend && pedidos.length > 0 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          pageSize={15}
          totalItems={totalPedidos}
        />
      )}

      {modal && (
        <PedidoModal
          modo={modal}
          pedido={pedidoSel}
          proveedores={proveedores}
          prodSearch={prodSearch}
          setProdSearch={setProdSearch}
          prodResults={prodResults}
          prodPage={prodPage}
          setProdPage={setProdPage}
          prodTotalPages={prodTotalPages}
          prodTotalItems={prodTotalItems}
          showProd={showProd}
          setShowProd={setShowProd}
          guardando={guardando}
          error={error}
          sinBackend={sinBackend}
          onGuardar={async (body) => {
            setGuardando(true);
            setError(null);
            try {
              if (modal === "editar") {
                await modificarPedido(pedidoSel.idPedido, body);
              } else {
                await crearPedido(body);
              }
              setModal(false);
              await cargar();
            } catch (err) {
              setError(apiErrorMessage(err) || "Error al guardar el pedido");
            } finally {
              setGuardando(false);
            }
          }}
          onCerrar={() => setModal(false)}
        />
      )}

      {recibirSel && (
        <RecepcionPedidoModal
          pedido={recibirSel}
          onClose={() => setRecibirSel(null)}
          onCambio={() => cargar()}
        />
      )}

      {cancelarSel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-4 rounded-none border border-[var(--border)] bg-[var(--bg-panel)] p-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="rounded-full bg-[var(--state-red-dim)] p-2 text-[var(--state-red)]">
                <XCircle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[var(--text-1)]">Cancelar pedido</h3>
                <p className="text-sm text-[var(--text-3)]">
                  {nombrePedidoProveedor(cancelarSel) || `Pedido #${cancelarSel.idPedido}`}
                </p>
              </div>
            </div>
            <p className="text-sm text-[var(--text-2)]">
              ¿Cancelar el pedido a {nombrePedidoProveedor(cancelarSel) || `#${cancelarSel.idPedido}`}?
              No se modificará el stock.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelarSel(null)} disabled={cancelando}
                className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)] disabled:opacity-40">
                No
              </button>
              <button type="button" onClick={confirmarCancelar} disabled={cancelando}
                className="rounded-none bg-red-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-400 disabled:opacity-40">
                {cancelando ? "Cancelando…" : "Sí, cancelar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────── Modal de pedido ───────────── */

function PedidoModal({
  modo, pedido, proveedores, prodSearch, setProdSearch, prodResults, prodPage, setProdPage, prodTotalPages,
  prodTotalItems, showProd, setShowProd, guardando, error, sinBackend, onGuardar, onCerrar,
}) {
  const esEditar = modo === "editar";
  const prodRef = useRef(null);
  const [formError, setFormError] = useState(null);
  const [errores, setErrores] = useState({});

  useEffect(() => {
    const handler = (e) => {
      if (prodRef.current && !prodRef.current.contains(e.target)) setShowProd(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [setShowProd]);

  const [form, setForm] = useState({
    idProveedor: pedido?.idProveedor ?? "",
    observaciones: pedido?.observaciones ?? "",
  });

  const [lineas, setLineas] = useState(() => {
    if (pedido?.detalles?.length) {
      return pedido.detalles.map((it) => {
        const unidadMedida = it.nombreUnidadMedida || "";
        const pesable = esPesable({ unidadMedida });
        const min = pesable ? CANTIDAD_MINIMA_KG : 1;
        const cant = Number(it.cantidad);
        return {
          idProducto: it.idProducto,
          nombre: it.nombreProducto || "",
          unidadMedida,
          cantidad: Number.isFinite(cant) && cant >= min ? Math.round(cant * 100) / 100 : min,
        };
      });
    }
    return [];
  });

  const agregarLinea = (prod) => {
    const existente = lineas.find((l) => l.idProducto === prod.id);
    if (existente) {
      // Re-agregar un producto suma su unidad mínima: 0.01 kg para pesables,
      // 1 unidad para el resto.
      const incremento = esPesable(existente) ? CANTIDAD_MINIMA_KG : 1;
      setLineas((prev) => prev.map((l) => l.idProducto === prod.id
        ? { ...l, cantidad: Math.round((Number(l.cantidad) + incremento) * 100) / 100 }
        : l));
    } else {
      setLineas((prev) => [...prev, {
        idProducto: prod.id,
        nombre: prod.name || prod.nombre || "",
        unidadMedida: prod.unitAbbreviation || prod.unidadMedida || "",
        cantidad: 1,
      }]);
    }
    setFormError(null);
    setProdSearch("");
    setShowProd(false);
  };

  const actualizarCantidad = (id, val) => {
    const texto = String(val ?? "").trim();
    setLineas((prev) => prev.map((l) => {
      if (l.idProducto !== id) return l;
      // Campo vacío: se conserva vacío (el submit lo rechaza) en vez de
      // reemplazarlo por 1 sin avisar.
      if (texto === "") return { ...l, cantidad: "" };
      const n = Number(texto.replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) return l;
      return { ...l, cantidad: esPesable(l) ? Math.round(n * 100) / 100 : Math.floor(n) };
    }));
  };

  const eliminarLinea = (id) => setLineas((prev) => prev.filter((l) => l.idProducto !== id));

  const handleSubmit = () => {
    setFormError(null);
    setErrores({});
    const focoError = (selector) => {
      const el = document.querySelector(selector);
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus({ preventScroll: true }); }
    };
    const e = {};
    if (!form.idProveedor) e.proveedor = "Seleccioná un proveedor";
    if (lineas.length === 0) e.productos = "Agregá al menos un producto";
    for (const l of lineas) {
      const cant = Number(l.cantidad);
      const min = esPesable(l) ? CANTIDAD_MINIMA_KG : 1;
      if (!Number.isFinite(cant) || cant < min) e.productos = `La cantidad de "${l.nombre}" debe ser al menos ${min}`;
    }
    if (Object.keys(e).length > 0) {
      setErrores(e);
      if (e.proveedor) return focoError("#pedido-proveedor");
      return focoError("#pedido-productos");
    }
    onGuardar({
      idProveedor: Number(form.idProveedor),
      observaciones: form.observaciones.trim() || null,
      detalles: lineas.map((l) => ({ idProducto: l.idProducto, cantidad: l.cantidad })),
    });
  };

  const mensajeError = formError || error;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <h2 className="text-sm font-semibold text-[var(--text-1)]">
            {esEditar ? `Editar pedido #${pedido?.idPedido}` : "Generar pedido"}
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {mensajeError && (
            <div className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-2 text-sm text-[var(--state-red)]">
              {mensajeError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-3)]">
                Proveedor <span className="text-[var(--state-red)]">*</span>
              </span>
              <select
                id="pedido-proveedor"
                value={form.idProveedor}
                onChange={(e) => { setForm({ ...form, idProveedor: e.target.value }); setFormError(null); setErrores((er) => ({ ...er, proveedor: null })); }}
                className={`${fieldClass} cursor-pointer`}
              >
                <option value="" className="bg-[var(--bg-panel)]">Seleccionar proveedor</option>
                {(esEditar && pedido?.idProveedor && !proveedores.some((x) => String(x.id ?? x.idProveedor) === String(pedido.idProveedor))) && (
                  <option value={pedido.idProveedor} className="bg-[var(--bg-panel)]">
                    {getProveedorNombre(pedido) || pedido.nombreProveedor || `Proveedor #${pedido.idProveedor}`} (inactivo)
                  </option>
                )}
                {proveedores.map((p) => (
                  <option key={p.id ?? p.idProveedor} value={p.id ?? p.idProveedor} className="bg-[var(--bg-panel)]">{p.tipoPersona === "FISICA" ? [p.nombre, p.apellido].filter(Boolean).join(" ") : p.nombre}</option>
                ))}
              </select>
              {errores.proveedor && (
                <p className="text-[11px] text-[var(--state-red)]">{errores.proveedor}</p>
              )}
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-3)]">Observación</span>
              <input
                value={form.observaciones}
                onChange={(e) => setForm({ ...form, observaciones: e.target.value })}
                placeholder="Opcional"
                className={fieldClass}
              />
            </label>
          </div>

          {/* Buscador de productos */}
          <div className="space-y-1">
            <span className="text-xs text-[var(--text-3)]">Productos</span>
            <div ref={prodRef} className="relative">
              {errores.productos && (
                <p className="text-[11px] text-[var(--state-red)]">{errores.productos}</p>
              )}
              <SearchField
                id="pedido-productos"
                value={prodSearch}
                onChange={(v) => { setProdSearch(v); setProdPage(0); setShowProd(true); setErrores((er) => ({ ...er, productos: null })); }}
                onFocus={() => { setProdPage(0); setShowProd(true); }}
                placeholder="Buscar producto por nombre..."
                ariaLabel="Buscar producto por nombre"
              />
              {showProd && (
                <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-xl shadow-black/40">
                  {prodResults.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-[var(--text-3)]">No se encontraron productos.</p>
                  ) : prodResults.map((p) => {
                    const um = p.unitAbbreviation || p.unidadMedida;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => agregarLinea(p)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm text-[var(--text-1)] transition-colors hover:bg-[var(--bg-subtle)]"
                      >
                        <span className="truncate">{p.name || p.nombre}</span>
                        {um && (
                          <span className="shrink-0 rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--text-3)]">
                            {um}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {prodTotalPages > 1 && (
                    <Pagination
                      page={prodPage}
                      totalPages={prodTotalPages}
                      onPageChange={setProdPage}
                      pageSize={8}
                      totalItems={prodTotalItems}
                      className="border-t border-[var(--border)] px-3 py-1.5"
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Líneas del pedido */}
          {lineas.length > 0 ? (
            <TableCard>
              <table className="w-full text-sm">
                <thead>
                  <tr className={THEAD_ROW}>
                    <th className="px-4 py-3 font-medium">Producto</th>
                    <th className="w-24 px-4 py-3 text-center font-medium">U.M.</th>
                    <th className="w-32 px-4 py-3 text-right font-medium">Cantidad</th>
                    <th className="w-12 px-4 py-3" aria-label="Quitar" />
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((l) => (
                    <tr key={l.idProducto} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3 font-medium text-[var(--text-1)]">{l.nombre || `Producto #${l.idProducto}`}</td>
                      <td className="px-4 py-3 text-center text-[var(--text-3)]">{l.unidadMedida || "—"}</td>
                      <td className="px-4 py-3">
                        <CantidadInput
                          unidadMedida={l.unidadMedida}
                          value={l.cantidad}
                          onChange={(v) => actualizarCantidad(l.idProducto, v)}
                          ariaLabel={`Cantidad de ${l.nombre || "producto"}`}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => eliminarLinea(l.idProducto)}
                          title="Quitar producto"
                          aria-label="Quitar producto"
                          className="flex h-8 w-8 items-center justify-center rounded-none text-[var(--text-3)] transition-colors hover:bg-[var(--state-red-dim)] hover:text-[var(--state-red)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></TableCard>

          ) : (
            <div className="rounded-none border border-dashed border-[var(--border)] px-4 py-8 text-center">
              <p className="text-sm text-[var(--text-2)]">Todavía no agregaste productos a este pedido.</p>
              <p className="mt-1 text-xs text-[var(--text-3)]">Buscá un producto arriba para sumarlo.</p>
            </div>
          )}

          {/* Pie */}
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <span className="text-sm text-[var(--text-3)]">
              {lineas.length > 0
                ? `${lineas.length} producto${lineas.length !== 1 ? "s" : ""}`
                : "Ningún producto seleccionado"}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onCerrar}
                className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2.5 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={guardando || sinBackend}
                className="flex items-center gap-2 rounded-none bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-black transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:bg-[#1b2e23] disabled:text-[#6bd695]/40"
              >
                {guardando ? "Guardando..." : esEditar ? "Guardar cambios" : "Crear pedido"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
