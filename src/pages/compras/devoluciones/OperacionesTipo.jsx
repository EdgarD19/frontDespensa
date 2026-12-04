import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { THEAD_ROW } from "../../../components/ui/styles";
import TableCard from "../../../components/ui/TableCard";

import PageHeader from "../../../components/ui/PageHeader";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  Plus, X, Save, Search, FileText, AlertTriangle, CheckCircle, ArrowLeft,
  ArrowLeftRight, Ban, ChevronLeft, PackageCheck, XCircle, FilePlus2, Eye, ListChecks, PackageOpen, Undo2, ShieldAlert,
} from "lucide-react";
import { getFacturasCompraCompletas, getFacturaCompraById, getTimbradosProveedor } from "../../../api/facturasCompraApi";
import {
  getIntercambiosCompletos,
  crearIntercambio,
  marcarIntercambioRecibido,
  cerrarIntercambio,
  cancelarIntercambio,
  getAnulacionesCompletas,
  anularFactura,
  getDevolucionesCompletas,
  crearDevolucion,
  completarDevolucion,
  cancelarDevolucion,
} from "../../../api/operacionesCompraApi";
import { apiErrorMessage } from "../../../api/errors";
import { SkeletonLines } from "../../../components/ui/Skeleton";
import { getTodosLosProductos, getProductoById } from "../../../api/productosApi";
import { getProveedores, getProveedorId, getProveedorNombre } from "../../../api/proveedoresApi";
import { formatoFactura, hoyAsuncion, estadoTimbrado, etiquetaTimbrado, fmtCant } from "../utils";
import CantidadInput from "../../../components/ui/CantidadInput";

const nfGsOp = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
function fmtMoneda(n) {
  const v = Number(n ?? 0);
  const abs = Math.abs(Math.round(v));
  return `${v < 0 ? "-" : ""}Gs. ${nfGsOp.format(abs)}`;
}

function fmtFecha(valor) {
  if (!valor) return "—";
  // LocalDate de Spring viene como "YYYY-MM-DD" sin zona horaria: se parsea como UTC
  // y toLocaleDateString lo desplaza un día atrás en Asunción (UTC-3).
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [yy, mm, dd] = valor.split("-").map(Number);
    return new Date(yy, mm - 1, dd).toLocaleDateString("es-PY");
  }
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? String(valor) : d.toLocaleDateString("es-PY");
}

function fmtFechaHora(valor) {
  if (!valor) return "—";
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? String(valor) : d.toLocaleString("es-PY", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/* ───────────── Estilos compartidos ───────────── */

const labelClass = "block text-xs text-[var(--text-3)] mb-1";

const fieldClass =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-1)] " +
  "placeholder:text-[var(--text-4)] outline-none transition focus:border-[var(--accent)]/60 focus:ring-2 focus:ring-[var(--accent)]/15 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const fieldMonoClass = `${fieldClass} tabular-nums tracking-wide`;

const thBase = "px-4 py-3 font-medium";

const iconBtn = "flex h-8 w-8 items-center justify-center rounded-none transition-colors";

const modalShell = "w-full rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl flex flex-col";

const CONFIG = {
  DEVOLUCION: {
    label: "Devolución",
    plural: "Devoluciones",
    accion: "devolución",
    nuevoLabel: "Nueva devolución",
    empty: "Aún no hay devoluciones registradas",
    subtitulo: "Devolvé productos de una factura y generá su reemplazo",
  },
  INTERCAMBIO: {
    label: "Intercambio",
    plural: "Intercambios",
    accion: "intercambio",
    nuevoLabel: "Nuevo intercambio",
    empty: "Aún no hay intercambios registrados",
    subtitulo: "Registrá productos a cambiar con el proveedor",
  },
  ANULACION: {
    label: "Anulación",
    plural: "Anulaciones",
    accion: "anulación",
    nuevoLabel: "Nueva anulación",
    empty: "Aún no hay anulaciones registradas",
    subtitulo: "Anulá una factura de compra registrada",
  },
};

// Estados de bloqueo al operar una factura, para la columna "Estado" del selector.
const ESTADO_BLOQUEO = {
  DEVOLUCION_PENDIENTE: { label: "Devolución pendiente", badge: "bg-[var(--state-amber-dim)] text-[var(--state-amber)]", dot: "bg-amber-400" },
  INTERCAMBIO_PENDIENTE: { label: "Intercambio pendiente", badge: "bg-[var(--state-amber-dim)] text-[var(--state-amber)]", dot: "bg-amber-400" },
  INTERCAMBIO_PROVEEDOR: { label: "Intercambio en curso", badge: "bg-[var(--state-sky-dim)] text-[var(--state-sky)]", dot: "bg-sky-400" },
  ESTADO_NO_RECIBIDA: { label: "No recibida", badge: "bg-[var(--bg-hover)] text-[var(--text-3)]", dot: "bg-[var(--text-3)]" },
  FUERA_DE_PLAZO: { label: "Fuera de plazo (15 días)", badge: "bg-[var(--state-red-dim)] text-[var(--state-red)]", dot: "bg-red-400" },
};

// Estado propio de la factura de compra.
const ESTADO_FACTURA = {
  RECIBIDA: { badge: "bg-[var(--accent-dim)] text-[var(--accent-text)]", dot: "bg-[var(--accent)]" },
  VIGENTE: { badge: "bg-[var(--accent-dim)] text-[var(--accent-text)]", dot: "bg-[var(--accent)]" },
  CANCELADA: { badge: "bg-[var(--bg-hover)] text-[var(--text-3)]", dot: "bg-[var(--text-3)]" },
  ANULADA: { badge: "bg-[var(--state-red-dim)] text-[var(--state-red)]", dot: "bg-red-400" },
};

// Clases completas para que Tailwind las detecte.
const ESTADO_STYLES = {
  PENDIENTE: { badge: "bg-[var(--state-amber-dim)] text-[var(--state-amber)]", dot: "bg-amber-400" },
  RECIBIDO: { badge: "bg-[var(--accent-dim)] text-[var(--accent-text)]", dot: "bg-[var(--accent)]" },
  PROCESADA: { badge: "bg-[var(--accent-dim)] text-[var(--accent-text)]", dot: "bg-[var(--accent)]" },
  COMPLETADA: { badge: "bg-[var(--accent-dim)] text-[var(--accent-text)]", dot: "bg-[var(--accent)]" },
  ANULADA: { badge: "bg-[var(--state-red-dim)] text-[var(--state-red)]", dot: "bg-red-400" },
  CERRADO: { badge: "bg-[var(--state-sky-dim)] text-[var(--state-sky)]", dot: "bg-sky-400" },
  CANCELADO: { badge: "bg-[var(--bg-hover)] text-[var(--text-3)]", dot: "bg-[var(--text-3)]" },
  CANCELADA: { badge: "bg-[var(--bg-hover)] text-[var(--text-3)]", dot: "bg-[var(--text-3)]" },
  RECHAZADA: { badge: "bg-[var(--state-red-dim)] text-[var(--state-red)]", dot: "bg-red-400" },
};

function EstadoBadge({ estado }) {
  const s = ESTADO_STYLES[estado] || { badge: "bg-[var(--bg-hover)] text-[var(--text-2)]", dot: "bg-[var(--text-3)]" };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {estado || "—"}
    </span>
  );
}

// EstadoBadge para la columna "Estado" del selector de facturas: muestra el motivo
// de bloqueo si la factura no se puede operar, o su estado propio si está libre.
function EstadoFacturaBadge({ estado, bloqueada, motivo }) {
  const key = String(estado || "").toUpperCase();
  const cfg = bloqueada ? ESTADO_BLOQUEO[key] : ESTADO_FACTURA[key];
  const s = cfg || { badge: "bg-[var(--bg-hover)] text-[var(--text-2)]", dot: "bg-[var(--text-3)]" };
  const texto = cfg?.label || key || "—";
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-medium ${s.badge}`}
      title={bloqueada && motivo ? motivo : undefined}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.dot}`} />
      {texto}
    </span>
  );
}

function useEscape(onCerrar) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar]);
}

// Convierte una OrdenIntercambioResponse (backend) a la forma interna de la tabla.
function formatearIntercambio(o) {
  const detalles = o.detalles || [];
  return {
    id: `ic-${o.idOrdenIntercambio}`,
    tipo: "INTERCAMBIO",
    estado: o.estado,
    fecha: o.fechaCreacion,
    fechaRecepcion: o.fechaRecepcion,
    fechaCierre: o.fechaCierre,
    facturaNumero: o.numeroOrden,
    proveedor: o.proveedorNombre,
    proveedorId: o.idProveedor,
    facturaId: o.idFactura ?? null,
    facturaVinculada: o.numeroFactura ?? null,
    total: detalles.reduce((sum, d) => sum + (Number(d.cantidad) * Number(d.precioUnitario) || Number(d.subtotal) || 0), 0),
    items: detalles.map((d) => ({
      idProducto: d.idProducto,
      producto: d.productoNombre,
      cantidad: d.cantidad,
      precioUnitario: d.precioUnitario,
      motivoIntercambio: d.motivoIntercambio,
    })),
    idOrdenIntercambio: o.idOrdenIntercambio,
  };
}

// Convierte una DevolucionResponse (backend) a la forma interna de la tabla.
function formatearDevolucion(d) {
  const detalles = d.detalles || [];
  return {
    id: `dv-${d.idDevolucion}`,
    tipo: "DEVOLUCION",
    estado: d.estado,
    fecha: d.fechaCreacion,
    fechaCompletacion: d.fechaCompletacion,
    facturaNumero: d.facturaOriginal?.numeroFactura,
    facturaOriginal: d.facturaOriginal?.numeroFactura,
    facturaNueva: d.facturaNueva?.numeroFactura ?? null,
    facturaId: d.facturaOriginal?.idFactura ?? null,
    proveedor: d.proveedor?.tipoPersona === "FISICA" ? [d.proveedor?.nombre, d.proveedor?.apellido].filter(Boolean).join(" ") : d.proveedor?.nombre,
    proveedorId: d.proveedor?.idProveedor,
    motivo: d.motivo,
    observaciones: d.observaciones,
    total: detalles.reduce((sum, x) => sum + (Number(x.cantidadDevuelta) * Number(x.precioUnitario) || 0), 0),
    items: detalles.map((x) => ({
      idProducto: x.producto?.idProducto,
      producto: x.producto?.nombre,
      cantidad: x.cantidadDevuelta,
      precioUnitario: x.precioUnitario,
      motivoDevolucion: x.motivoDevolucion,
    })),
    idDevolucion: d.idDevolucion,
  };
}

// Convierte una AnulacionFacturaResponse (backend) a la forma interna de la tabla.
function formatearAnulacion(a) {
  return {
    id: `an-${a.idAnulacion}`,
    tipo: "ANULACION",
    estado: "ANULADA",
    fecha: a.fechaAnulacion,
    facturaNumero: a.numeroFactura,
    facturaVinculada: a.numeroFactura,
    proveedor: a.proveedorNombre,
    proveedorId: a.idProveedor,
    facturaId: a.idFactura ?? null,
    motivo: a.motivo,
    total: null,
  };
}

/* ───────────── Página ───────────── */

export default function OperacionesTipo({ tipo }) {
  const cfg = CONFIG[tipo];
  const [operaciones, setOperaciones] = useState([]);
  const [cargandoOperaciones, setCargandoOperaciones] = useState(false);
  const [facturas, setFacturas] = useState([]);
  const [loadingFacturas, setLoadingFacturas] = useState(false);
  const [error, setError] = useState(null);
  const [errorOperacion, setErrorOperacion] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [registrando, setRegistrando] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [modalConfirmacion, setModalConfirmacion] = useState(null);
  const [modalFacturaNueva, setModalFacturaNueva] = useState(null);
  const [modalVerFactura, setModalVerFactura] = useState(null);
  const [modalVerDevolucion, setModalVerDevolucion] = useState(null);
  // Totales de anulaciones cuyo idFactura no está en la página de facturas cargada.
  const [totalesAnulacion, setTotalesAnulacion] = useState({});
  const [cargandoTotales, setCargandoTotales] = useState(false);
  // Facturas que el backend no permite operar (dev pendiente / intercambio pendiente /
  // estado no vigente). Se muestran atenuadas con su motivo y no se pueden seleccionar.
  const [facturasBloqueadas, setFacturasBloqueadas] = useState([]);
  // Sets cacheados de operaciones PENDIENTES (se cargan una sola vez por tipo).
  const [pendientes, setPendientes] = useState({ devFacturas: [], intFacturas: [], intProveedores: [] });
  const [proveedores, setProveedores] = useState([]);

  // El backend solo manda el nombre del proveedor en varias respuestas (intercambios,
  // anulaciones, facturas). Cargamos el listado completo para poder mostrar
  // "Nombre Apellido" en persona física.
  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const res = await getProveedores({ pageSize: 500, sortBy: "nombre", sortDir: "ASC" });
        if (activo) setProveedores(Array.isArray(res.content) ? res.content : []);
      } catch { /* sin proveedores */ }
    })();
    return () => { activo = false; };
  }, []);

  const proveedoresMap = useMemo(() => {
    const m = {};
    for (const pr of proveedores) {
      const id = getProveedorId(pr);
      if (id != null) m[id] = pr;
    }
    return m;
  }, [proveedores]);

  // Nombre a mostrar: usa el proveedor completo (nombre + apellido) cuando está
  // disponible; si no, cae al texto que mandó el backend.
  const nombreProv = useCallback((id, fallback) => {
    const key = Number(id);
    const pr = id != null && Number.isFinite(key) ? proveedoresMap[key] : null;
    if (pr) return getProveedorNombre(pr) || fallback || "—";
    return fallback || "—";
  }, [proveedoresMap]);

  const cargarFacturas = useCallback(async () => {
    setLoadingFacturas(true);
    setError(null);
    try {
      const res = await getFacturasCompraCompletas();
      setFacturas(Array.isArray(res) ? res : []);
    } catch (err) {
      console.error("Error al cargar facturas:", err);
      setError("No se pudieron cargar las facturas.");
    } finally {
      setLoadingFacturas(false);
    }
  }, []);

  useEffect(() => {
    cargarFacturas();
  }, [cargarFacturas]);

  const cargarOperaciones = useCallback(async () => {
    setCargandoOperaciones(true);
    setErrorOperacion(null);
    try {
      if (tipo === "DEVOLUCION") {
        const res = await getDevolucionesCompletas();
        setOperaciones(Array.isArray(res) ? res.map(formatearDevolucion) : []);
      } else if (tipo === "INTERCAMBIO") {
        const res = await getIntercambiosCompletos();
        setOperaciones(Array.isArray(res) ? res.map(formatearIntercambio) : []);
      } else {
        const res = await getAnulacionesCompletas();
        setOperaciones(Array.isArray(res) ? res.map(formatearAnulacion) : []);
      }
    } catch (err) {
      console.error("Error al cargar operaciones:", err);
      setErrorOperacion("No se pudieron cargar las operaciones.");
    } finally {
      setCargandoOperaciones(false);
    }
  }, [tipo]);

  useEffect(() => {
    cargarOperaciones();
  }, [cargarOperaciones]);

  // Carga UNA sola vez (y al refrescar) los IDs de operaciones PENDIENTES que bloquean.
  // Debe declararse antes de refrescarTodo (que lo invoca).
  const cargarPendientes = useCallback(async () => {
    const [devoluciones, intercambios] = await Promise.all([
      // El back filtra por estado: solo PENDIENTES (payload mínimo en vez de la tabla completa).
      getDevolucionesCompletas({ estado: "PENDIENTE", pageSize: 500 }).catch(() => []),
      getIntercambiosCompletos().catch(() => []),
    ]);
    setPendientes({
      devFacturas: (devoluciones || [])
        .filter((d) => String(d.estado || "").toUpperCase() === "PENDIENTE" && d.facturaOriginal?.idFactura != null)
        .map((d) => Number(d.facturaOriginal.idFactura)),
      intFacturas: (intercambios || [])
        .filter((o) => String(o.estado || "").toUpperCase() === "PENDIENTE" && o.idFactura != null)
        .map((o) => Number(o.idFactura)),
      intProveedores: (intercambios || [])
        .filter((o) => String(o.estado || "").toUpperCase() === "PENDIENTE" && o.idProveedor != null)
        .map((o) => Number(o.idProveedor)),
    });
  }, []);

  useEffect(() => {
    cargarPendientes();
  }, [cargarPendientes, tipo]);

  // Recarga operaciones y facturas (para reflejar anulaciones/facturas nuevas sin F5).
  const refrescarTodo = useCallback(() => {
    cargarOperaciones();
    cargarPendientes();
    if (tipo === "ANULACION" || tipo === "DEVOLUCION") cargarFacturas();
  }, [cargarOperaciones, cargarFacturas, cargarPendientes, tipo]);

  // Total de la factura original (para mostrar en anulaciones, ya que el backend no lo incluye).
  const totalFacturaById = useMemo(() => {
    const m = {};
    facturas.forEach((f) => { m[f.idFactura] = f.totalGeneral; });
    return m;
  }, [facturas]);

  // Carga los totales de anulaciones que no están en la página de facturas (1000 más recientes).
  const resolverTotalesAnulacion = useCallback(async (lista) => {
    const faltantes = (lista || []).filter(
      (a) => a.idFactura != null && totalFacturaById[a.idFactura] == null
    );
    if (faltantes.length === 0) return;
    setCargandoTotales(true);
    try {
      const resultados = await Promise.all(
        faltantes.map(async (a) => {
          try {
            const f = await getFacturaCompraById(a.idFactura);
            const detalles = Array.isArray(f?.detalles) ? f.detalles : [];
            const total = detalles.reduce(
              (sum, d) => sum + (Number(d.cantidad) * Number(d.precioUnitario) || 0),
              0
            );
            return [String(a.idFactura), total];
          } catch {
            return null;
          }
        })
      );
      setTotalesAnulacion((prev) => {
        const next = { ...prev };
        resultados.forEach((r) => { if (r) next[r[0]] = r[1]; });
        return next;
      });
    } finally {
      setCargandoTotales(false);
    }
  }, [totalFacturaById]);

  useEffect(() => {
    if (tipo === "ANULACION" && operaciones.length > 0) {
      resolverTotalesAnulacion(operaciones);
    }
  }, [tipo, operaciones, resolverTotalesAnulacion]);

  const handleRegistrar = async (op) => {
    // Doble clic: el segundo POST compite con el primero y el backend lo rechaza
    // con 500 por violar el UNIQUE de anulacion_factura.facturaCompra.
    if (registrando) return;
    setErrorOperacion(null);
    setAviso(null);
    setRegistrando(true);
    try {
      if (op.tipo === "INTERCAMBIO") {
        await crearIntercambio({
          idProveedor: op.proveedorId,
          idFactura: op.facturaId ?? undefined,
          numeroFactura: op.facturaNumero ?? undefined,
          detalles: (op.items || []).map((it) => ({
            idProducto: it.idProducto,
            cantidad: it.cantidad,
            motivoIntercambio: it.motivoIntercambio || op.motivo || "",
          })),
        });
        setAviso(`Intercambio registrado.`);
      } else if (op.tipo === "ANULACION") {
        const anulada = await anularFactura({ idFactura: op.facturaId, motivo: op.motivo || "" });
        setAviso(`Factura ${anulada.numeroFactura || ""} anulada.`);
      } else if (op.tipo === "DEVOLUCION") {
        await crearDevolucion({
          idFacturaOriginal: op.facturaId,
          motivo: op.motivo || "",
          observaciones: op.observaciones || "",
          detalles: (op.items || []).map((it) => ({
            idProducto: it.idProducto,
            cantidadDevuelta: it.cantidad,
            motivoDevolucion: it.motivoDevolucion || "",
          })),
        });
        setAviso(`Devolución registrada. El stock fue descontado.`);
      }
      setShowModal(false);
      refrescarTodo();
    } catch (err) {
      console.error("Error al registrar operación:", err);
      setErrorOperacion(apiErrorMessage(err));
    } finally {
      setRegistrando(false);
    }
  };

  const handleRegistrarFacturaNueva = async (op, datos) => {
    setErrorOperacion(null);
    setAviso(null);
    try {
      const numero = String(datos.numero || "").trim();
      if (!numero || !datos.idTimbrado) return;
      await completarDevolucion(op.idDevolucion, {
        idDevolucion: op.idDevolucion,
        idTimbrado: Number(datos.idTimbrado),
        numeroFacturaNueva: numero,
        fechaEmisionNueva: datos.fecha || hoyAsuncion(),
        observacionesFacturaNueva: "",
      });
      setAviso(`Devolución completada. La factura original quedó ANULADA.`);
      setModalFacturaNueva(null);
      refrescarTodo();
    } catch (err) {
      console.error("Error al completar devolución:", err);
      setErrorOperacion(apiErrorMessage(err));
    }
  };

  const handleCerrarIntercambio = async (op) => {
    setErrorOperacion(null);
    try {
      // Un solo paso: si aún está PENDIENTE, primero se marca RECIBIDO y luego se cierra.
      if (op.estado === "PENDIENTE") {
        await marcarIntercambioRecibido(op.idOrdenIntercambio);
        setAviso("Intercambio recibido. Cerrando orden y reponiendo stock...");
      }
      await cerrarIntercambio(op.idOrdenIntercambio);
      setAviso("Intercambio cerrado. El stock fue repuesto.");
      refrescarTodo();
    } catch (err) {
      console.error("Error al cerrar intercambio:", err);
      setErrorOperacion(apiErrorMessage(err));
    }
  };

  const handleCancelarIntercambio = async (op) => {
    setErrorOperacion(null);
    try {
      await cancelarIntercambio(op.idOrdenIntercambio);
      setAviso("Intercambio cancelado.");
      refrescarTodo();
    } catch (err) {
      console.error("Error al cancelar intercambio:", err);
      setErrorOperacion(apiErrorMessage(err));
    }
  };

  const handleCancelarDevolucion = async (op) => {
    setErrorOperacion(null);
    try {
      await cancelarDevolucion(op.idDevolucion);
      setAviso("Devolución cancelada. El stock fue repuesto.");
      refrescarTodo();
    } catch (err) {
      console.error("Error al cancelar devolución:", err);
      setErrorOperacion(apiErrorMessage(err));
    }
  };

  const handleVerFactura = (op) => {
    setErrorOperacion(null);
    setAviso(null);
    if (op.facturaId == null) {
      setAviso(`Esta ${cfg.accion} no tiene una factura vinculada.`);
      return;
    }
    setModalVerFactura({
      idFactura: op.facturaId,
      numeroFactura: op.facturaVinculada,
      items: op.items || [],
      estadoOperacion: op.estado,
      motivo: op.motivo || "",
    });
  };

// Facturas que no se pueden operar: se muestran atenuadas con su motivo y no clickeables.
  // Replica/amplía las reglas de negocio de los servicios del backend:
  //  - devolución PENDIENTE sobre la factura (bloquea devolución, intercambio y anulación)
  //  - intercambio PENDIENTE de la factura/proveedor (bloquea devolución y anulación)
  //  - factura no vigente: para devolución solo se acepta RECIBIDA/VIGENTE
  // Cálculo síncrono de las facturas bloqueadas (sin esperar nuevas llamadas HTTP).
  useEffect(() => {
    if (tipo !== "DEVOLUCION" && tipo !== "INTERCAMBIO" && tipo !== "ANULACION") {
      setFacturasBloqueadas([]);
      return;
    }
    const devSet = new Set(pendientes.devFacturas);
    const intFacturasSet = new Set(pendientes.intFacturas);
    // Plazo de la regla del back: despensa.devolucion.dias-permitidos (default 15).
    const hoy = new Date();
    const fueraDePlazo = (fechaEmision) => {
      const dia = String(fechaEmision || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
      const dias = Math.floor((hoy.getTime() - new Date(dia + "T00:00:00").getTime()) / 86400000);
      return dias > 15 ? dias : null;
    };
    const bloqueadas = [];
    facturas.forEach((f) => {
      const idf = Number(f.idFactura);
      const estado = String(f.estado || "").toUpperCase();
      if (devSet.has(idf)) {
        bloqueadas.push({ idFactura: idf, motivo: "Tiene una devolución pendiente", estado: "DEVOLUCION_PENDIENTE" });
      } else if (tipo === "INTERCAMBIO" && intFacturasSet.has(idf)) {
        bloqueadas.push({ idFactura: idf, motivo: "La factura ya tiene un intercambio pendiente", estado: "INTERCAMBIO_PENDIENTE" });
      } else if (tipo === "ANULACION" && intFacturasSet.has(idf)) {
        bloqueadas.push({ idFactura: idf, motivo: "La factura ya tiene un intercambio pendiente", estado: "INTERCAMBIO_PENDIENTE" });
      } else if (tipo === "DEVOLUCION" && intFacturasSet.has(idf)) {
        bloqueadas.push({ idFactura: idf, motivo: "La factura ya tiene un intercambio pendiente", estado: "INTERCAMBIO_PENDIENTE" });
      } else if (tipo === "DEVOLUCION" && estado !== "RECIBIDA" && estado !== "VIGENTE") {
        bloqueadas.push({ idFactura: idf, motivo: "La factura debe estar RECIBIDA", estado: "ESTADO_NO_RECIBIDA" });
      } else if (tipo === "DEVOLUCION") {
        // Espejo de DevolucionService: la devolución rechaza facturas emitidas
        // hace más de despensa.devolucion.dias-permitidos (15). Sin este filtro
        // el 400 llegaba recién al registrar el operativo.
        const dias = fueraDePlazo(f.fechaEmision);
        if (dias != null) {
          bloqueadas.push({
            idFactura: idf,
            motivo: `Fuera de plazo: emitida hace ${dias} días (máximo 15).`,
            estado: "FUERA_DE_PLAZO",
          });
        }
      }
    });
    setFacturasBloqueadas(bloqueadas);
  }, [tipo, facturas, pendientes]);

  return (
    <div className="space-y-6">
      <PageHeader
        backTo="/compras/devoluciones-intercambios"
        title={cfg.label}
        subtitle={cfg.subtitulo}
        right={
          <button
            type="button"
            onClick={() => { setErrorOperacion(null); setAviso(null); setShowModal(true); }}
            className="flex items-center gap-2 whitespace-nowrap rounded-none bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-black transition hover:bg-[var(--accent-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
          >
            <Plus className="h-4 w-4" />
            {cfg.nuevoLabel}
          </button>
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {error}
        </div>
      )}
      {errorOperacion && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {errorOperacion}
        </div>
      )}
      {aviso && (
        <div className="flex items-center gap-2 rounded-none border border-[var(--border-accent)] bg-[var(--accent-dim)] px-4 py-3 text-sm text-[var(--accent-text)]">
          <CheckCircle className="h-5 w-5 shrink-0" /> {aviso}
        </div>
      )}

      <div className="overflow-hidden border border-[var(--border)] bg-[var(--bg-panel)] shadow-lg shadow-black/20">
        {cargandoOperaciones && operaciones.length === 0 ? (
          <div className="divide-y divide-[var(--border)]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-3">
                {Array.from({ length: 5 }).map((__, j) => (
                  <div key={j} className="h-4 flex-1 animate-pulse rounded-none bg-[var(--bg-hover)]" />
                ))}
              </div>
            ))}
          </div>
        ) : operaciones.length === 0 && !errorOperacion ? (
          <div className="space-y-2 px-4 py-14 text-center">
            <FileText className="mx-auto h-10 w-10 text-[var(--text-4)]" />
            <p className="text-sm text-[var(--text-3)]">{cfg.empty}</p>
            <p className="text-xs text-[var(--text-3)]">
              Empezá con “Registrar {cfg.label.toLowerCase()}”.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className={thBase}>Fecha</th>
                  <th className={thBase}>Estado</th>
                  <th className={thBase}>{tipo === "INTERCAMBIO" ? "Factura" : "N° factura"}</th>
                  {tipo === "DEVOLUCION" && <th className={thBase}>Factura anulada</th>}
                  <th className={thBase}>Proveedor</th>
                  <th className={`${thBase} text-right`}>Total</th>
                  <th className={`${thBase} w-28`} aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {operaciones.map((op) => {
                  const totalAnulacion =
                    tipo === "ANULACION"
                      ? totalFacturaById[op.facturaId] ?? totalesAnulacion[String(op.facturaId)] ?? null
                      : null;
                  const numeroFactura =
                    tipo === "INTERCAMBIO"
                      ? op.facturaVinculada
                      : op.facturaVinculada || op.facturaNueva || op.facturaNumero;
                  return (
                    <tr key={op.id} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      <td className="whitespace-nowrap px-4 py-3 text-[var(--text-2)]">{fmtFechaHora(op.fecha)}</td>
                      <td className="px-4 py-3"><EstadoBadge estado={op.estado} /></td>
                      <td className="px-4 py-3 font-medium tabular-nums text-[var(--text-1)]">{numeroFactura || "—"}</td>
                      {tipo === "DEVOLUCION" && (
                        <td className="px-4 py-3 tabular-nums text-[var(--text-3)]">{op.facturaNueva ? op.facturaOriginal : "—"}</td>
                      )}
                      <td className="px-4 py-3 text-[var(--text-2)]">{nombreProv(op.proveedorId, op.proveedor)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[var(--text-1)]">
                        {tipo === "ANULACION" ? (
                          totalAnulacion != null
                            ? fmtMoneda(totalAnulacion)
                            : cargandoTotales
                              ? <span className="text-[var(--text-4)]">…</span>
                              : "—"
                        ) : fmtMoneda(op.total)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                            {op.tipo === "ANULACION" ? (
                              <button
                                type="button"
                                onClick={() => handleVerFactura(op)}
                                title={op.facturaId != null ? "Ver factura anulada" : "Esta anulación no tiene factura vinculada"}
                                aria-label="Ver factura anulada"
                                className={`${iconBtn} ${op.facturaId != null ? "text-[var(--text-3)] hover:bg-[var(--state-sky-dim)] hover:text-[var(--state-sky)]" : "text-[var(--text-4)]"}`}
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                            ) : op.tipo === "INTERCAMBIO" ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleVerFactura(op)}
                                  title={op.facturaId != null ? "Ver factura del intercambio" : "Este intercambio no tiene factura vinculada"}
                                  aria-label="Ver factura"
                                  className={`${iconBtn} ${op.facturaId != null ? "text-[var(--text-3)] hover:bg-[var(--state-sky-dim)] hover:text-[var(--state-sky)]" : "text-[var(--text-4)]"}`}
                                >
                                  <Eye className="h-4 w-4" />
                                </button>
                                {op.estado === "PENDIENTE" ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setModalConfirmacion({ tipo: "cierre", op })}
                                      title="Recibir el reemplazo y cerrar el intercambio en un solo paso (reponer stock)"
                                      aria-label="Recibir y cerrar intercambio"
                                      className={`${iconBtn} text-[var(--text-3)] hover:bg-[var(--accent-dim)] hover:text-[var(--accent-text)]`}
                                    >
                                      <PackageCheck className="h-4 w-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setModalConfirmacion({ tipo: "cancelacion", op })}
                                      title="Cancelar intercambio"
                                      aria-label="Cancelar intercambio"
                                      className={`${iconBtn} text-[var(--text-3)] hover:bg-[var(--state-red-dim)] hover:text-[var(--state-red)]`}
                                    >
                                      <XCircle className="h-4 w-4" />
                                    </button>
                                  </>
                                ) : op.estado === "RECIBIDO" ? (
                                  <button
                                    type="button"
                                    onClick={() => setModalConfirmacion({ tipo: "cierre", op })}
                                    title="Cerrar intercambio (reponer stock)"
                                    aria-label="Cerrar intercambio"
                                    className={`${iconBtn} text-[var(--text-3)] hover:bg-[var(--accent-dim)] hover:text-[var(--accent-text)]`}
                                  >
                                    <CheckCircle className="h-4 w-4" />
                                  </button>
                                ) : null}
                              </>
                            ) : op.tipo === "DEVOLUCION" && op.estado === "PENDIENTE" ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setModalVerDevolucion(op)}
                                  title="Ver lo que se va a devolver"
                                  aria-label="Ver devolución"
                                  className={`${iconBtn} text-[var(--text-3)] hover:bg-[var(--state-sky-dim)] hover:text-[var(--state-sky)]`}
                                >
                                  <Eye className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setModalFacturaNueva(op)}
                                  title="Registrar factura nueva (reemplazo)"
                                  aria-label="Registrar factura nueva"
                                  className={`${iconBtn} text-[var(--text-3)] hover:bg-[var(--accent-dim)] hover:text-[var(--accent-text)]`}
                                >
                                  <FilePlus2 className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setModalConfirmacion({ tipo: "cancelacionDev", op })}
                                  title="Cancelar devolución"
                                  aria-label="Cancelar devolución"
                                  className={`${iconBtn} text-[var(--text-3)] hover:bg-[var(--state-red-dim)] hover:text-[var(--state-red)]`}
                                >
                                  <XCircle className="h-4 w-4" />
                                </button>
                              </>
                            ) : (
                              <span className="pr-1 text-xs text-[var(--text-3)]">—</span>
                            )}
                          </div>
                        </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <NuevaOperacionModal
          tipo={tipo}
          facturas={facturas}
          loadingFacturas={loadingFacturas}
          facturasBloqueadas={facturasBloqueadas}
          onCerrar={() => setShowModal(false)}
          onRegistrar={handleRegistrar}
          registrando={registrando}
          nombreProv={nombreProv}
        />
      )}

      {modalFacturaNueva && (
        <RegistrarFacturaNuevaModal
          op={modalFacturaNueva}
          facturas={facturas}
          onCerrar={() => setModalFacturaNueva(null)}
          onConfirmar={handleRegistrarFacturaNueva}
          nombreProv={nombreProv}
        />
      )}

      {modalConfirmacion && (
        <ConfirmarAccionModal
          tipo={modalConfirmacion.tipo}
          op={modalConfirmacion.op}
          onCerrar={() => setModalConfirmacion(null)}
          onConfirmar={(sig) => {
            if (modalConfirmacion.tipo === "cierre") {
              handleCerrarIntercambio(sig);
            } else if (modalConfirmacion.tipo === "cancelacionDev") {
              handleCancelarDevolucion(sig);
            } else {
              handleCancelarIntercambio(sig);
            }
            setModalConfirmacion(null);
          }}
        />
      )}

      {modalVerFactura && (
        <VerFacturaModal
          facturaId={modalVerFactura.idFactura}
          numeroFactura={modalVerFactura.numeroFactura}
          items={modalVerFactura.items}
          estadoOperacion={modalVerFactura.estadoOperacion}
          motivo={modalVerFactura.motivo}
          tipoOp={tipo}
          nombreProv={nombreProv}
          onCerrar={() => setModalVerFactura(null)}
        />
      )}

      {modalVerDevolucion && (
        <VerDevolucionModal
          op={modalVerDevolucion}
          onCerrar={() => setModalVerDevolucion(null)}
          nombreProv={nombreProv}
        />
      )}
    </div>
  );
}

/* ───────────── Registrar factura nueva (reemplazo de devolución) ───────────── */

function RegistrarFacturaNuevaModal({ op, facturas, onCerrar, onConfirmar, nombreProv }) {
  const [numeroNueva, setNumeroNueva] = useState("");  const [tocado, setTocado] = useState(false);
  const [timbrados, setTimbrados] = useState([]);
  const [cargandoTimbrados, setCargandoTimbrados] = useState(Boolean(op.proveedorId));
  const [timbradoId, setTimbradoId] = useState("");
  const [fechaNueva] = useState(hoyAsuncion());

  const formatoValido = /^\d{3}-\d{3}-\d{7}$/.test(numeroNueva);
  const yaExiste = useMemo(() => (
    facturas.some((f) => String(f.numeroFactura) === String(numeroNueva.trim()))
  ), [facturas, numeroNueva]);
  const errorMsg = tocado && numeroNueva
    ? (!formatoValido
        ? "El número de factura debe tener el formato 000-000-0000000"
        : yaExiste
          ? `El número de factura ${numeroNueva.trim()} ya está registrado.`
          : null)
    : null;
  const timbradoSel = timbrados.find((t) => String(t.idTimbrado) === String(timbradoId)) || null;
  const estadoTimbradoSel = timbradoSel ? estadoTimbrado(timbradoSel, fechaNueva) : null;
  const timbradoBloqueado = estadoTimbradoSel && estadoTimbradoSel.tipo !== "vigente";
  const sinProveedor = !op.proveedorId;
  const puedeGuardar = !sinProveedor && formatoValido && !yaExiste && Boolean(timbradoId) && !timbradoBloqueado;

  useEffect(() => {
    if (!op.proveedorId) return;
    getTimbradosProveedor(op.proveedorId)
      .then((res) => setTimbrados(res?.content || []))
      .catch(() => setTimbrados([]))
      .finally(() => setCargandoTimbrados(false));
  }, [op.proveedorId]);

  // Si hay un único timbrado vigente, se selecciona automáticamente.
  useEffect(() => {
    if (timbrados.length === 0) return;
    const vigentes = timbrados.filter((t) => estadoTimbrado(t, fechaNueva).tipo === "vigente");
    if (vigentes.length === 1) setTimbradoId(String(vigentes[0].idTimbrado));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timbrados]);

  useEscape(onCerrar);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Registrar factura nueva"
        className={`${modalShell} max-w-2xl max-h-[90vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
            <FilePlus2 className="h-4 w-4 text-[var(--accent-text)]" />
            Registrar factura nueva
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="space-y-3 rounded-none border border-red-500/20 bg-[var(--state-red-dim)] p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--state-red)]">
              <FileText className="h-4 w-4" /> Factura original — quedará anulada
            </h3>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-[var(--text-3)]">N° factura</p>
                <p className="tabular-nums text-[var(--text-1)]">{op.facturaOriginal || op.facturaNumero}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-3)]">Proveedor</p>
                <p className="text-[var(--text-1)]">{nombreProv(op.proveedorId, op.proveedor)}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-3)]">Total</p>
                <p className="tabular-nums text-[var(--text-1)]">{fmtMoneda(op.total)}</p>
              </div>
            </div>
            {op.items?.length > 0 && (
              <div className="max-h-40 overflow-y-auto border border-[var(--border)] bg-[var(--bg-panel)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={THEAD_ROW}>
                      <th className="px-4 py-3 font-medium">Producto</th>
                      <th className="px-4 py-3 text-center font-medium">Cantidad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {op.items.map((it, i) => (
                      <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-3 text-[var(--text-2)]">{it.producto}</td>
                        <td className="px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{it.cantidad}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="numero-factura-nueva" className={labelClass}>
              N° factura nueva <span className="text-[var(--state-red)]">*</span>
            </label>
            <input
              id="numero-factura-nueva"
              type="text"
              value={numeroNueva}
              onChange={(e) => { setNumeroNueva(formatoFactura(e.target.value)); setTocado(false); }}
              onBlur={() => setTocado(true)}
              autoComplete="off"
              inputMode="numeric"
              placeholder="000-000-0000000"
              maxLength={15}
              autoFocus
              className={`${fieldMonoClass} ${errorMsg ? "border-red-500/50" : ""}`}
            />
            {errorMsg && <p className="mt-1 text-xs text-[var(--state-red)]">{errorMsg}</p>}
          </div>

          <div>
            <label htmlFor="dev-timbrado" className={labelClass}>
              Timbrado <span className="text-[var(--state-red)]">*</span>
            </label>
            {!op.proveedorId ? (
              <div className="rounded-none border border-amber-500/30 bg-[var(--state-amber-dim)] px-4 py-3 text-sm text-[var(--state-amber)]">
                Esta devolución no tiene un proveedor asociado, por lo que no se puede registrar la factura nueva.
              </div>
            ) : (
            <select
              id="dev-timbrado"
              value={timbradoId}
              onChange={(e) => setTimbradoId(e.target.value)}
              disabled={cargandoTimbrados}
              className={`${fieldClass} cursor-pointer [color-scheme:dark] ${timbradoBloqueado ? "border-red-500/50" : ""}`}
            >
              {cargandoTimbrados ? (
                <option value="">Cargando timbrados...</option>
              ) : timbrados.length === 0 ? (
                <option value="">Sin timbrados registrados</option>
              ) : (
                <>
                  <option value="">Seleccionar timbrado</option>
                  {timbrados.map((t) => {
                    const st = estadoTimbrado(t, fechaNueva);
                    return (
                      <option key={t.idTimbrado} value={t.idTimbrado}>
                        {t.numeroTimbrado} — {etiquetaTimbrado(st.tipo)}
                      </option>
                    );
                  })}
                </>
              )}
            </select>
            )}
            {timbradoSel && estadoTimbradoSel && estadoTimbradoSel.tipo !== "vigente" && (
              <p className="mt-1 text-xs text-[var(--state-red)]">{estadoTimbradoSel.msg}</p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
          >
            Volver
          </button>
          <button
            type="button"
            onClick={() => onConfirmar(op, { numero: numeroNueva, idTimbrado: timbradoId, fecha: fechaNueva })}
            disabled={!puedeGuardar}
            className="flex items-center gap-2 rounded-none bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-black transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-4 w-4" /> Registrar factura nueva
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ───────────── Ver factura vinculada a un intercambio ───────────── */

function VerFacturaModal({ facturaId, items = [], estadoOperacion, motivo = "", tipoOp, nombreProv, onCerrar }) {
  const [factura, setFactura] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let activo = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- estado de carga al (re)abrir el modal
    setCargando(true);
    setError(null);
    getFacturaCompraById(facturaId)
      .then((res) => { if (activo) setFactura(res ?? null); })
      .catch(() => { if (activo) setError("No se pudo cargar la factura."); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [facturaId]);

  useEscape(onCerrar);

  const detalles = factura?.detalles || [];
  const total = detalles.reduce((sum, d) => sum + (Number(d.cantidad) * Number(d.precioUnitario) || 0), 0);
  const cantIntercambio = useMemo(() => {
    const m = {};
    items.forEach((it) => { if (it.idProducto != null) m[String(it.idProducto)] = it.cantidad; });
    return m;
  }, [items]);

  const esIntercambio = tipoOp === "INTERCAMBIO";
  const esAnulacion = tipoOp === "ANULACION";
  const itemsConMotivo = items.filter((it) => it.motivoIntercambio?.trim());
  const tituloOp = esAnulacion ? "Factura anulada" : esIntercambio ? "Factura del intercambio" : "Factura de la devolución";
  const etiquetaEstado = esAnulacion
    ? "Estado de la factura"
    : esIntercambio ? "Estado de intercambio" : "Estado de la devolución";
  const totalTexto = esAnulacion ? "Total de la factura anulada" : esIntercambio ? "Total del intercambio" : "Total de la devolución";

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ver factura"
        className={`${modalShell} max-w-3xl max-h-[90vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
            <FileText className="h-4 w-4 text-[var(--state-sky)]" /> {tituloOp}
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {cargando ? (
            <div className="space-y-3 py-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-4 w-full animate-pulse rounded-none bg-[var(--bg-hover)]" />
              ))}
            </div>
          ) : error ? (
            <p className="py-8 text-center text-[var(--state-red)]">{error}</p>
          ) : !factura ? (
            <p className="py-8 text-center text-[var(--text-3)]">La factura no pudo cargarse.</p>
          ) : (
            <div className="space-y-4">
<div className="grid grid-cols-2 gap-4 rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm lg:grid-cols-4">
                <div>
                  <p className="text-xs text-[var(--text-3)]">N° factura</p>
                  <p className="tabular-nums text-[var(--text-1)]">{factura.numeroFactura}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Fecha emisión</p>
                  <p className="text-[var(--text-1)]">{fmtFecha(factura.fechaEmision)}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Proveedor</p>
                  <p className="text-[var(--text-1)]">{nombreProv(factura.idProveedor, factura.nombreProveedor)}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">{etiquetaEstado}</p>
                  <EstadoBadge estado={estadoOperacion || factura.estado} />
                </div>
              </div>

<TableCard>
                <table className="w-full text-sm">
                  <thead>
                    <tr className={THEAD_ROW}>
                      <th className="px-4 py-3 font-medium">Producto</th>
                      <th className="px-4 py-3 text-center font-medium">Cantidad</th>
                      {esIntercambio && (
                        <th className="px-4 py-3 text-center font-medium">Intercambio</th>
                      )}
                      <th className="px-4 py-3 text-right font-medium">P. unitario</th>
                      <th className="px-4 py-3 text-right font-medium">Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalles.map((d) => {
                      const cambiado = cantIntercambio[String(d.idProducto)] ?? null;
                      return (
                        <tr key={d.idProducto ?? d.idDetalle} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                          <td className="px-4 py-3 text-[var(--text-2)]">{d.nombreProducto}</td>
                          <td className="px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{fmtCant(d.cantidad)}</td>
                          {esIntercambio && (
                            <td className={`px-4 py-3 text-center tabular-nums ${cambiado != null ? "font-medium text-[var(--state-amber)]" : "text-[var(--text-4)]"}`}>
                              {cambiado != null ? cambiado : "—"}
                            </td>
                          )}
                          <td className="px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{fmtMoneda(d.precioUnitario)}</td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums text-[var(--text-1)]">{fmtMoneda(Number(d.cantidad) * Number(d.precioUnitario))}</td>
                        </tr>
                      );
                    })}
                    {detalles.length === 0 && (
                      <tr>
                        <td colSpan={esIntercambio ? 5 : 4} className="px-3 py-8 text-center text-[var(--text-4)]">La factura no tiene productos</td>
                      </tr>
                    )}
                  </tbody>
                </table></TableCard>


              <div className="flex justify-end border-t border-[var(--border)] pt-3">
                <p className="text-sm text-[var(--text-1)]">{totalTexto}: <span className={`text-lg font-bold tabular-nums ${esAnulacion ? "text-[var(--state-red)]" : "text-[var(--accent-text)]"}`}>{fmtMoneda(total)}</span></p>
              </div>

              {esAnulacion && (
                <div className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
                  <p className="text-xs text-[var(--text-3)]">Motivo de la anulación</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--text-2)]">
                    {motivo?.trim() ? motivo : "Sin motivo registrado."}
                  </p>
                </div>
              )}

              {esIntercambio && (
                <div className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
                  <p className="text-xs text-[var(--text-3)]">Motivo del intercambio</p>
                  {itemsConMotivo.length > 0 ? (
                    <div className="mt-1 space-y-1 text-sm text-[var(--text-2)]">
                      {itemsConMotivo.map((it, idx) => (
                        <p key={`${it.idProducto ?? "it"}-${idx}`} className="whitespace-pre-wrap break-words">
                          {it.producto ? <span className="text-[var(--text-3)]">{it.producto}: </span> : null}
                          {it.motivoIntercambio}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-[var(--text-2)]">Sin motivo registrado.</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ───────────── Ver lo que se va a devolver (devolución pendiente) ───────────── */

function VerDevolucionModal({ op, onCerrar, nombreProv }) {
  useEscape(onCerrar);

  const items = op.items || [];
  const itemsConMotivo = items.filter((it) => it.motivoDevolucion?.trim());
  const motivoGlobal = op.motivo?.trim() || "";
  const total = items.reduce((sum, it) => sum + (Number(it.cantidad) * Number(it.precioUnitario) || 0), 0);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ver devolución"
        className={`${modalShell} max-w-3xl max-h-[90vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
            <PackageOpen className="h-4 w-4 text-[var(--state-sky)]" /> Devolución a registrar
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-4 rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm lg:grid-cols-4">
            <div>
              <p className="text-xs text-[var(--text-3)]">Factura original</p>
              <p className="tabular-nums text-[var(--text-1)]">{op.facturaOriginal || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Fecha</p>
              <p className="text-[var(--text-1)]">{fmtFecha(op.fecha)}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Proveedor</p>
              <p className="text-[var(--text-1)]">{nombreProv(op.proveedorId, op.proveedor)}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Estado</p>
              <EstadoBadge estado={op.estado} />
            </div>
          </div>

          <TableCard>
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 text-center font-medium">Cantidad</th>
                  <th className="px-4 py-3 text-right font-medium">P. unitario</th>
                  <th className="px-4 py-3 text-right font-medium">Importe</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.idProducto ?? it.producto} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 text-[var(--text-2)]">{it.producto}</td>
                    <td className="px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{it.cantidad}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{fmtMoneda(it.precioUnitario)}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-[var(--text-1)]">{fmtMoneda(Number(it.cantidad) * Number(it.precioUnitario) || 0)}</td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-[var(--text-4)]">Esta devolución no tiene productos registrados.</td>
                  </tr>
                )}
              </tbody>
            </table></TableCard>
            {op.observaciones && (
              <div className="border-t border-[var(--border)] px-4 py-3 text-sm">
                <span className="text-xs text-[var(--text-3)]">Observaciones: </span>
                <span className="text-[var(--text-2)]">{op.observaciones}</span>
              </div>
            )}


          <div className="flex justify-end border-t border-[var(--border)] pt-3">
            <p className="text-sm text-[var(--text-1)]">Total a devolver: <span className="text-lg font-bold tabular-nums text-[var(--accent-text)]">{fmtMoneda(total)}</span></p>
          </div>

          <div className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
            <p className="text-xs text-[var(--text-3)]">Motivo de la devolución</p>
            {motivoGlobal ? (
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--text-2)]">{motivoGlobal}</p>
            ) : itemsConMotivo.length > 0 ? (
              <div className="mt-1 space-y-1 text-sm text-[var(--text-2)]">
                {itemsConMotivo.map((it, idx) => (
                  <p key={`${it.idProducto ?? "it"}-${idx}`} className="whitespace-pre-wrap break-words">
                    {it.producto ? <span className="text-[var(--text-3)]">{it.producto}: </span> : null}
                    {it.motivoDevolucion}
                  </p>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-[var(--text-2)]">Sin motivo registrado.</p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ───────────── Confirmación de acciones sobre una operación existente ───────────── */

function ConfirmarAccionModal({ tipo, op, onCerrar, onConfirmar }) {
  const esCierre = tipo === "cierre";
  const esCancelarDev = tipo === "cancelacionDev";
  const esDestructiva = !esCierre;

  useEscape(onCerrar);

  const textoAviso = esCierre
                      ? <>Se cerrará el intercambio al recibir el reemplazo y el stock se repondrá automáticamente.</>
                      : esCancelarDev
                        ? <>Se cancelará la devolución de la factura <span className="tabular-nums">{op.facturaOriginal || op.facturaNumero}</span>. El stock será repuesto automáticamente.</>
                        : <>Se cancelará el intercambio y quedará registrado en estado <span className="font-medium text-[var(--state-red)]">CANCELADA</span>.</>;

  const titulo = esCierre
      ? "Cerrar intercambio"
      : esCancelarDev
        ? "Cancelar devolución"
        : "Cancelar intercambio";

  const labelBoton = esCierre ? "Cerrar" : esCancelarDev ? "Cancelar devolución" : "Cancelar intercambio";

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={titulo}
        className={`${modalShell} max-w-md`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
            {esCierre ? (
              <CheckCircle className="h-4 w-4 text-[var(--accent-text)]" />
            ) : (
              <XCircle className="h-4 w-4 text-[var(--state-red)]" />
            )}
            {titulo}
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-sm leading-relaxed text-[var(--text-2)]">{textoAviso}</p>
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
          >
            Volver
          </button>
          <button
            type="button"
            onClick={() => onConfirmar(op)}
            className={`rounded-none px-4 py-3 text-sm font-semibold transition-colors ${
              esDestructiva ? "bg-red-500 text-white hover:bg-red-400" : "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]"
            }`}
          >
            {labelBoton}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ───────────── Wizard: nueva devolución / intercambio / anulación ───────────── */

function NuevaOperacionModal({ tipo, facturas, loadingFacturas, facturasBloqueadas = [], onCerrar, onRegistrar, registrando = false, nombreProv }) {
  const cfg = CONFIG[tipo];
  const [verDetalle, setVerDetalle] = useState(false);
  const [facturaSel, setFacturaSel] = useState(null);
  const [facturaDetalle, setFacturaDetalle] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [productosDevueltos, setProductosDevueltos] = useState({});
  const [productosEntregar, setProductosEntregar] = useState({});
  const [motivo, setMotivo] = useState("");

  const [filtroNumero, setFiltroNumero] = useState("");
  const [filtroProveedor, setFiltroProveedor] = useState("");
  const [filtroFechaDesde, setFiltroFechaDesde] = useState("");
  const [filtroFechaHasta, setFiltroFechaHasta] = useState("");

  // Catálogo de productos: map idProducto → unidad, para saber si la cantidad admite decimales (KG).
  const [unidadesById, setUnidadesById] = useState({});
  // El backend NO incluye stock en el detalle de la factura (DetalleFacturaResponse).
  // El stock real vive en ProductoResponse, así que se cachea por idProducto y se
  // inyecta en el detalle al abrir cada factura.
  const stockByIdRef = useRef({});

  const registrarStock = (producto) => {
    if (!producto || producto.id == null) return;
    const { stockActual } = producto;
    if (stockActual === "" || stockActual === null || stockActual === undefined) return;
    const stock = Number(stockActual);
    if (!Number.isFinite(stock)) return;
    stockByIdRef.current[Number(producto.id)] = stock;
  };

  useEffect(() => {
    let activo = true;
    getTodosLosProductos({ sortBy: "nombre", sortDirection: "asc" })
      .then((todos) => {
        if (!activo) return;
        const m = {};
        (todos || []).forEach((p) => {
          if (p.id != null) m[Number(p.id)] = p.unidadMedida || "";
          registrarStock(p);
        });
        setUnidadesById(m);
      })
      .catch(() => {});
    return () => { activo = false; };
  }, []);

  // Completa el stock de los productos que no estén en el catálogo cacheado
  // (catálogo truncado por paginación, producto nuevo o inactivo).
  const asegurarStocks = async (detalles = []) => {
    const ids = [...new Set(
      detalles
        .map((d) => Number(d?.idProducto))
        .filter((id) => Number.isFinite(id) && stockByIdRef.current[id] === undefined)
    )];
    if (ids.length === 0) return;
    const productos = await Promise.all(
      ids.map((id) => getProductoById(id).catch(() => null))
    );
    productos.forEach(registrarStock);
  };

  const conStock = (factura, detalles) => ({
    ...factura,
    detalles: (detalles || []).map((d) => {
      const stock = stockByIdRef.current[Number(d.idProducto)];
      return {
        ...d,
        stockActual: stock !== undefined ? stock : (d.stockActual ?? null),
      };
    }),
  });

  // Contador de selección para descartar respuestas fuera de orden (race condition).
  const seleccionSeq = useRef(0);

  // Vuelve al selector de facturas dejando la tabla igual que al abrir el modal:
  // sin fila seleccionada, sin detalle cargado y sin cantidades pendientes.
  const volverAlSelector = useCallback(() => {
    seleccionSeq.current += 1; // descarta respuestas de detalle aún en vuelo
    setVerDetalle(false);
    setFacturaSel(null);
    setFacturaDetalle(null);
    setCargandoDetalle(false);
    setProductosDevueltos({});
    setProductosEntregar({});
    setMotivo("");
  }, []);

  const hayFiltros = Boolean(filtroNumero || filtroProveedor || filtroFechaDesde || filtroFechaHasta);
  const rangoInvertido = Boolean(filtroFechaDesde && filtroFechaHasta && filtroFechaDesde > filtroFechaHasta);

  const limpiarFiltros = () => {
    setFiltroNumero("");
    setFiltroProveedor("");
    setFiltroFechaDesde("");
    setFiltroFechaHasta("");
  };

  // Conjunto de facturas bloqueadas por el backend (devolución PENDIENTE, intercambio
  // PENDIENTE del proveedor o estado no válido). Se muestran con su estado y sin poder
  // seleccionarse, en lugar de ocultarlas.
  const bloqueosPorFactura = useMemo(() => {
    const map = {};
    facturasBloqueadas.forEach((b) => { map[Number(b.idFactura)] = b; });
    return map;
  }, [facturasBloqueadas]);

  const facturasFiltradas = useMemo(() => {
    const numero = filtroNumero.trim().toLowerCase();
    const proveedor = filtroProveedor.trim().toLowerCase();
    return facturas
      .filter((f) => f.activo !== false
        && !["CANCELADA", "ANULADO"].includes(String(f.estado || "").toUpperCase()))
      .filter((f) => !numero || String(f.numeroFactura || "").toLowerCase().includes(numero))
      .filter((f) => !proveedor || String(nombreProv(f.idProveedor, f.nombreProveedor) || "").toLowerCase().includes(proveedor))
      .filter((f) => {
        const fecha = String(f.fechaEmision || "").slice(0, 10);
        if (filtroFechaDesde && fecha < filtroFechaDesde) return false;
        if (filtroFechaHasta && fecha > filtroFechaHasta) return false;
        return true;
      });
  }, [facturas, filtroNumero, filtroProveedor, filtroFechaDesde, filtroFechaHasta, nombreProv]);

  // Escape cierra solo la capa superior: si el detalle está abierto vuelve al
// selector de facturas, si no cierra el modal completo.
  useEscape(useCallback(() => {
    if (verDetalle) volverAlSelector();
    else onCerrar();
  }, [verDetalle, volverAlSelector, onCerrar]));

  const handleSeleccionarFactura = async (factura) => {
    if (tipo === "ANULACION") {
      // En anulaciones no hay selección múltiple: al volver del detalle
      // mantenemos la tabla limpia para evitar el resaltado persistente.
      setFacturaSel(null);
      setFacturaDetalle(null);
    } else {
      setFacturaSel(factura);
    }
    setProductosDevueltos({});
    setProductosEntregar({});
    setCargandoDetalle(true);
    setMotivo(""); // el motivo debe reiniciarse al cambiar de factura
    setVerDetalle(true);
    const miSeq = ++seleccionSeq.current;
    try {
      const res = await getFacturaCompraById(factura.idFactura);
      if (seleccionSeq.current !== miSeq) return; // respuesta fuera de orden
      await asegurarStocks(res?.detalles || []);
      if (seleccionSeq.current !== miSeq) return;
      setFacturaDetalle(conStock(res, res?.detalles));
      if (tipo !== "ANULACION") setFacturaSel(factura);
      // Devolución: lo ya devuelto en operaciones previas limita lo disponible
      // (el back suma PENDIENTE + COMPLETADA de esta factura por producto).
      if (tipo === "DEVOLUCION") {
        setYaDevueltoPorProducto({});
        getDevolucionesCompletas({ pageSize: 1000 })
          .then((todas) => {
            if (seleccionSeq.current !== miSeq) return;
            const mapa = {};
            (todas || []).forEach((dv) => {
              if (Number(dv?.facturaOriginal?.idFactura) !== Number(factura.idFactura)) return;
              if (!["PENDIENTE", "COMPLETADA"].includes(String(dv?.estado || "").toUpperCase())) return;
              (dv?.detalles || []).forEach((x) => {
                const id = x?.producto?.idProducto;
                if (id == null) return;
                mapa[id] = (Number(mapa[id]) || 0) + (Number(x.cantidadDevuelta) || 0);
              });
            });
            setYaDevueltoPorProducto(mapa);
          })
          .catch(() => { /* best-effort: sin datos, el back valida al enviar */ });
      }
    } catch (err) {
      if (seleccionSeq.current !== miSeq) return;
      console.error("Error al cargar detalle:", err);
      setFacturaDetalle(null);
      if (tipo !== "ANULACION") setFacturaSel(null);
    } finally {
      if (seleccionSeq.current === miSeq) setCargandoDetalle(false);
    }
  };

  // Cantidades keyeadas por ÍNDICE de línea del detalle (no por idProducto):
  // una factura puede traer el mismo producto en dos líneas y cada una debe
  // poder operarse por separado.
  // Cantidad ya devuelta por producto en devoluciones previas de ESTA factura
  // (PENDIENTE + COMPLETADA, igual que suma el back): disponible =
  // cantidad original − ya devuelto. Best-effort: si falla la consulta, se
  // asume 0 y el back rechaza al enviar.
  const [yaDevueltoPorProducto, setYaDevueltoPorProducto] = useState({});
  const yaDevueltoDe = (d) => Number(yaDevueltoPorProducto[d.idProducto]) || 0;
  const disponibleDe = (d) => Math.max(0, (Number(d.cantidad) || 0) - yaDevueltoDe(d));

  const handleCambiarCantidad = (idx, cantidad) => {
    const d = facturaDetalle?.detalles?.[idx];
    const max = d ? limitesCantidad(d, tipo) : 0;
    // Vaciar el campo es válido (queda en 0), pero un valor no numérico o
    // negativo no debe convertirse en 0 de forma silenciosa.
    const texto = String(cantidad ?? "").trim();
    const n = texto === "" ? 0 : Number(texto.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) return;
    const val = Math.min(n, max);
    if (tipo === "DEVOLUCION") {
      setProductosDevueltos((prev) => ({ ...prev, [idx]: val }));
    } else {
      setProductosEntregar((prev) => ({ ...prev, [idx]: val }));
    }
  };

  // Tope impuesto por la factura, antes de considerar el stock.
  // Un producto puede devolverse al 100% (si está defectuoso, va la unidad
  // completa de vuelta). Lo que NO se permite es devolver el 100% de TODOS los
  // productos: eso equivale a anular la factura y corresponde al flujo de
  // Anulación, por eso se valida de forma cruzada en `esDevolucionTotal`.
  const maxPorFactura = (d, _tipoOp) => {
    const original = Number(d.cantidad) || 0;
    return Math.max(0, original);
  };

  // Límite máximo de cantidad por producto según el tipo de operación.
  // Devolución: lo disponible es la cantidad original MENOS lo ya devuelto en
  // devoluciones previas de la factura, y además el stock físico actual techo
  // (el back rechaza con StockInsuficienteParaDevolucion si no alcanza).
  // Intercambio: cantidad del ticket limitada por el stock (el producto se va).
  const limitesCantidad = (d, tipoOp) => {
    const topeBase = tipoOp === "DEVOLUCION" ? disponibleDe(d) : maxPorFactura(d, tipoOp);
    const stockActual = d?.stockActual !== undefined && d?.stockActual !== null
      ? Number(d.stockActual)
      : null;
    if (stockActual === null || !Number.isFinite(stockActual)) return Math.max(0, topeBase);
    return Math.max(0, Math.min(topeBase, stockActual));
  };

  // Atajo de comodidad: marcar todos los productos con su cantidad máxima
  // (en devolución queda 1 paso por debajo del 100%, que es una anulación).
  const marcarTodoElMaximo = () => {
    const todo = {};
    (facturaDetalle?.detalles || []).forEach((d, idx) => {
      const max = limitesCantidad(d, tipo);
      if (max > 0) todo[idx] = max;
    });
    if (tipo === "DEVOLUCION") setProductosDevueltos(todo);
    else setProductosEntregar(todo);
  };

  const limpiarCantidades = () => {
    if (tipo === "DEVOLUCION") setProductosDevueltos({});
    else setProductosEntregar({});
  };

  const totalOperacion = facturaDetalle?.detalles?.reduce((sum, d, idx) => {
    const cant = (tipo === "DEVOLUCION" ? productosDevueltos : productosEntregar)[idx] || 0;
    return sum + (cant * (d.precioUnitario || 0));
  }, 0) || 0;

  const tieneProductos = Object.values(tipo === "DEVOLUCION" ? productosDevueltos : productosEntregar).some((v) => Number(v) > 0);

  // Devolver el 100% de todos los productos es una anulación, no una devolución.
  // Espejo del back: considerando lo YA DEVUELTO en devoluciones previas, si el
  // pedido cubre la cantidad original de TODOS los productos de la factura,
  // corresponde al flujo de Anulación. Por producto (no por línea): el back
  // fusiona las líneas repetidas.
  const esDevolucionTotal = tipo === "DEVOLUCION" && (facturaDetalle?.detalles?.length || 0) > 0
    && (() => {
      const porProducto = new Map();
      facturaDetalle.detalles.forEach((d, idx) => {
        const e = porProducto.get(d.idProducto) ?? {
          pedido: 0,
          original: Number(d.cantidad) || 0,
          yaDev: yaDevueltoDe(d),
        };
        e.pedido += Number(productosDevueltos[idx]) || 0;
        porProducto.set(d.idProducto, e);
      });
      const conPedido = [...porProducto.values()].filter((e) => e.pedido > 0);
      if (conPedido.length !== porProducto.size) return false;
      return conPedido.every((e) => e.yaDev + e.pedido >= e.original);
    })();

  // Espejo del back: el total pedido por PRODUCTO (fusiona líneas repetidas)
  // no puede superar lo disponible (original − ya devuelto) ni el stock.
  const avisoTopes = useMemo(() => {
    if (tipo !== "DEVOLUCION" || !facturaDetalle) return null;
    const porProducto = new Map();
    facturaDetalle.detalles.forEach((d, idx) => {
      const cant = Number(productosDevueltos[idx]) || 0;
      if (cant <= 0) return;
      const e = porProducto.get(d.idProducto) ?? {
        nombre: d.nombreProducto || `Producto #${d.idProducto}`,
        pedido: 0,
        original: Number(d.cantidad) || 0,
        yaDev: yaDevueltoDe(d),
        stock: d?.stockActual != null && d?.stockActual !== "" ? Number(d.stockActual) : null,
      };
      e.pedido += cant;
      porProducto.set(d.idProducto, e);
    });
    for (const e of porProducto.values()) {
      const disponible = Math.max(0, e.original - e.yaDev);
      if (e.pedido > disponible) {
        return `El total a devolver de “${e.nombre}” (${fmtCant(e.pedido)}) supera lo disponible (${fmtCant(disponible)}) — ya se devolvieron ${fmtCant(e.yaDev)} en devoluciones anteriores.`;
      }
      if (Number.isFinite(e.stock) && e.pedido > e.stock) {
        return `El total a devolver de “${e.nombre}” (${fmtCant(e.pedido)}) supera el stock actual (${fmtCant(e.stock)}).`;
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yaDevueltoPorProducto entra por yaDevueltoDe
  }, [tipo, facturaDetalle, productosDevueltos, yaDevueltoPorProducto]);

  // ----- Prevalidación de anulación (espejo de las reglas del backend) -----
  // Espejo de AnulacionFacturaService.anular: estado RECIBIDA (esto cubre de
  // paso que ya esté anulada, porque una anulada queda en estado ANULADO), no
  // superar los días permitidos y tener stock suficiente para revertirlo.
  const DIAS_PERMITIDOS_ANULACION = 15;

  // Espejo de DevolucionService.validarDiasPermitidos: la devolución rechaza
  // facturas emitidas hace más de despensa.devolucion.dias-permitidos (15).
  const DIAS_PERMITIDOS_DEVOLUCION = 15;

  const validarPlazoDevolucion = useCallback((factura) => {
    if (!factura) return [];
    const diaEmision = String(factura.fechaEmision || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(diaEmision)) return [];
    const dias = Math.floor((new Date().getTime() - new Date(diaEmision + "T00:00:00").getTime()) / 86400000);
    if (dias > DIAS_PERMITIDOS_DEVOLUCION) {
      return [`Fuera de plazo: la factura fue emitida hace ${dias} días (máximo ${DIAS_PERMITIDOS_DEVOLUCION}).`];
    }
    return [];
  }, []);

  const validarAnulacion = useCallback((factura) => {
    if (!factura) return [];
    const avisos = [];
    if (String(factura.estado || "").toUpperCase() !== "RECIBIDA") {
      avisos.push("Solo se pueden anular facturas en estado RECIBIDA.");
    }
    const diaEmision = String(factura.fechaEmision || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(diaEmision)) {
      const desde = new Date(diaEmision + "T00:00:00");
      const hoy = new Date();
      const dias = Math.floor((hoy.getTime() - desde.getTime()) / 86400000);
      if (dias > DIAS_PERMITIDOS_ANULACION) {
        avisos.push(`Supera los ${DIAS_PERMITIDOS_ANULACION} días permitidos para anular (pasaron ${dias} días).`);
      }
    }
    // Espejo de AnulacionFacturaService.revertirStock: al anular la mercadería
    // vuelve al proveedor, así que hace falta tenerla físicamente en stock.
    const sinStock = (factura.detalles || []).filter(
      (d) => d?.stockActual !== undefined && d?.stockActual !== null
        && Number(d.stockActual) < (Number(d.cantidad) || 0)
    );
    for (const d of sinStock) {
      const stock = Number(d.stockActual);
      const req = Number(d.cantidad) || 0;
      avisos.push(
        `Stock insuficiente para anular la factura: Producto '${d.nombreProducto}', Stock actual: ${stock.toFixed(2)}, Cantidad requerida: ${req.toFixed(2)}.`
      );
    }
    return avisos;
  }, []);

  const avisosAnulacion = tipo === "ANULACION" && facturaDetalle ? validarAnulacion(facturaDetalle) : [];
  const bloqueaAnulacion = avisosAnulacion.length > 0;
  // Plazo de devolución: segunda capa (el selector ya bloquea las facturas
  // fuera de plazo; este aviso cubre el detalle por si cambia de día abierto).
  const avisosDevolucion = tipo === "DEVOLUCION" && facturaDetalle ? validarPlazoDevolucion(facturaDetalle) : [];
  const bloqueaDevolucion = avisosDevolucion.length > 0;
  const puedeRegistrar = tipo === "ANULACION"
    ? !bloqueaAnulacion
    : tieneProductos && !esDevolucionTotal && !bloqueaDevolucion && !avisoTopes;

  const handleRegistrar = () => {
    if (!puedeRegistrar || registrando) return;
    const base = {
      fecha: new Date().toISOString(),
      facturaNumero: facturaDetalle.numeroFactura,
      proveedor: nombreProv(facturaDetalle.idProveedor, facturaDetalle.nombreProveedor),
      proveedorId: facturaDetalle.idProveedor ?? null,
      // Mismo nombre que usan los formateadores de fila (facturaId) para que el
      // objeto que llega a onRegistrar sea idéntico al de la tabla.
      facturaId: facturaDetalle.idFactura ?? null,
      motivo,
      documentoTipo: "",
      documentoNumero: "",
      observaciones: "",
    };

    if (tipo === "DEVOLUCION") {
      const items = facturaDetalle.detalles
        .map((d, idx) => ({ d, idx }))
        .filter(({ idx }) => (productosDevueltos[idx] || 0) > 0)
        .map(({ d, idx }) => ({
          idProducto: d.idProducto,
          producto: d.nombreProducto,
          cantidad: Number(productosDevueltos[idx]),
          precioUnitario: d.precioUnitario,
          tipo: "devolver",
        }));
      onRegistrar({
        ...base,
        tipo: "DEVOLUCION",
        estado: "PENDIENTE",
        facturaOriginal: facturaDetalle.numeroFactura,
        facturaNueva: null,
        estadoFactura: "EN_PROCESO",
        total: totalOperacion,
        items,
      });
    } else if (tipo === "INTERCAMBIO") {
      const itemsEntregar = facturaDetalle.detalles
        .map((d, idx) => ({ d, idx }))
        .filter(({ idx }) => (productosEntregar[idx] || 0) > 0)
        .map(({ d, idx }) => ({
          idProducto: d.idProducto,
          producto: d.nombreProducto,
          cantidad: Number(productosEntregar[idx]),
          precioUnitario: d.precioUnitario,
          motivoIntercambio: "",
          tipo: "entregar",
        }));
      onRegistrar({
        ...base,
        tipo: "INTERCAMBIO",
        estado: "PENDIENTE",
        fechaRecepcion: null,
        total: totalOperacion,
        items: itemsEntregar,
      });
    } else {
      onRegistrar({
        ...base,
        tipo: "ANULACION",
        estado: "ANULADA",
        total: facturaDetalle.totalGeneral || 0,
        items: [],
      });
    }
  };

  const renderPasoFactura = () => {
    // Las facturas disponibles van primero; las bloqueadas (con su motivo) quedan al final.
    const ordenadas = [...facturasFiltradas].sort(
      (a, b) => Number(Boolean(bloqueosPorFactura[Number(a.idFactura)])) - Number(Boolean(bloqueosPorFactura[Number(b.idFactura)]))
    );

    return (
      <div className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-[1fr_1fr_9.5rem_9.5rem]">
          <div>
            <label htmlFor="filtro-numero" className={labelClass}>N° factura</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-3)]" />
              <input
                id="filtro-numero"
                type="text"
                value={filtroNumero}
                onChange={(e) => setFiltroNumero(e.target.value)}
                placeholder="Buscar número…"
                autoComplete="off"
                className={`${fieldClass} pl-9 ${filtroNumero ? "pr-9" : ""}`}
              />
              {filtroNumero && (
                <button type="button" onClick={() => setFiltroNumero("")}
                  title="Limpiar búsqueda" aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <div>
            <label htmlFor="filtro-proveedor" className={labelClass}>Proveedor</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-3)]" />
              <input
                id="filtro-proveedor"
                type="text"
                value={filtroProveedor}
                onChange={(e) => setFiltroProveedor(e.target.value)}
                placeholder="Buscar proveedor…"
                autoComplete="off"
                className={`${fieldClass} pl-9 ${filtroProveedor ? "pr-9" : ""}`}
              />
              {filtroProveedor && (
                <button type="button" onClick={() => setFiltroProveedor("")}
                  title="Limpiar búsqueda" aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <div>
            <label htmlFor="filtro-desde" className={labelClass}>Desde</label>
            <input
              id="filtro-desde"
              type="date"
              value={filtroFechaDesde}
              onChange={(e) => setFiltroFechaDesde(e.target.value)}
              className={`${fieldClass} [color-scheme:dark]`}
            />
          </div>
          <div>
            <label htmlFor="filtro-hasta" className={labelClass}>Hasta</label>
            <input
              id="filtro-hasta"
              type="date"
              value={filtroFechaHasta}
              onChange={(e) => setFiltroFechaHasta(e.target.value)}
              className={`${fieldClass} [color-scheme:dark]`}
            />
          </div>
        </div>

        {rangoInvertido && (
          <p className="rounded-none border border-amber-500/30 bg-[var(--state-amber-dim)] px-3 py-2 text-xs text-[var(--state-amber)]">
            La fecha “Desde” es posterior a “Hasta”: no se encontraron facturas. Corregí el rango.
          </p>
        )}

        <div className="flex items-center justify-between gap-3 text-xs">
          <p className="text-[var(--text-3)]">
            {loadingFacturas ? "Cargando facturas…" : ""}
          </p>
          {hayFiltros && (
            <button type="button" onClick={limpiarFiltros} className="flex items-center gap-1 text-[var(--accent-text)] transition-colors hover:text-[var(--accent-text)]">
              <X className="h-3.5 w-3.5" /> Limpiar filtros
            </button>
          )}
        </div>

        <TableCard>
          <div className="max-h-[45vh] overflow-x-auto overflow-y-auto [color-scheme:dark] [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 z-10 bg-[var(--bg-panel)]">
                <tr className={THEAD_ROW}>
                  <th className="w-[24%] px-4 py-3 font-medium">N° factura</th>
                  <th className="w-[13%] px-4 py-3 font-medium">Fecha</th>
                  <th className="w-[22%] px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Proveedor</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {loadingFacturas && (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      {Array.from({ length: 5 }).map((__, j) => (
                        <td key={j} className="px-4 py-3">
                          <div className="h-4 w-3/4 animate-pulse rounded-none bg-[var(--bg-hover)]" />
                        </td>
                      ))}
                    </tr>
                  ))
                )}

                {!loadingFacturas && ordenadas.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[var(--text-4)]">
                      {facturas.length === 0
                        ? "No hay facturas de compra registradas."
                        : "No se encontraron facturas con esos filtros."}
                    </td>
                  </tr>
                )}

                {!loadingFacturas && ordenadas.map((f) => {
                  // No resaltar la fila mientras el detalle está abierto: al volver,
                  // el selector se revela y el cambio de color se vería como un flash verde.
                  const seleccionada = tipo !== "ANULACION" && !verDetalle && facturaSel?.idFactura === f.idFactura;
                  const bloqueo = bloqueosPorFactura[Number(f.idFactura)];
                  const bloqueada = Boolean(bloqueo);
                  const textoClase = bloqueada ? "text-[var(--text-4)]" : "text-[var(--text-2)]";
                  return (
                    <tr
                      key={f.idFactura}
                      role={bloqueada ? undefined : "button"}
                      tabIndex={bloqueada ? -1 : 0}
                      aria-selected={seleccionada}
                      aria-disabled={bloqueada || undefined}
                      onClick={bloqueada ? undefined : () => handleSeleccionarFactura(f)}
                      onKeyDown={bloqueada ? undefined : (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleSeleccionarFactura(f); } }}
                      className={`border-b border-[var(--border)] border-l-2 transition-colors last:border-b-0 focus:outline-none focus-visible:bg-[var(--bg-hover)] ${
                        bloqueada
                          ? "cursor-not-allowed border-l-transparent"
                          : seleccionada
                            ? "cursor-pointer border-l-[var(--accent)] bg-[var(--accent)]/[0.08]"
                            : "cursor-pointer border-l-transparent hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <td className={`px-4 py-3 align-top font-medium tabular-nums ${bloqueada ? "text-[var(--text-3)]" : "text-[var(--text-1)]"}`}>
                        <span className="flex items-center gap-1.5">
                          {f.numeroFactura}
                          {seleccionada && <CheckCircle className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden />}
                        </span>
                      </td>
                      <td className={`whitespace-nowrap px-4 py-3 align-top ${textoClase}`}>{fmtFecha(f.fechaEmision)}</td>
                      <td className="px-4 py-3 align-top">
                        <EstadoFacturaBadge
                          estado={bloqueada ? bloqueo.estado : f.estado}
                          bloqueada={bloqueada}
                          motivo={bloqueo?.motivo}
                        />
                      </td>
                      <td className={`px-4 py-3 align-top ${textoClase}`}>{nombreProv(f.idProveedor, f.nombreProveedor)}</td>
                      <td className={`whitespace-nowrap px-4 py-3 text-right align-top tabular-nums ${bloqueada ? "text-[var(--text-3)]" : "text-[var(--text-1)]"}`}>{fmtMoneda(f.totalGeneral)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div></TableCard>

        {facturaSel && cargandoDetalle && (
          <SkeletonLines rows={3} className="h-8 w-full" />
        )}
        {tipo === "ANULACION" && facturaSel && !cargandoDetalle && avisosAnulacion.length > 0 && (
          <ul className="space-y-1 rounded-none border border-red-500/20 bg-[var(--state-red-dim)] p-3 text-xs text-[var(--state-red)]">
            {avisosAnulacion.map((a) => (
              <li key={a} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {a}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  const renderPasoDetalle = () => {
    if (cargandoDetalle || !facturaDetalle) {
      return (
        <div className="space-y-3 p-5">
          <div className="h-20 animate-pulse rounded-none border border-[var(--border)] bg-[var(--bg-subtle)]" />
          <div className="h-40 animate-pulse rounded-none border border-[var(--border)] bg-[var(--bg-subtle)]" />
        </div>
      );
    }

    if (tipo === "ANULACION") {
      return (
        <div className="space-y-4 p-5">
          <div className="space-y-2 rounded-none border border-red-500/20 bg-[var(--state-red-dim)] p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--state-red)]">
              <Ban className="h-4 w-4" /> Anulación de factura
            </h3>
            <p className="text-sm text-[var(--text-2)]">
              Se anulará la factura <span className="tabular-nums">{facturaDetalle.numeroFactura}</span> de{" "}
              <span className="font-medium">{nombreProv(facturaDetalle.idProveedor, facturaDetalle.nombreProveedor)}</span> por{" "}
              <span className="font-semibold tabular-nums text-[var(--state-red)]">{fmtMoneda(facturaDetalle.totalGeneral)}</span>{" "}
              (emitida el {fmtFecha(facturaDetalle.fechaEmision)}).
            </p>
            {avisosAnulacion.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-[var(--state-red)]">
                {avisosAnulacion.map((a) => (
                  <li key={a} className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {a}
                  </li>
                ))}
              </ul>
            )}
            {(facturaDetalle.detalles?.length || 0) > 0 && (
              <div className="mt-3 max-h-40 overflow-y-auto rounded-none border border-[var(--border)]">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[var(--bg-panel)]">
                    <tr className={THEAD_ROW}>
                      <th className="px-4 py-3 font-medium">Producto</th>
                      <th className="px-4 py-3 text-center font-medium">Comprado</th>
                      <th className="px-4 py-3 text-center font-medium">Stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {facturaDetalle.detalles.map((d, idx) => {
                      const baseFactura = facturas.find((f) => f.idFactura === facturaDetalle.idFactura);
                      const baseDet = baseFactura?.detalles?.find((x) => x.idProducto === d.idProducto);
                      const stockRaw = d?.stockActual ?? baseDet?.stockActual ?? d?.stock ?? baseDet?.stock ?? d?.cantidadDisponible ?? d?.existencia ?? d?.stockDisponible ?? null;
                      const stock = stockRaw !== undefined && stockRaw !== null && stockRaw !== ""
                        ? Number(stockRaw)
                        : null;
                      const falta = stock !== null && stock < (Number(d.cantidad) || 0);
                      return (
                        <tr key={idx} className={`border-b border-[var(--border)] last:border-0 ${falta ? "bg-red-500/[0.07]" : ""}`}>
                          <td className="px-4 py-3 text-[var(--text-1)]">{d.nombreProducto}</td>
                          <td className="px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{fmtCant(d.cantidad)}</td>
                          <td className={`px-4 py-3 text-center tabular-nums ${falta ? "font-semibold text-[var(--state-red)]" : "text-[var(--text-2)]"}`}>
                            {stock === null || Number.isNaN(stock) ? "—" : fmtCant(stock)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="motivo-anulacion" className={labelClass}>Motivo (opcional)</label>
            <input
              id="motivo-anulacion"
              type="text"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={500}
              autoComplete="off"
              placeholder="Ej: Factura incorrecta, duplicada, productos no recibidos"
              className={fieldClass}
            />
          </div>
        </div>
      );
    }

    const cantidades = tipo === "DEVOLUCION" ? productosDevueltos : productosEntregar;
    const seleccionados = Object.values(cantidades).filter((v) => Number(v) > 0).length;

    return (
      <div className="space-y-4 p-5">
        {/* Plazo de devolución: aviso + bloqueo del registro (espejo del 400 del back) */}
        {tipo === "DEVOLUCION" && avisosDevolucion.length > 0 && (
          <ul className="space-y-1 rounded-none border border-red-500/20 bg-[var(--state-red-dim)] p-3 text-xs text-[var(--state-red)]">
            {avisosDevolucion.map((a) => (
              <li key={a} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {a}
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-3 rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={`flex items-center gap-2 text-sm font-semibold ${tipo === "DEVOLUCION" ? "text-[var(--state-red)]" : "text-[var(--accent-text)]"}`}>
              {tipo === "DEVOLUCION" ? <FileText className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
              {tipo === "DEVOLUCION" ? "Productos a devolver" : "Productos a intercambiar"}
            </h3>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-[var(--text-3)]">{seleccionados} seleccionado{seleccionados === 1 ? "" : "s"}</span>
              <button type="button" onClick={marcarTodoElMaximo} className="flex items-center gap-1 font-medium text-[var(--accent-text)] transition-colors hover:text-[var(--accent-text)]">
                <ListChecks className="h-3.5 w-3.5" /> Todo
              </button>
              {seleccionados > 0 && (
                <button type="button" onClick={limpiarCantidades} className="text-[var(--text-3)] transition-colors hover:text-[var(--text-1)]">
                  Limpiar
                </button>
              )}
            </div>
          </div>

          <div className="max-h-64 overflow-x-auto overflow-y-auto border border-[var(--border)]">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="sticky top-0 bg-[var(--bg-panel)]">
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 text-center font-medium">Comprado</th>
                  {tipo === "DEVOLUCION" && <th className="px-4 py-3 text-center font-medium">Ya dev.</th>}
                  <th className="px-4 py-3 text-center font-medium">Stock</th>
                  <th className="w-32 px-4 py-3 text-center font-medium">{tipo === "DEVOLUCION" ? "Devolver" : "Intercambiar"}</th>
                  <th className="px-4 py-3 text-right font-medium">Importe</th>
                </tr>
              </thead>
              <tbody>
                {facturaDetalle.detalles?.map((d, idx) => {
                  const cant = cantidades[idx] || 0;
                  const max = limitesCantidad(d, tipo);
                  const activo = cant > 0;
                  const stockRaw = d?.stockActual ?? d?.stock ?? d?.cantidadDisponible ?? d?.existencia ?? d?.stockDisponible ?? null;
                  const stock = stockRaw !== undefined && stockRaw !== null && stockRaw !== ""
                    ? Number(stockRaw)
                    : null;
                  const sinStock = stock !== null && stock <= 0;
                  const stockLimita = stock !== null && max < maxPorFactura(d, tipo);
                  const yaDev = yaDevueltoDe(d);
                  return (
                    <tr key={idx} className={`border-b border-[var(--border)] last:border-0 transition-colors ${activo ? "bg-[var(--accent)]/[0.04]" : "hover:bg-[var(--bg-subtle)]"}`}>
                      <td className="px-4 py-3 text-[var(--text-1)]">
                        {d.nombreProducto}
                        {tipo === "DEVOLUCION" && yaDev > 0 && (
                          <span className="ml-2 rounded-none bg-[var(--state-amber-dim)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--state-amber)]">
                            ya devuelto {fmtCant(yaDev)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{fmtCant(d.cantidad)}</td>
                      {tipo === "DEVOLUCION" && (
                        <td className="px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{fmtCant(yaDev)}</td>
                      )}
                      <td className={`px-4 py-3 text-center tabular-nums ${sinStock ? "text-[var(--state-red)]/80" : stockLimita ? "text-[var(--state-amber)]/80" : "text-[var(--text-2)]"}`}
                        title={stockLimita ? `Máximo permitido: ${fmtCant(max)}` : undefined}>
                        {stock === null ? "—" : fmtCant(stock)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="mx-auto flex w-28 items-center gap-1">
                          <CantidadInput
                            unidadMedida={unidadesById[Number(d.idProducto)] || "UN"}
                            value={cant}
                            onChange={(v) => handleCambiarCantidad(idx, v)}
                            permitirCero
                            max={max}
                            maxDecimales={2}
                            disabled={max <= 0}
                            ariaLabel={`Cantidad a ${tipo === "DEVOLUCION" ? "devolver" : "intercambiar"} de ${d.nombreProducto}`}
                          />
                          <button
                            type="button"
                            onClick={() => handleCambiarCantidad(idx, max)}
                            disabled={max <= 0}
                            title={max > 0 ? `Usar máximo permitido (${max})` : "No hay stock disponible"}
                            className="shrink-0 rounded-none border border-[var(--border)] px-1.5 py-1.5 text-[10px] text-[var(--text-3)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--accent-text)] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-[var(--border)] disabled:hover:text-[var(--text-1)]/40"
                          >
                            Máx
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-[var(--text-1)]">{fmtMoneda(cant * (d.precioUnitario || 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-4 border-t border-[var(--border)] pt-3">
          <div className="min-w-[14rem] flex-1">
            <label htmlFor="motivo-operacion" className={labelClass}>Motivo (opcional)</label>
            <input
              id="motivo-operacion"
              type="text"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={100}
              autoComplete="off"
              placeholder="Ej: Producto defectuoso, error en pedido"
              className={fieldClass}
            />
          </div>
          <p className="whitespace-nowrap pb-2 text-sm text-[var(--text-1)]">
            Total {tipo === "DEVOLUCION" ? "a devolver" : "a intercambiar"}:{" "}
            <span className="text-lg font-bold tabular-nums text-[var(--accent-text)]">{fmtMoneda(totalOperacion)}</span>
          </p>
        </div>
      </div>
    );
  };

  const tituloDetalle = tipo === "ANULACION"
    ? "Confirmar anulación"
    : tipo === "DEVOLUCION"
      ? "Productos a devolver"
      : "Productos a intercambiar";

  const subtituloDetalle = tipo === "ANULACION"
    ? "Revisá y confirmá la anulación de la factura."
    : tipo === "DEVOLUCION"
      ? "Indicá las cantidades a devolver."
      : "Indicá las cantidades a intercambiar.";

  return (
    <>
      {/* Capa 1: selector de factura */}
      {createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${cfg.nuevoLabel} con proveedor`}
            className={`${modalShell} max-w-4xl max-h-[90vh]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
                  {tipo === "DEVOLUCION" && <Undo2 className="h-4 w-4 text-[var(--text-3)]" />}
                  {tipo === "INTERCAMBIO" && <ArrowLeftRight className="h-4 w-4 text-[var(--text-3)]" />}
                  {tipo === "ANULACION" && <Ban className="h-4 w-4 text-[var(--text-3)]" />}
                  {cfg.nuevoLabel}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">Seleccioná la factura de compra.</p>
              </div>
              <button type="button" onClick={onCerrar} aria-label="Cerrar"
                className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">{renderPasoFactura()}</div>
          </div>
        </div>,
        document.body
      )}

      {/* Capa 2: detalle de la factura, superpuesto al selector */}
      {verDetalle && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={volverAlSelector}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={tituloDetalle}
            className={`${modalShell} max-w-4xl max-h-[90vh]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
                  {tipo === "DEVOLUCION" && <Undo2 className="h-4 w-4 text-[var(--text-3)]" />}
                  {tipo === "INTERCAMBIO" && <ArrowLeftRight className="h-4 w-4 text-[var(--text-3)]" />}
                  {tipo === "ANULACION" && <ShieldAlert className="h-4 w-4 text-[var(--state-red)]" />}
                  {tituloDetalle}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">{subtituloDetalle}</p>
              </div>
              <button type="button" onClick={volverAlSelector} aria-label="Cerrar"
                className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">{renderPasoDetalle()}</div>

            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3.5">
              <div className="flex flex-1 items-start gap-2 text-xs">
                {tipo === "ANULACION" ? (
                  <p className="text-[var(--text-3)]">Revisá los datos antes de confirmar la anulación.</p>
                ) : esDevolucionTotal ? (
                  <p className="flex items-center gap-1.5 text-[var(--state-amber)]" role="alert">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Estás devolviendo el total de la factura. Para eso, usá la sección{" "}
                    <span className="font-semibold">Anulaciones</span>.
                  </p>
                ) : avisoTopes ? (
                  <p className="flex items-center gap-1.5 text-[var(--state-red)]" role="alert">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {avisoTopes}
                  </p>
                ) : (
                  <p className="text-[var(--text-3)]">
                    {tipo === "INTERCAMBIO" && !puedeRegistrar
                      ? "Seleccioná al menos un producto a intercambiar."
                      : tipo === "DEVOLUCION" && !puedeRegistrar
                        ? "Seleccioná al menos un producto a devolver."
                        : ""}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={volverAlSelector}
                  className="flex items-center gap-1 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
                >
                  <ChevronLeft className="h-4 w-4" /> Volver
                </button>
                <button
                  type="button"
                  onClick={handleRegistrar}
                  disabled={!puedeRegistrar || registrando}
                  className={`flex items-center gap-2 rounded-none px-6 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    tipo === "ANULACION"
                      ? "bg-red-500 text-white hover:bg-red-400"
                      : "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]"
                  }`}
                >
                  <Save className="h-4 w-4" />
                  {registrando
                    ? "Enviando…"
                    : tipo === "ANULACION" ? "Anular" : "Registrar"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
