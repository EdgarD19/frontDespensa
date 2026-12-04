import { useState, useEffect, useCallback, useMemo } from "react";
import { THEAD_ROW } from "../../../components/ui/styles";
import TableCard from "../../../components/ui/TableCard";

import PageHeader from "../../../components/ui/PageHeader";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  Plus, X, ArrowLeft, ArrowLeftRight, Eye, CheckCircle,
  AlertTriangle, Search, FileText,
} from "lucide-react";
import {
  crearIntercambioVenta, getIntercambiosVenta, apiErrorMessage,
} from "../../../api/ventasDevolucionesApi";
import { getProductoById } from "../../../api/productosApi";
import {
  getFacturasVenta, buscarFacturasVenta,
} from "../../../api/facturasVentaApi";
import { getCatalogoLigero } from "../../../api/productosApi";
import CantidadInput from "../../../components/ui/CantidadInput";
import Pagination from "../../../components/ui/Pagination";
import { SkeletonTableRows } from "../../../components/ui/Skeleton";
import { esProductoPesable, unidadCorta } from "../registro-venta/utils";
import { productoAdmiteDecimales } from "../../../utils/cantidad";
import { esAnulada, fmtFecha, fmtMoneda } from "../common";
import SearchField from "../../../components/ui/SearchField";

/* ───────────── Utilidades y estilos ───────────── */

const MOTIVOS = [
  { valor: "DEFECTUOSO", etiqueta: "Producto defectuoso" },
  { valor: "MERMA", etiqueta: "Merma o deterioro" },
  { valor: "OTROS", etiqueta: "Otro motivo" },
];

const etiquetaMotivo = (m) => (MOTIVOS.find((x) => x.valor === m)?.etiqueta || m || "—");
const claveMotivo = (m) => String(m || "").toUpperCase().trim();

function motivoBadge(m) {
  const k = claveMotivo(m);
  const cls =
    k === "DEFECTUOSO" ? "bg-red-500/15 text-[var(--state-red)]"
    : k === "MERMA" ? "bg-[var(--state-amber-dim)] text-[var(--state-amber)]"
    : k === "OTROS" ? "bg-[var(--state-sky-dim)] text-[var(--state-sky)]"
    : "bg-[var(--bg-hover)] text-[var(--text-2)]";
  return (
    <span className={`inline-flex whitespace-nowrap rounded-none px-2 py-0.5 text-xs font-medium ${cls}`}>
      {etiquetaMotivo(m)}
    </span>
  );
}

function fmtCant(n, um) {
  const c = Number(n) || 0;
  return `${c} ${unidadCorta({ unidadMedida: um })}`;
}

const labelClass = "block text-xs text-[var(--text-3)] mb-1";

const fieldClass =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-1)] " +
  "placeholder:text-[var(--text-4)] outline-none transition focus:border-[var(--accent)]/60 focus:ring-2 focus:ring-[var(--accent)]/15 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const iconBtn = "flex h-8 w-8 items-center justify-center rounded-none transition-colors";

const PAGE_SIZE = 10;

const modalShell = "w-full rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl flex flex-col";

/* El back no vincula intercambios de venta a facturas; el número se guarda
   como texto en `observaciones` ("Factura: 001-001-0000042"). Este helper lo
   recupera para la tabla y el detalle. Si el back algún día manda
   numeroFacturaVenta/idFacturaVenta en la respuesta, esos campos ganan
   (los llamados ya los priorizan antes que el regex). */
function extraerFacturaDeObs(obs) {
  // Nro. de factura "compuesto" en cualquier parte del texto (acepta informes
  // tipo "Factura: X", "Venta X" o "corresponde a la factura X").
  const m = /\d{1,3}-\d{1,3}-\d{5,}/.exec(String(obs || ""));
  if (m) return m[0];
  // Fallback: una tanda larga de dígitos (número correlativo sin formato).
  const m2 = /\d{6,}/.exec(String(obs || ""));
  return m2 ? m2[0] : null;
}

/* "Factura: 001-001-0000042 — <texto del usuario>" → solo el texto del usuario:
   el n° de factura ya se muestra en su propia fila/cabecera, no en obs. */
function obsSinMarcaDeFactura(obs) {
  const s = String(obs ?? "").trim();
  const m = /factura[^0-9]*((?:\d{1,3}-){2}\d{5,})/i.exec(s);
  if (!m) return s;
  let resto = s.replace(m[0], "").trim();
  resto = resto.replace(/^(?:—|–|-|:)+\s*/u, "").trim();
  resto = resto.replace(/\s*(?:—|–|-|:)+\s*$/u, "").trim();
  return resto;
}

function useEscape(onCerrar) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar]);
}

/* ───────────── Página ───────────── */

export default function IntercambioVentas() {
  const [intercambios, setIntercambios] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [detalleSel, setDetalleSel] = useState(null);
  const [texto, setTexto] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Paginación real del back (param "pageSize"; un "size" se ignora).
      const res = await getIntercambiosVenta({ page, pageSize: PAGE_SIZE, sortDir: "DESC" });
      setIntercambios(Array.isArray(res.content) ? res.content : []);
      setTotalPages(Math.max(1, res.totalPages ?? 1));
      setTotalElements(Number(res.totalElements ?? res.content?.length ?? 0));
    } catch (err) {
      console.error("Error al cargar intercambios:", err);
      setError(apiErrorMessage(err) || "No se pudieron cargar los intercambios.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { cargar(); }, [cargar]);

  // El back no soporta filtros (texto/fecha) en el listado: se refina la página
  // que se pidió (máximo PAGE_SIZE filas).
  const intercambiosFiltrados = useMemo(() => {
    const q = texto.trim().toLowerCase();
    const desdeTs = desde ? new Date(`${desde}T00:00:00`).getTime() : null;
    const hastaTs = hasta ? new Date(`${hasta}T23:59:59.999`).getTime() : null;
    return intercambios.filter((it) => {
      if (q && !String(it.nombreCliente || "").toLowerCase().includes(q)) return false;
      const ts = new Date(it.fechaCreacion).getTime();
      if (Number.isNaN(ts)) return false;
      if (desdeTs != null && ts < desdeTs) return false;
      if (hastaTs != null && ts > hastaTs) return false;
      return true;
    });
  }, [intercambios, texto, desde, hasta]);

  // Aunque el texto/fechas filtren solo la página actual, la paginación real
  // sigue viva (page/totalPages vienen del back).
  const hayFiltroLocal = !!(texto.trim() || desde || hasta);
  const intercambiosPagina = intercambiosFiltrados;

  const handleCreado = (resp) => {
    setShowModal(false);
    setAviso(`Intercambio registrado (${resp?.cantidadItems ?? 0} ítem(s)).`);
    cargar();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        backTo="/ventas"
        title="Intercambios"
        subtitle="Intercambiá productos defectuosos de una factura de venta con el cliente."
        right={
          <button
            type="button"
            onClick={() => { setAviso(null); setShowModal(true); }}
            className="flex items-center gap-2 whitespace-nowrap rounded-none bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-black transition hover:bg-[var(--accent-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
          >
            <Plus className="h-4 w-4" />
            Nuevo intercambio
          </button>
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {error}
        </div>
      )}
      {aviso && (
        <div className="flex items-center gap-2 rounded-none border border-[var(--border-accent)] bg-[var(--accent-dim)] px-4 py-3 text-sm text-[var(--accent-text)]">
          <CheckCircle className="h-5 w-5 shrink-0" /> {aviso}
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        <SearchField
          value={texto}
          onChange={setTexto}
          placeholder="Buscar por cliente"
          ariaLabel="Buscar por cliente"
          wrapperClass="relative min-w-[200px] flex-1"
        />
        <div className="w-full sm:w-44">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="intercambio-desde">
            Desde
          </label>
          <input
            id="intercambio-desde"
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="mt-1 w-full rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-1)] outline-none transition-colors focus:border-[var(--accent)]"
          />
        </div>
        <div className="w-full sm:w-44">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="intercambio-hasta">
            Hasta
          </label>
          <input
            id="intercambio-hasta"
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className="mt-1 w-full rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-1)] outline-none transition-colors focus:border-[var(--accent)]"
          />
        </div>
        {(texto || desde || hasta) && (
          <button
            type="button"
            onClick={() => { setTexto(""); setDesde(""); setHasta(""); }}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
          >
            <X size={14} /> Limpiar
          </button>
        )}
      </div>

      <div className="overflow-hidden border border-[var(--border)] bg-[var(--bg-panel)] shadow-lg shadow-black/20">
        {loading ? (
          <div className="grid grid-cols-5 gap-4 px-4 py-6">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-4 bg-[var(--bg-hover)] rounded-none animate-pulse" />
            ))}
          </div>
        ) : intercambiosFiltrados.length === 0 ? (
          <div className="space-y-2 px-4 py-14 text-center">
            <ArrowLeftRight className="mx-auto h-10 w-10 text-[var(--text-4)]" />
            {intercambios.length === 0 ? (
              <>
                <p className="text-sm text-[var(--text-3)]">Aún no hay intercambios registrados</p>
                <p className="text-xs text-[var(--text-3)]">Empezá con “Nuevo intercambio”.</p>
              </>
            ) : (
              <>
                <p className="text-sm text-[var(--text-3)]">No se encontraron intercambios con esos filtros</p>
                <p className="text-xs text-[var(--text-3)]">Probá con otro cliente o rango de fechas.</p>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto [color-scheme:dark]">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Cliente</th>
                  <th className="px-4 py-3 font-medium">Factura</th>
                  <th className="px-4 py-3 text-right font-medium">Ítems</th>
                  <th className="px-4 py-3 font-medium w-12" aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {intercambiosPagina.map((it) => (
                  <tr key={it.idIntercambioVenta} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--text-2)]">{fmtFecha(it.fechaCreacion)}</td>
                    <td className="px-4 py-3 text-[var(--text-2)]">
                      {it.nombreCliente || (it.idCliente ? "—" : "Sin Nombre")}
                    </td>
                    {/* El back aún no expone idFacturaVenta; el número viaja en
                        `observaciones` ("Factura: ...") y se recupera acá.
                        Cuando el back agregue numeroFacturaVenta, gana el primero. */}
                    <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-[var(--text-1)]">
                      {it.numeroFacturaVenta || it.numeroFactura || extraerFacturaDeObs(it.observaciones) || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">
                      {it.cantidadItems ?? (Array.isArray(it.detalles) ? it.detalles.length : 0)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDetalleSel(it)}
                          title="Ver detalle del intercambio"
                          aria-label="Ver detalle del intercambio"
                          className={`${iconBtn} text-[var(--text-3)] hover:bg-[var(--state-sky-dim)] hover:text-[var(--state-sky)]`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && intercambiosFiltrados.length > 0 && (
        <>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            pageSize={PAGE_SIZE}
            totalItems={hayFiltroLocal ? undefined : totalElements}
          />
          {hayFiltroLocal && (
            <p className="text-xs text-[var(--text-3)]">
              Los filtros se aplican sobre la página actual (el back todavía no
              soporta filtros en este listado). Usá "Limpiar" para ver las páginas completas.
            </p>
          )}
        </>
      )}

      {showModal && (
        <NuevoIntercambioModal
          onCerrar={() => setShowModal(false)}
          onCreado={handleCreado}
        />
      )}

      {detalleSel && (
        <DetalleIntercambioModal
          intercambio={detalleSel}
          onCerrar={() => setDetalleSel(null)}
        />
      )}
    </div>
  );
}

/* ───────────── Wizard: elegir factura → cantidades a intercambiar ───────────── */

function NuevoIntercambioModal({ onCerrar, onCreado }) {
  const [consulta, setConsulta] = useState("");
  const [facturas, setFacturas] = useState([]);
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [errorFacturas, setErrorFacturas] = useState(null);
  const [productoCatalog, setProductoCatalog] = useState([]);
  const [facturaSel, setFacturaSel] = useState(null);
  const [filas, setFilas] = useState([]);
  // El back exige motivo NOT NULL (DEFECTUOSO | MERMA | OTROS); el negocio maneja
  // intercambios siempre por producto defectuoso, así que va fijo.
  const motivo = "DEFECTUOSO";
  const [observaciones, setObservaciones] = useState("");
  const [registrando, setRegistrando] = useState(false);
  const [errorOperacion, setErrorOperacion] = useState(null);
  const [errorFormulario, setErrorFormulario] = useState(null);

  const pasoDetalle = Boolean(facturaSel);
  // El back limita `observaciones` a 500; la marca de la factura se antepone,
  // así que el campo del usuario solo puede ocupar el resto.
  const marcaFactura = facturaSel?.numeroFactura ? `Factura: ${facturaSel.numeroFactura}` : "";
  const maxObservaciones = Math.max(0, 500 - (marcaFactura ? marcaFactura.length + 3 : 0));

  useEscape(useCallback(() => {
    if (pasoDetalle) {
      setFacturaSel(null);
      setErrorFormulario(null);
    } else {
      onCerrar();
    }
  }, [pasoDetalle, onCerrar]));

  // Catálogo de productos solo para conocer la unidad de medida (kg ⇄ unidad).
  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const res = await getCatalogoLigero();
        if (activo) setProductoCatalog(Array.isArray(res.content) ? res.content : []);
      } catch { /* si no carga, las cantidades se tratan como unidad */ }
    })();
    return () => { activo = false; };
  }, []);

  // Búsqueda server-side de facturas (debounce). El back expone
  // GET /api/facturas-venta/buscar?q= (por número de factura o cliente);
  // las anuladas se excluyen acá porque el endpoint no filtra estado.
  const [consultaDebounced, setConsultaDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setConsultaDebounced(consulta), 300);
    return () => clearTimeout(t);
  }, [consulta]);

  useEffect(() => {
    let activo = true;
    setCargandoFacturas(true);
    setErrorFacturas(null);
    (async () => {
      try {
        const res = consultaDebounced.trim()
          ? await buscarFacturasVenta(consultaDebounced.trim(), { page: 0, pageSize: 20, sortDir: "DESC" })
          : await getFacturasVenta({ page: 0, pageSize: 20, sortDir: "DESC" });
        if (!activo) return;
        const todas = Array.isArray(res.content) ? res.content : [];
        setFacturas(todas.filter((f) => !esAnulada(f)));
      } catch (err) {
        if (!activo) return;
        setErrorFacturas(apiErrorMessage(err) || "No se pudieron cargar las facturas.");
      } finally {
        if (activo) setCargandoFacturas(false);
      }
    })();
    return () => { activo = false; };
  }, [consultaDebounced]);

  const productoMap = useMemo(
    () => new Map(productoCatalog.map((p) => [Number(p.id), p])),
    [productoCatalog]
  );

  const elegirFactura = (f) => {
    const detalles = Array.isArray(f.detalles) ? f.detalles : [];
    setFilas(detalles.map((d, i) => {
      const prod = productoMap.get(Number(d.idProducto));
      // La unidad real habilita decimales en CantidadInput (kg, g, L…); solo
      // "Unidad"/"UN" exige entero. Sin producto en el catálogo: entero.
      const unidad = prod?.unidadMedida || (esProductoPesable(prod) ? "KG" : "UN");
      const cant = Number(d.cantidad);
      return {
        key: `${d.idDetalle ?? d.idProducto ?? i}-${i}`,
        idProducto: d.idProducto,
        nombre: d.nombreProducto || `Producto #${d.idProducto}`,
        // Sin cantidad válida no hay tope confiable: la fila no se puede intercambiar.
        cantidadTicket: Number.isFinite(cant) && cant > 0 ? cant : 0,
        cantidadCambio: "",
        unidad,
        // Precio unitario informativo del ticket: el back lo guarda tal cual
        // (si no se envía, usa el precio vigente, que puede haber cambiado).
        precioUnitario: Number(d.precioUnitario) || 0,
        // Stock/activo reales: se completan con getProductoById (ver efecto de abajo).
        stock: null,
        inactivo: null,
      };
    }));
    setObservaciones("");
    setFacturaSel(f);
    setErrorFormulario(null);

    // Stock y estado real de cada producto del ticket: sin esto, un tope mayor
    // al stock solo se descubre con el 409 del back al confirmar. Best-effort:
    // si falla la consulta, la fila queda con el tope del ticket y el back
    // valida igual al enviar.
    const ids = [...new Set(detalles.map((d) => Number(d.idProducto)).filter(Number.isInteger))];
    Promise.allSettled(ids.map((id) => getProductoById(id))).then((resultados) => {
      const info = {};
      ids.forEach((id, i) => {
        if (resultados[i].status !== "fulfilled" || !resultados[i].value) return;
        const p = resultados[i].value;
        const stock = Number(p.stockActual);
        info[id] = {
          stock: Number.isFinite(stock) ? stock : null,
          inactivo: p.activo === false,
          unidad: p.unidadMedida,
        };
      });
      setFilas((prev) => prev.map((fl) => ({
        ...fl,
        stock: info[Number(fl.idProducto)]?.stock ?? null,
        inactivo: info[Number(fl.idProducto)]?.inactivo ?? null,
        unidad: info[Number(fl.idProducto)]?.unidad || fl.unidad,
      })));
    });
  };

  const setFilaCantidad = (key, valor) => {
    setFilas((prev) => prev.map((fl) => (fl.key === key ? { ...fl, cantidadCambio: valor } : fl)));
  };

  // Tope real de la fila: la cantidad del ticket limitada por el stock actual
  // del producto de reemplazo (el back rechaza con 409 si no hay stock). Si el
  // stock no se pudo consultar, rige el tope del ticket.
  const maxFila = (fl) => {
    if (fl.stock != null && Number.isFinite(fl.stock)) {
      return Math.max(0, Math.min(fl.cantidadTicket, fl.stock));
    }
    return fl.cantidadTicket;
  };

  const puedeRegistrar = !registrando;

  const handleRegistrar = async () => {
    if (!puedeRegistrar) return;

    // Validación completa antes de enviar: id de producto, cantidad finita,
    // entero en unidades, mínimo del back (0.01) y tope del ticket. Sin esto,
    // un pegado de "1.5" en un producto por unidad descuenta stock fraccionario.
    const completas = [];
    for (const fl of filas) {
      const raw = fl.cantidadCambio;
      if (raw === "" || raw === null || raw === undefined) continue;

      const idProducto = Number(fl.idProducto);
      if (!Number.isInteger(idProducto) || idProducto <= 0) {
        setErrorFormulario(`No se pudo identificar “${fl.nombre}”. Volvé a elegir el ticket.`);
        return;
      }

      const n = Number(String(raw).trim().replace(",", "."));
      if (!Number.isFinite(n)) {
        setErrorFormulario(`La cantidad de “${fl.nombre}” no es válida.`);
        return;
      }
      // "0" equivale a no intercambiar esa fila (el placeholder invita a 0).
      if (n === 0) continue;
      if (n < 0) {
        setErrorFormulario(`La cantidad de “${fl.nombre}” no es válida.`);
        return;
      }
      // Entero solo para "Unidad"/"UN"; las unidades de medida admiten decimales.
      if (!productoAdmiteDecimales({ unidadMedida: fl.unidad }) && !Number.isInteger(n)) {
        setErrorFormulario(`La cantidad de “${fl.nombre}” debe ser un número entero.`);
        return;
      }
      // numeric(38,2) en el back: más de 2 decimales se redondearía y el
      // importe del intercambio no coincidiría con lo guardado.
      if (productoAdmiteDecimales({ unidadMedida: fl.unidad })) {
        const decimales = String(raw).trim().split(/[.,]/)[1]?.length ?? 0;
        if (decimales > 2) {
          setErrorFormulario(`La cantidad de “${fl.nombre}” admite como máximo 2 decimales.`);
          return;
        }
      }
      if (n < 0.01) {
        setErrorFormulario(`La cantidad de “${fl.nombre}” debe ser mayor o igual a 0,01.`);
        return;
      }
      if (fl.cantidadTicket <= 0) {
        setErrorFormulario(`“${fl.nombre}” no tiene una cantidad válida en el ticket.`);
        return;
      }
      // Producto inactivo: el back lo rechaza con 400; se avisa antes de enviar.
      if (fl.inactivo) {
        setErrorFormulario(`“${fl.nombre}” está inactivo y no puede intercambiarse.`);
        return;
      }
      const max = maxFila(fl);
      if (max <= 0) {
        setErrorFormulario(`“${fl.nombre}” no tiene stock disponible para el reemplazo.`);
        return;
      }
      if (n > max) {
        const motivoTope = fl.stock != null && fl.stock < fl.cantidadTicket
          ? `el stock disponible (${fmtCant(fl.stock, fl.unidad)})`
          : `la del ticket (${fmtCant(fl.cantidadTicket, fl.unidad)})`;
        setErrorFormulario(`La cantidad de “${fl.nombre}” no puede superar ${motivoTope}.`);
        return;
      }
      completas.push({ fila: fl, idProducto, n });
    }

    if (completas.length === 0) {
      setErrorFormulario("Indicá la cantidad a intercambiar de al menos un producto.");
      return;
    }

    setErrorFormulario(null);
    setErrorOperacion(null);
    setRegistrando(true);
    try {
      // El back no acepta idFacturaVenta en el payload; el número de la factura
      // elegida viaja en `observaciones` para poder mostrarse en la tabla.
      const marca = facturaSel?.numeroFactura ? `Factura: ${facturaSel.numeroFactura}` : "";
      const obsUsuario = String(observaciones || "").trim();
      // @Size(max = 500): la marca se antepone al texto del usuario, así que el
      // total se recorta para no provocar un 400 por longitud.
      const observacionesFinal =
        [marca, obsUsuario].filter(Boolean).join(" — ").slice(0, 500) || undefined;
      const idCliente = Number(facturaSel?.idCliente);
      const resp = await crearIntercambioVenta({
        idCliente: Number.isInteger(idCliente) && idCliente > 0 ? idCliente : undefined,
        motivo: motivo,
        observaciones: observacionesFinal,
        detalles: completas.map((c) => ({
          idProductoDefectuoso: c.idProducto,
          idProductoReemplazo: c.idProducto,
          cantidad: c.n,
          // Precio informativo del ticket; el back lo guarda tal cual.
          precioUnitario: c.fila.precioUnitario || undefined,
        })),
      });
      onCreado(resp);
    } catch (err) {
      console.error("Error al registrar intercambio:", err);
      // El mensaje de Axios ("Request failed with status code 400") siempre
      // existe y taparía el detalle de validación del back.
      setErrorOperacion(apiErrorMessage(err) || err?.message);
      setRegistrando(false);
    }
  };

  /* ── Capa 1: elegir el ticket ── */
  const renderElegirTicket = () => (
    <div className="space-y-4 p-5">
      <div>
        <SearchField
          id="buscar-ticket-intercambio"
          value={consulta}
          onChange={setConsulta}
          placeholder="N° de factura o cliente…"
          ariaLabel="Buscar ticket por número de factura o cliente"
          label="Buscar ticket"
          autoFocus
        />
        <p className="mt-1 text-xs text-[var(--text-3)]">
          Mostrá todas las facturas de venta. Elegí el ticket con la mercadería a intercambiar.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs">
        <p className="text-[var(--text-3)]">
          {cargandoFacturas ? "Cargando…" : `${facturas.length} ticket(s)`}
        </p>
      </div>

      {errorFacturas && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {errorFacturas}
        </div>
      )}

      <TableCard>
        <div className="max-h-[45vh] overflow-y-auto [color-scheme:dark] [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--bg-panel)]">
              <tr className={THEAD_ROW}>
                <th className="whitespace-nowrap px-4 py-3 font-medium">Ticket</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">Fecha</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="whitespace-nowrap px-4 py-3 text-right font-medium">Total factura</th>
              </tr>
            </thead>
            <tbody>
              {!cargandoFacturas && facturas.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-[var(--text-4)]">
                    No hay tickets con esa búsqueda.
                  </td>
                </tr>
              )}
              {cargandoFacturas && <SkeletonTableRows rows={5} cols={4} />}
              {facturas.map((f) => (
                <tr
                  key={f.idFacturaVenta}
                  role="button"
                  tabIndex={0}
                  onClick={() => elegirFactura(f)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); elegirFactura(f); } }}
                  className="cursor-pointer border-b border-[var(--border)] transition-colors last:border-b-0 focus:outline-none focus-visible:bg-[var(--bg-hover)] hover:bg-[var(--bg-hover)]"
                >
                  <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-[var(--text-1)]">{f.numeroFactura || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-[var(--text-2)]">{fmtFecha(f.fechaEmision || f.fechaCreacion)}</td>
                  <td className="px-4 py-3 text-[var(--text-2)]">{f.nombreCliente || "Sin Nombre"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-1)]">{fmtMoneda(f.totalGeneral)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div></TableCard>

    </div>
  );

  /* ── Capa 2: resumen del ticket + cantidades a intercambiar ── */
  const renderDetalle = () => (
    <div className="space-y-4 p-5">
      <TableCard>
        <table className="w-full text-sm">
          <thead>
            <tr className={THEAD_ROW}>
              <th className="px-4 py-2.5 font-medium">Producto</th>
              <th className="px-4 py-2.5 text-right font-medium">Cantidad del ticket</th>
              <th className="px-4 py-2.5 text-right font-medium">Cant. a intercambiar</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 && (
              <tr><td colSpan={3} className="px-4 py-8 text-center text-[var(--text-4)]">El ticket no tiene productos.</td></tr>
            )}
            {filas.map((fl) => {
              const max = maxFila(fl);
              const sinStock = fl.stock != null && fl.stock <= 0;
              return (
                <tr key={fl.key} className="border-b border-[var(--border)] last:border-0">
                  <td className="px-4 py-2.5 font-medium text-[var(--text-1)]">
                    {fl.nombre}
                    {fl.inactivo && (
                      <span className="ml-2 rounded-none bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--state-red)]">inactivo</span>
                    )}
                    {sinStock && (
                      <span className="ml-2 rounded-none bg-[var(--state-amber-dim)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--state-amber)]">sin stock</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-[var(--text-2)]">
                    {fmtCant(fl.cantidadTicket, fl.unidad)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="ml-auto w-32">
                      <CantidadInput
                        ariaLabel={`Cantidad a intercambiar de ${fl.nombre}`}
                        unidadMedida={fl.unidad}
                        value={fl.cantidadCambio}
                        onChange={(v) => setFilaCantidad(fl.key, v)}
                        max={max}
                        placeholder="0"
                        disabled={fl.inactivo || max <= 0}
                        className="w-full"
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></TableCard>


      <div>
        <p className="mb-1 flex items-center gap-1.5 text-xs text-[var(--state-amber)]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Todo intercambio se registra por producto defectuoso.
        </p>
        <label htmlFor="observaciones-intercambio" className={labelClass}>
          Observaciones (opcional)
        </label>
        <input
          id="observaciones-intercambio"
          type="text"
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value)}
          maxLength={maxObservaciones}
          autoComplete="off"
          placeholder="Observaciones adicionales…"
          className={fieldClass}
        />
      </div>

      {errorFormulario && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {errorFormulario}
        </div>
      )}
      {errorOperacion && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {errorOperacion}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Capa 1: elegir ticket */}
      {createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Nuevo intercambio"
            className={`${modalShell} max-w-4xl max-h-[90vh]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
                  <ArrowLeftRight className="h-4 w-4 text-[var(--accent-text)]" />
                  Nuevo intercambio
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">Elegí el ticket (factura) a intercambiar.</p>
              </div>
              <button type="button" onClick={onCerrar} aria-label="Cerrar"
                className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">{renderElegirTicket()}</div>
          </div>
        </div>,
        document.body
      )}

      {/* Capa 2: cantidades a intercambiar */}
      {pasoDetalle && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setFacturaSel(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Intercambiar productos del ticket"
            className={`${modalShell} max-w-4xl max-h-[90vh]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
                  <ArrowLeftRight className="h-4 w-4 text-[var(--text-3)]" />
                  Productos a intercambiar
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">
                  Factura <span className="whitespace-nowrap tabular-nums">{facturaSel?.numeroFactura || "—"}</span> ·{" "}
                  {facturaSel?.nombreCliente || "Sin Nombre"} · {fmtFecha(facturaSel?.fechaEmision || facturaSel?.fechaCreacion)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setFacturaSel(null); setErrorFormulario(null); }}
                aria-label="Volver a elegir ticket"
                className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto [color-scheme:dark] [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
              {renderDetalle()}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3.5">
              <div className="flex-1" />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setFacturaSel(null); setErrorFormulario(null); }}
                  className="flex items-center gap-1 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
                >
                  Volver
                </button>
                <button
                  type="button"
                  onClick={handleRegistrar}
                  disabled={!puedeRegistrar}
                  className="flex items-center gap-2 rounded-none bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-black transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <CheckCircle className="h-4 w-4" />
                  {registrando ? "Registrando…" : "Confirmar intercambio"}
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

/* ───────────── Detalle de un intercambio ───────────── */

function DetalleIntercambioModal({ intercambio, onCerrar }) {
  useEscape(onCerrar);

  const detalles = Array.isArray(intercambio.detalles) ? intercambio.detalles : [];

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalle del intercambio"
        className={`${modalShell} max-w-3xl max-h-[90vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
            <FileText className="h-4 w-4 text-[var(--state-sky)]" /> Factura del intercambio{" "}
            <span className="whitespace-nowrap tabular-nums">
              {intercambio.numeroFacturaVenta || extraerFacturaDeObs(intercambio.observaciones) || "—"}
            </span>
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 [color-scheme:dark] [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
          {/* Datos del intercambio (mismo patrón que VerFacturaModal de compras) */}
          <div className="grid grid-cols-2 gap-4 rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm lg:grid-cols-3">
            <div>
              <p className="text-xs text-[var(--text-3)]">Factura de venta</p>
              <p className="whitespace-nowrap tabular-nums text-[var(--text-1)]">
                {intercambio.numeroFacturaVenta || extraerFacturaDeObs(intercambio.observaciones) || "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Cliente</p>
              <p className="text-[var(--text-1)]">{intercambio.nombreCliente || "Sin Nombre"}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Motivo</p>
              {motivoBadge(intercambio.motivo)}
            </div>
          </div>

          <TableCard>
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-3 font-medium">Devuelto (defectuoso)</th>
                  <th className="px-4 py-3 font-medium">Entregado (reemplazo)</th>
                  <th className="px-4 py-3 text-center font-medium">Cant.</th>
                  <th className="px-4 py-3 text-right font-medium">P. unitario</th>
                  <th className="px-4 py-3 text-right font-medium">Importe</th>
                </tr>
              </thead>
              <tbody>
                {detalles.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--text-4)]">Sin detalles</td></tr>
                )}
                {detalles.map((d) => (
                  <tr key={d.idDetalle ?? `${d.idProductoReemplazo}-${d.nombreProductoReemplazo}`} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 text-[var(--text-2)]">
                      <span className={d.nombreProductoDefectuoso ? "" : "italic text-[var(--text-4)]"}>
                        {d.nombreProductoDefectuoso || "Sin producto defectuoso"}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--text-1)]">{d.nombreProductoReemplazo || `Producto #${d.idProductoReemplazo}`}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{Number(d.cantidad)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{fmtMoneda(d.precioUnitario)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-[var(--text-1)]">
                      {fmtMoneda((Number(d.cantidad) || 0) * (Number(d.precioUnitario) || 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></TableCard>


          <div className="flex justify-end border-t border-[var(--border)] pt-3">
            <p className="text-sm text-[var(--text-1)]">Total del intercambio:{" "}
              <span className="text-lg font-bold tabular-nums text-[var(--accent-text)]">
                {fmtMoneda(detalles.reduce((sum, d) => sum + (Number(d.cantidad) || 0) * (Number(d.precioUnitario) || 0), 0))}
              </span>
            </p>
          </div>

          {/* Observaciones del usuario: sin la marca "Factura: X" (esa data ya
              figura en su fila propia). Si al limpiar no queda nada, no se muestra. */}
          {obsSinMarcaDeFactura(intercambio.observaciones) && (
            <div className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
              <p className="text-xs text-[var(--text-3)]">Observaciones</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--text-2)]">
                {obsSinMarcaDeFactura(intercambio.observaciones)}
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-[var(--border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
