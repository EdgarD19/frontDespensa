import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { THEAD_ROW } from "../../../components/ui/styles";
import TableCard from "../../../components/ui/TableCard";
import { Link } from "react-router-dom";
import { Search, X, Eye, Printer, Loader2 } from "lucide-react";
import PageHeader from "../../../components/ui/PageHeader";
import {
  getFacturasVenta,
  buscarFacturasVenta,
  getFacturasVentaPorCliente,
  getFacturaVentaById,
  getTicketFacturaVenta,
  apiErrorMessage,
} from "../../../api/facturasVentaApi";
import { getClientes } from "../../../api/clientesApi";
import { printVenta } from "../../../services/printer";
import {
  esAnulada,
  fmtFecha,
  fmtMoneda,
  diaISO,
  FORMAS_PAGO_VENTA,
  labelFormaPagoVenta,
  formaPagoVenta,
} from "../common";
import { getMontosTransferenciaPorFactura } from "../../../api/transferenciasVentaApi";
import SearchField from "../../../components/ui/SearchField";
import Pagination from "../../../components/ui/Pagination";
import TicketVenta from "../registro-venta/TicketVenta";
import { ticketDesdeFactura } from "./ticketDesdeFactura";

const PAGE_SIZE = 10;
const ESTADO_DEFAULT = "VIGENTES";

// IVA de una línea = bruto − base (precio CON IVA → base + IVA), mismo criterio que el back.
const ivaLineaDetalle = (d) => {
  const t = Number(d.tasaIva);
  if (!t) return 0;
  const bruto = Math.round((Number(d.cantidad) || 0) * (Number(d.precioUnitario) || 0));
  return Math.round(bruto - bruto / (1 + t / 100));
};

// Total que paga el cliente: el back es dueño del totalGeneral (precio de venta CON IVA incluido).
// Si no viniera, se recalcula desde los detalles (cantidad × precioUnitario).
const totalFactura = (f) => {
  if (f?.totalGeneral != null && Number(f.totalGeneral) > 0) return Number(f.totalGeneral);
  if (Array.isArray(f?.detalles) && f.detalles.length > 0) {
    return f.detalles.reduce(
      (s, d) => s + Math.round((Number(d.cantidad) || 0) * (Number(d.precioUnitario) || 0)),
      0
    );
  }
  return 0;
};

const estadoVenta = (f) => {
  if (esAnulada(f)) {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full whitespace-nowrap bg-red-500/15 text-[var(--state-red)]">
        Anulada
      </span>
    );
  }
  // El estado del back es "EMITIDA" para toda factura no anulada; en el historial
  // se muestra "Vigente" para que coincida con el filtro (Vigentes / Anuladas).
  return (
    <span className="text-xs px-2 py-0.5 rounded-full whitespace-nowrap bg-[var(--accent-dim)] text-[var(--accent-text)]">
      Vigente
    </span>
  );
};

// Badge de forma de pago con la misma paleta que el historial de compras.
const formaPagoBadge = (forma) => {
  const cls =
    forma === "EFECTIVO"
      ? "bg-[var(--state-emerald-dim)] text-[var(--state-emerald)]"
      : forma === "TRANSFERENCIA"
        ? "bg-[var(--state-sky-dim)] text-[var(--state-sky)]"
        : forma === "MIXTO"
          ? "bg-[var(--state-amber-dim)] text-[var(--state-amber)]"
          : "bg-[var(--bg-hover)] text-[var(--text-2)]";
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${cls}`}>
      {labelFormaPagoVenta(forma) || "—"}
    </span>
  );
};

export default function HistorialVentas() {
  const [filas, setFilas] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Paginación REAL: la lleva el back (page/pageSize/totalPages).
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);

  const [clientes, setClientes] = useState([]);
  const [clientesLoading, setClientesLoading] = useState(0);
  const [idCliente, setIdCliente] = useState("");
  const [texto, setTexto] = useState("");
  // El texto se busca en el back (debounce); fechas y estado se filtran acá
  // porque el back todavía no los soporta en el listado.
  const [textoQuery, setTextoQuery] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [estado, setEstado] = useState(ESTADO_DEFAULT);
  const [formaPago, setFormaPago] = useState("");
  const [seleccionada, setSeleccionada] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);

  // Forma de pago: el listado de facturas de venta no la trae. Se deriva del
  // monto de transferencias RECIBIDAS de cada venta, con UNA lectura del
  // listado de transferencias. `null` = cargando o no disponible: la columna
  // muestra "—" y no se inventa "Efectivo".
  const [montosTransferencia, setMontosTransferencia] = useState(null);
  const cargarMontosTransferencia = useCallback(async () => {
    try {
      const mapa = await getMontosTransferenciaPorFactura();
      setMontosTransferencia(mapa);
    } catch {
      /* best-effort: queda "—" en la columna y el filtro deshabilitado */
    }
  }, []);

  useEffect(() => { cargarMontosTransferencia(); }, [cargarMontosTransferencia]);

  // La transferencia se puede recibir/descartar desde el POS u otra pestaña
  // mientras esta pantalla está abierta: al volver el foco, refrescar el mapa
  // para que la columna refleje el estado actual (pendiente/recibida).
  useEffect(() => {
    const onFocus = () => cargarMontosTransferencia();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [cargarMontosTransferencia]);

  // Reimpresión de ticket viejo: preview + envío a la impresora (QZ Tray).
  const [ticketDatos, setTicketDatos] = useState(null);
  const [ticketCargandoId, setTicketCargandoId] = useState(null);
  const [reimprimiendo, setReimprimiendo] = useState(false);
  const [ticketError, setTicketError] = useState(null);

  // La lista de clientes para el filtro se carga BAJO DEMANDA (al abrir el
  // select por primera vez): la mayoría de las visitas no lo usa, y así se
  // evita una descarga full-table al solo consultar el historial.
  useEffect(() => {
    if (clientes.length > 0) return;
    let activo = true;
    (async () => {
      try {
        const res = await getClientes({ pageSize: 200, sortBy: "firstName", sortDir: "ASC" });
        if (activo) setClientes(Array.isArray(res?.data?.content) ? res.data.content : (Array.isArray(res?.data) ? res.data : []));
      } catch { /* sin clientes */ }
    })();
    return () => { activo = false; };
  }, [clientesLoading, clientes]);
  const abrirFiltroClientes = () => setClientesLoading((n) => n + 1);

  // Debounce del texto (la búsqueda es server-side).
  useEffect(() => {
    const t = setTimeout(() => setTextoQuery(texto), 300);
    return () => clearTimeout(t);
  }, [texto]);

  // Reinicia a la primera página cuando cambian los filtros server-side.
  useEffect(() => { setPage(0); }, [textoQuery, idCliente]);

  // Endpoint server-side según filtros: texto → /buscar; cliente → /cliente/{id};
  // sin filtros → listado paginado. (Back: GET paginado con page/pageSize.
  // OJO: el back espera "pageSize"; un "size" suelto se ignora.)
  // AbortController: al cambiar texto/página/código se cancela la request anterior
  // (sin carreras de respuestas desordenadas ni segundos desperdiciados).
  const abortRef = useRef(null);
  const cargar = useCallback(async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const estaCancelado = () => ac.signal.aborted;
    setLoading(true);
    setError(null);
    try {
      const base = { page, pageSize: PAGE_SIZE, sortDir: "DESC", signal: ac.signal };
      const q = textoQuery.trim();
      const res = q
        ? await buscarFacturasVenta(q, base)
        : idCliente
          ? await getFacturasVentaPorCliente(idCliente, base)
          : await getFacturasVenta(base);
      if (estaCancelado()) return;
      setFilas(Array.isArray(res.content) ? res.content : []);
      setTotalPages(Math.max(1, res.totalPages ?? 1));
      setTotalElements(Number(res.totalElements ?? res.content?.length ?? 0));
    } catch (err) {
      if (ac.signal.aborted || err?.code === "ERR_CANCELED" || err?.name === "CanceledError") return;
      setError(apiErrorMessage(err) || "Error al cargar las facturas de venta");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, [page, textoQuery, idCliente]);

  useEffect(() => {
    cargar();
    return () => abortRef.current?.abort();
  }, [cargar]);

  // Filtros del back NO disponibles (fecha, estado y forma de pago): se refina
  // la página actual. Regla de negocio: la venta recién aparece en el historial
  // cuando el cobro está completo — si la transferencia está PENDIENTE la fila
  // se oculta (sea mixta o pura); al recibirla muestra Transferencia/Mixto.
  // DESCARTADO no fue pago: el back anula la venta, por eso no se muestra
  // como Efectivo (la columna queda en "—").
  const formaPagoInfoDe = useCallback(
    (f) => {
      if (!montosTransferencia) return null;
      if (esAnulada(f)) return { label: null, pendiente: false };
      const entry = montosTransferencia[f.idFacturaVenta];
      if (!entry) return { label: "EFECTIVO", pendiente: false };
      if (entry.estado === "PENDIENTE") return { label: null, pendiente: true, oculta: true };
      if (entry.estado === "DESCARTADO") return { label: null, descartada: true };
      return { label: formaPagoVenta(totalFactura(f), entry.monto), pendiente: false };
    },
    [montosTransferencia],
  );
  const formaPagoDe = useCallback(
    (f) => formaPagoInfoDe(f)?.label ?? null,
    [formaPagoInfoDe],
  );

  const filtradas = useMemo(() => {
    const d = (desde || "").trim();
    const h = (hasta || "").trim();
    return filas.filter((f) => {
      // Mixto con transferencia pendiente: la fila no aparece (cobro incompleto).
      if (formaPagoInfoDe(f)?.oculta) return false;
      if (estado === "VIGENTES" && esAnulada(f)) return false;
      if (estado === "ANULADAS" && !esAnulada(f)) return false;
      if (formaPago && formaPagoDe(f) !== formaPago) return false;
      if (d || h) {
        const fecha = diaISO(f.fechaEmision || f.fechaCreacion);
        if (d && fecha < d) return false;
        if (h && fecha > h) return false;
      }
      return true;
    });
  }, [filas, estado, desde, hasta, formaPago, formaPagoDe, formaPagoInfoDe]);

  // Cuando activan filtros locales escondí filas de la página: el "Mostrando"
  // del paginado deja de ser exacto → solo se informa si no hay filtro local.
  const hayFiltroLocal = !!(desde || hasta || formaPago || (estado !== ESTADO_DEFAULT && estado !== ""));
  // Ventas con transferencia pendiente (mixtas o puras) de la página: su cobro
  // está incompleto, no aparecen en la tabla.
  const ocultasPorCobro = filas.filter((f) => formaPagoInfoDe(f)?.oculta).length;
  // Igual que en compras: el botón "Limpiar" aparece solo si hay algo aplicado.
  const hayFiltros = Boolean(texto.trim() || idCliente || desde || hasta || estado !== ESTADO_DEFAULT || formaPago);
  const limpiarFiltros = () => {
    setTexto("");
    setIdCliente("");
    setDesde("");
    setHasta("");
    setEstado(ESTADO_DEFAULT);
    setFormaPago("");
  };
  // Un rango invertido no matchea ninguna fecha: se avisa en vez de mostrar
  // una tabla vacía sin explicación.
  const rangoInvertido = Boolean(desde && hasta && desde > hasta);
  const paginadas = filtradas;

  async function verDetalle(f) {
    setSeleccionada(f);
    setCargandoDetalle(true);
    try {
      const res = await getFacturaVentaById(f.idFacturaVenta);
      const detalle = res?.data ?? res;
      if (detalle?.idFacturaVenta) setSeleccionada(detalle);
    } catch {
      /* si falla, se mantiene la fila del listado (ya trae detalles) */
    } finally {
      setCargandoDetalle(false);
    }
  }

  // Abre el preview del ticket de una venta vieja; desde ahí se envía a la
  // impresora con "Reimprimir". El back ya arma el ticket completo
  // (GET /api/facturas-venta/{id}/ticket) con empresa, timbrado y cliente.
  // La forma de pago se pisa con la derivación del front: mientras la
  // transferencia está PENDIENTE el cobro no está completo, así que el
  // ticket informa PENDIENTE en vez de la forma de pago final (que el back
  // derive incluso con transferencias descartadas).
  async function imprimirTicket(f) {
    if (ticketCargandoId) return;
    setTicketError(null);
    setTicketCargandoId(f.idFacturaVenta);
    try {
      const res = await getTicketFacturaVenta(f.idFacturaVenta);
      const info = formaPagoInfoDe(f);
      const datos = ticketDesdeFactura(res, {
        formaPago: info?.pendiente ? "PENDIENTE" : info?.label ?? null,
        montoTransferencia: info?.pendiente ? undefined : montosTransferencia?.[f.idFacturaVenta]?.monto,
      });
      setTicketDatos(datos);
      // Impresión automática: con solo apretar el ícono de ticket ya sale por
      // la impresora. El preview queda como confirmación (y "Reimprimir" por
      // si se necesita otra copia). El error, si QZ no responde, aparece
      // dentro del modal (errorImpresion).
      enviarAImpresora(datos);
    } catch (err) {
      setTicketError(apiErrorMessage(err) || "No se pudo preparar el ticket de la venta.");
    } finally {
      setTicketCargandoId(null);
    }
  }

  // Envío del ticket viejo a la impresora física (QZ Tray).
  // Envío del ticket a la impresora física (QZ Tray). Lo usan la impresión
  // automática al abrir el ticket y el botón "Reimprimir" del preview.
  async function enviarAImpresora(datos) {
    if (!datos || reimprimiendo) return;
    setReimprimiendo(true);
    try {
      await printVenta(datos);
    } catch (err) {
      setTicketError(apiErrorMessage(err) || "No se pudo enviar el ticket a la impresora.");
    } finally {
      setReimprimiendo(false);
    }
  }

  function reimprimirTicket() {
    return enviarAImpresora(ticketDatos);
  }

  const columns = 7;

  return (
    <div className="space-y-6">
      <PageHeader
        backTo="/ventas"
        backLabel="Volver a ventas"
        title="Historial de ventas"
      />

      {/* Filtros */}
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-end gap-3">
        <SearchField
          value={texto}
          onChange={setTexto}
          placeholder="Buscar por N° de factura o cliente"
          ariaLabel="Buscar por número de factura, timbrado o cliente"
          wrapperClass="relative flex-1 min-w-[200px]"
        />
        <div className="w-full sm:w-44">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="filtro-desde">
            Desde
          </label>
          <input
            id="filtro-desde"
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="w-full mt-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] outline-none focus:border-[var(--accent)] transition-colors"
          />
        </div>
        <div className="w-full sm:w-44">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="filtro-hasta">
            Hasta
          </label>
          <input
            id="filtro-hasta"
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className="w-full mt-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] outline-none focus:border-[var(--accent)] transition-colors"
          />
        </div>
        <div className="w-full sm:w-36">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="filtro-forma-pago">
            Forma de pago
          </label>
          <select
            id="filtro-forma-pago"
            value={formaPago}
            onChange={(e) => setFormaPago(e.target.value)}
            disabled={!montosTransferencia}
            title={!montosTransferencia ? "Cargando formas de pago…" : undefined}
            className="w-full mt-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] outline-none focus:border-[var(--accent)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <option value="">Todas</option>
            {FORMAS_PAGO_VENTA.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
        </div>
        <div className="w-full sm:w-32">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="filtro-estado">
            Estado
          </label>
          <select
            id="filtro-estado"
            value={estado}
            onChange={(e) => setEstado(e.target.value)}
            className="w-full mt-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] outline-none focus:border-[var(--accent)] transition-colors"
          >
            <option value="VIGENTES">Vigentes</option>
            <option value="ANULADAS">Anuladas</option>
            <option value="">Todas</option>
          </select>
        </div>
        <div className="w-full sm:w-64">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="filtro-cliente">
            Cliente
          </label>
          <select
            id="filtro-cliente"
            value={idCliente}
            onFocus={abrirFiltroClientes}
            onChange={(e) => setIdCliente(e.target.value)}
            className="w-full mt-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] outline-none focus:border-[var(--accent)] transition-colors"
          >
            <option value="">Todos los clientes</option>
            {clientes.map((c) => (
              <option key={c.idCliente ?? c.id} value={c.idCliente ?? c.id}>
                {[c.nombre, c.apellido].filter(Boolean).join(" ")}
              </option>
            ))}
          </select>
        </div>

        {hayFiltros && (
          <button
            type="button"
            onClick={limpiarFiltros}
            className="md:ml-auto inline-flex h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-none border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-3 text-sm font-medium text-[var(--accent-text)] transition-colors hover:border-[var(--accent)]/80 hover:bg-[var(--accent)]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] md:w-auto"
          >
            <X size={14} aria-hidden="true" />
            Limpiar
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] text-[var(--state-red)] text-sm px-4 py-3">{error}</div>
      )}

      {ticketError && (
        <div role="alert" className="rounded-none border border-amber-500/30 bg-[var(--state-amber-dim)] text-[var(--state-amber)] text-sm px-4 py-3">
          {ticketError}
        </div>
      )}

      {rangoInvertido && (
        <p role="alert" className="text-xs text-[var(--state-red)]">
          El rango de fechas está invertido: “Desde” ({fmtFecha(desde)}) es posterior a “Hasta” ({fmtFecha(hasta)}).
        </p>
      )}

      {/* Tabla */}
      <TableCard>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={THEAD_ROW + " whitespace-nowrap"}>
                <th className="px-4 py-3 font-medium">Fecha Emisión</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 font-medium">N° Factura</th>
                <th className="px-4 py-3 font-medium">Forma de pago</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium text-right">Monto Total</th>
                <th className="px-4 py-3 font-medium text-right w-20">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading && Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                  {Array.from({ length: columns }).map((_, j) => (
                    <td key={j} className="px-4 py-3"><div className="h-4 bg-[var(--bg-hover)] rounded-none animate-pulse w-3/4" /></td>
                  ))}
                </tr>
              ))}
              {!loading && paginadas.length === 0 && (
                <tr><td colSpan={columns} className="px-4 py-8 text-center text-[var(--text-4)]">
                  <p className="text-sm">
                    {hayFiltros
                      ? "No se encontraron ventas con los filtros aplicados."
                      : ocultasPorCobro > 0
                        ? "Aún no hay ventas cobradas por completo en esta página."
                        : estado === ESTADO_DEFAULT
                          ? "Aún no hay ventas vigentes."
                          : "Aún no hay ventas registradas."}
                  </p>
                  {hayFiltros && (
                    <button
                      type="button"
                      onClick={limpiarFiltros}
                      className="mt-2 text-sm font-medium text-[var(--accent-text)] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                      Limpiar filtros
                    </button>
                  )}
                </td></tr>
              )}
              {!loading && paginadas.map((f) => {
                const anulada = esAnulada(f);
                return (
                  <tr key={f.idFacturaVenta} className={`border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-hover)] transition-colors ${anulada ? "opacity-60" : ""}`}>
                    <td className="px-4 py-3 text-[var(--text-2)] whitespace-nowrap">{fmtFecha(f.fechaEmision || f.fechaCreacion)}</td>
                    <td className="px-4 py-3 text-[var(--text-1)]">{f.nombreCliente || "Sin Nombre"}</td>
                    <td className="px-4 py-3 text-[var(--text-2)] whitespace-nowrap">{f.numeroFactura || "—"}</td>
                    <td className="px-4 py-3">{formaPagoBadge(formaPagoInfoDe(f)?.label)}</td>
                    <td className="px-4 py-3">{estadoVenta(f)}</td>
                    <td className="px-4 py-3 text-[var(--text-1)] font-medium text-right whitespace-nowrap">{fmtMoneda(totalFactura(f))}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => imprimirTicket(f)}
                          disabled={anulada || ticketCargandoId != null}
                          className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent)]/10 transition-colors disabled:opacity-30 disabled:pointer-events-none"
                          title={anulada ? "Factura anulada: no se puede reimprimir" : "Imprimir ticket"}
                          aria-label="Imprimir ticket"
                        >
                          {ticketCargandoId === f.idFacturaVenta
                            ? <Loader2 size={16} className="animate-spin" />
                            : <Printer size={16} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => verDetalle(f)}
                          className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent)]/10 transition-colors"
                          title="Ver detalle" aria-label="Ver detalle"
                        >
                          <Eye size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div></TableCard>

      {!loading && paginadas.length > 0 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          pageSize={PAGE_SIZE}
          // Con filtro de fecha/estado (refinado local) el total del back ya no
          // describe lo que se ve: se oculta el rango "Mostrando x–y de z".
          totalItems={hayFiltroLocal ? undefined : totalElements}
        />
      )}
      {hayFiltroLocal && paginadas.length === 0 && !loading && (
        <p className="text-xs text-[var(--text-3)] text-center">
          Los filtros de fecha, estado y forma de pago se aplican sobre la página
          actual (el back todavía no los soporta en el listado). Probá limpiarlos
          si no ves resultados.
        </p>
      )}

      {seleccionada && (
        <DetalleFacturaVenta
          factura={seleccionada}
          cargando={cargandoDetalle}
          formaPago={formaPagoInfoDe(seleccionada)?.pendiente ? "PENDIENTE" : formaPagoDe(seleccionada)}
          onClose={() => setSeleccionada(null)}
        />
      )}

      {ticketDatos && (
        <TicketVenta
          datos={ticketDatos}
          onCerrar={() => { setTicketDatos(null); setTicketError(null); }}
          onReimprimir={reimprimirTicket}
          reimprimiendo={reimprimiendo}
          etiquetaCerrar="Cerrar"
          errorImpresion={ticketError}
        />
      )}
    </div>
  );
}

const TH = "sticky top-0 z-10 bg-[var(--bg-panel)] border-b border-[var(--border)] px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]";

function Dato({ titulo, children }) {
  return (
    <div>
      <dt className="text-xs text-[var(--text-3)]">{titulo}</dt>
      <dd className="mt-1 text-sm font-medium text-[var(--text-1)]">{children}</dd>
    </div>
  );
}

function TasaBadge({ tasa }) {
  const t = Number(tasa) || 0;
  return (
    <span
      className={`inline-flex min-w-14 justify-center rounded-none px-2 py-0.5 text-xs font-medium ${
        t ? "bg-[var(--bg-hover)] text-[var(--text-2)]" : "border border-[var(--border)] text-[var(--text-2)]"
      }`}
    >
      {t ? `${t}%` : "Exenta"}
    </span>
  );
}

function DetalleFacturaVenta({ factura, cargando = false, formaPago = null, onClose }) {
  const detalles = Array.isArray(factura.detalles) ? factura.detalles : [];

  // Desglose calculado por tasa; el back manda iva5/iva10/ivaTotal/totalGeneral como fuente autoritativa.
  const desglose = detalles.reduce(
    (acc, d) => {
      const t = Number(d.tasaIva);
      const bruto = Math.round(Number(d.cantidad || 0) * Number(d.precioUnitario || 0));
      const ivaLinea = t > 0 ? Math.round(bruto - bruto / (1 + t / 100)) : 0;
      (acc[t] || (acc[t] = { subtotal: 0, iva: 0 })).subtotal += bruto - ivaLinea;
      if (t > 0) acc[t].iva += ivaLinea;
      acc.totales.total += bruto;
      acc.totales.iva += ivaLinea;
      return acc;
    },
    { 0: { subtotal: 0, iva: 0 }, 5: { subtotal: 0, iva: 0 }, 10: { subtotal: 0, iva: 0 }, totales: { total: 0, iva: 0 } },
  );

  const iva5 = factura.iva5 != null ? Number(factura.iva5) : desglose[5].iva;
  const iva10 = factura.iva10 != null ? Number(factura.iva10) : desglose[10].iva;
  const ivaTotal = factura.ivaTotal != null ? Number(factura.ivaTotal) : desglose.totales.iva;

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    const overflowPrevio = document.body.style.overflow;
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflowPrevio;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="factura-venta-detalle-titulo"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl"
      >
        {/* Cabecera */}
        <header className="flex items-start justify-between gap-4 px-6 pt-6">
          <h2 id="factura-venta-detalle-titulo" className="text-lg font-semibold text-[var(--text-1)]">
            Factura {factura.numeroFactura || "—"}
          </h2>
          <div className="flex items-center gap-3">
            <p className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 text-sm font-medium text-[var(--text-2)]">
              {factura.nombreCliente || "Sin Nombre"}
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="-mr-2 -mt-1 rounded-none p-2 text-[var(--text-3)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60"
            >
              <X size={20} />
            </button>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-4 px-6 py-5 sm:grid-cols-3">
          <Dato titulo="Fecha de emisión">{fmtFecha(factura.fechaEmision)}</Dato>
          <Dato titulo="Forma de pago">{formaPagoBadge(formaPago)}</Dato>
          <Dato titulo="Estado">{estadoVenta(factura)}</Dato>
        </dl>

        {/* Ítems: solo esta zona scrollea, cabecera y pie quedan fijos */}
        <section className="flex min-h-0 flex-1 flex-col px-6 pb-5">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-sm font-medium text-[var(--text-1)]">Productos ({detalles.length})</h3>
            <p className="text-xs text-[var(--text-3)]">Montos con IVA incluido</p>
          </div>

          <div className="min-h-0 flex-1 overflow-auto border border-[var(--border)] bg-[var(--bg-panel)]">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr>
                  <th scope="col" className={`${TH} text-left`}>Producto</th>
                  <th scope="col" className={`${TH} text-right`}>Cant.</th>
                  <th scope="col" className={`${TH} text-right`}>Precio venta unit.</th>
                  <th scope="col" className={`${TH} text-center`}>Tasa</th>
                  <th scope="col" className={`${TH} text-right`}>IVA</th>
                  <th scope="col" className={`${TH} text-right`}>Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {cargando && detalles.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[var(--text-4)]">
                      <span className="inline-block h-4 w-16 bg-[var(--bg-hover)] rounded-none animate-pulse align-middle mr-2" />
                      Cargando productos…
                    </td>
                  </tr>
                )}
                {!cargando && detalles.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-[var(--text-4)]">Sin productos.</td></tr>
                )}
                {detalles.map((d) => (
                  <tr key={d.idDetalle ?? `${d.idProducto}-${d.nombreProducto}`} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 font-medium text-[var(--text-1)]">{d.nombreProducto || `Producto #${d.idProducto}`}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{Number(d.cantidad)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{fmtMoneda(d.precioUnitario)}</td>
                    <td className="px-4 py-3 text-center">
                      <TasaBadge tasa={Number(d.tasaIva)} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">
                      {Number(d.tasaIva) ? fmtMoneda(ivaLineaDetalle(d)) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-[var(--text-1)]">
                      {fmtMoneda(Math.round(Number(d.cantidad) * Number(d.precioUnitario)))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Liquidación de IVA + Total factura */}
        <footer className="border-t border-[var(--border)] bg-[var(--bg-subtle)] px-6 py-4">
          <div className="flex items-center justify-between gap-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-sm">
              <span className="border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-[var(--text-2)]">Liquidación IVA</span>
              {iva5 > 0 && (
                <span className="text-[var(--text-2)]">
                  <span className="text-[var(--text-3)]">5%: </span>{fmtMoneda(iva5)}
                </span>
              )}
              {iva10 > 0 && (
                <span className="text-[var(--text-2)]">
                  <span className="text-[var(--text-3)]">10%: </span>{fmtMoneda(iva10)}
                </span>
              )}
              <span className="text-[var(--text-2)] font-semibold">
                <span className="text-[var(--text-3)]">Total IVA: </span>{fmtMoneda(ivaTotal)}
              </span>
            </div>

            <div className="shrink-0 text-right">
              <p className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Total factura</p>
              <p className="text-xl font-semibold tabular-nums text-[var(--accent-text)]">{fmtMoneda(totalFactura(factura))}</p>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
