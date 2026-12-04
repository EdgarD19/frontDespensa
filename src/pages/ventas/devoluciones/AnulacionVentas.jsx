import { useState, useEffect, useCallback, useMemo } from "react";
import { TABLE_SHELL,THEAD_ROW } from "../../../components/ui/styles";

import PageHeader from "../../../components/ui/PageHeader";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  Plus, X, AlertTriangle, CheckCircle, FileText,
  Ban, Eye, Search, ShieldAlert,
} from "lucide-react";
import {
  anularFacturaVenta, getAnulacionesVenta, apiErrorMessage,
} from "../../../api/ventasDevolucionesApi";
import { getFacturasVenta, buscarFacturasVenta, getFacturaVentaById } from "../../../api/facturasVentaApi";
import Pagination from "../../../components/ui/Pagination";
import SearchField from "../../../components/ui/SearchField";
import { fmtMoneda } from "../common";

/* ───────────── Utilidades y estilos ───────────── */

// Plazo del back (AnulacionFacturaVentaService.validarDiasLimite):
// `despensa.anulacion.dias-permitidos`, 15 días por defecto.
const DIAS_PERMITIDOS_ANULACION_VENTA = 15;

function diasDesdeEmision(f) {
  const dia = String(f?.fechaEmision || f?.fechaCreacion || "").slice(0, 10);
  // Se replica el back (AnulacionFacturaVentaService.validarDiasLimite): una
  // fecha ausente/inválida no bloquea la anulación y una fecha futura tampoco
  // (puede venir de un desfase de reloj servidor/cliente). Solo bloquea > 15.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return 0;
  const fecha = new Date(dia + "T00:00:00");
  if (Number.isNaN(fecha.getTime())) return 0;
  return Math.floor((new Date().getTime() - fecha.getTime()) / 86400000);
}

// La anulación automática por descarte agrega el motivo del operador tras
// dos puntos ("Transferencia descartada: obs"): la columna muestra el motivo
// corto y el detalle completo queda en el modal de anulación. Los motivos
// manuales se muestran completos.
function motivoAnulacion(motivo) {
  const m = String(motivo || "").trim();
  if (!m) return "—";
  if (m.startsWith("Transferencia descartada")) return "Transferencia descartada";
  return m;
}

function fmtCantidad(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  // Cantidades con 2 decimales (0.01), igual que numeric(19,2) del back.
  return v.toLocaleString("es-PY", { maximumFractionDigits: 2 });
}

function fmtFechaHora(valor) {
  if (!valor) return "—";
  const s = String(valor);
  // Una fecha sin hora (yyyy-MM-dd) debe interpretarse como LOCAL: `new Date("2026-10-11")`
  // la toma como UTC y en zonas al oeste (p. ej. America/Asuncion) resta un día.
  const soloFecha = /^\d{4}-\d{2}-\d{2}$/.test(s);
  const d = soloFecha ? new Date(`${s}T00:00:00`) : new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  if (soloFecha) {
    return d.toLocaleDateString("es-PY", { day: "2-digit", month: "2-digit", year: "numeric" });
  }
  return d.toLocaleString("es-PY", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const labelClass = "block text-xs text-[var(--text-3)] mb-1";

const fieldClass =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-1)] " +
  "placeholder:text-[var(--text-4)] outline-none transition focus:border-[var(--accent)]/60 focus:ring-2 focus:ring-[var(--accent)]/15 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const iconBtn = "flex h-8 w-8 items-center justify-center rounded-none transition-colors";

const PAGE_SIZE = 10;

const modalShell = "w-full rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl flex flex-col";

const esAnulada = (f) => {
  const raw = String(f?.estado || "").toUpperCase();
  return raw === "ANULADO" || raw === "ANULADA" || raw === "CANCELADA" || f?.activo === false;
};

function useEscape(onCerrar) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar]);
}

/* ───────────── Página ───────────── */

export default function AnulacionVentas() {
  const [anulaciones, setAnulaciones] = useState([]);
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
      // Paginación real (el back espera page/size/sortBy/sortDirection).
      const res = await getAnulacionesVenta({ page, pageSize: PAGE_SIZE, sortDir: "DESC" });
      setAnulaciones(Array.isArray(res.content) ? res.content : []);
      setTotalPages(Math.max(1, res.totalPages ?? 1));
      setTotalElements(Number(res.totalElements ?? res.content?.length ?? 0));
    } catch (err) {
      console.error("Error al cargar anulaciones:", err);
      setError(apiErrorMessage(err) || "No se pudieron cargar las anulaciones.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { cargar(); }, [cargar]);

  // El back no soporta filtros (texto/fecha) en el listado: se refina la página
  // actual (máximo PAGE_SIZE filas).
  const anulacionesFiltradas = useMemo(() => {
    const q = texto.trim().toLowerCase();
    const desdeTs = desde ? new Date(`${desde}T00:00:00`).getTime() : null;
    const hastaTs = hasta ? new Date(`${hasta}T23:59:59.999`).getTime() : null;
    return anulaciones.filter((an) => {
      if (q) {
        const coincide =
          String(an.clienteNombre || "").toLowerCase().includes(q) ||
          String(an.numeroFactura || "").toLowerCase().includes(q);
        if (!coincide) return false;
      }
      const ts = new Date(an.fechaAnulacion).getTime();
      if (Number.isNaN(ts)) return false;
      if (desdeTs != null && ts < desdeTs) return false;
      if (hastaTs != null && ts > hastaTs) return false;
      return true;
    });
  }, [anulaciones, texto, desde, hasta]);

  useEffect(() => { setPage(0); }, [texto, desde, hasta]);

  // Con filtros locales la paginación server-side sigue siendo la fuente del
  // conteo; el filtro solo descarta filas de la página mostrada.
  const hayFiltroLocal = !!(texto.trim() || desde || hasta);
  const anulacionesPagina = anulacionesFiltradas;

  const handleAnulada = (resp, factura) => {
    setShowModal(false);
    setAviso(
      `Factura ${resp?.numeroFactura || factura?.numeroFactura || "—"} anulada · ${fmtMoneda(resp?.totalGeneral ?? factura?.totalGeneral)}`
    );
    cargar();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        backTo="/ventas"
        title="Anulaciones"
        subtitle="Anulá una factura de venta registrada."
        right={
          <button
            type="button"
            onClick={() => { setAviso(null); setShowModal(true); }}
            className="flex items-center gap-2 whitespace-nowrap rounded-none bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-black transition hover:bg-[var(--accent-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
          >
            <Plus className="h-4 w-4" />
            Nueva anulación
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
          placeholder="Buscar por cliente o N° factura"
          ariaLabel="Buscar por cliente o número de factura"
          wrapperClass="relative min-w-[200px] flex-1"
        />
        <div className="w-full sm:w-44">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="anulacion-desde">
            Desde
          </label>
          <input
            id="anulacion-desde"
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="mt-1 w-full rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-1)] outline-none transition-colors focus:border-[var(--accent)]"
          />
        </div>
        <div className="w-full sm:w-44">
          <label className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]" htmlFor="anulacion-hasta">
            Hasta
          </label>
          <input
            id="anulacion-hasta"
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
          <div className="grid grid-cols-6 gap-4 px-4 py-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-4 bg-[var(--bg-hover)] rounded-none animate-pulse" />
            ))}
          </div>
        ) : anulacionesFiltradas.length === 0 ? (
          <div className="space-y-2 px-4 py-14 text-center">
            <Ban className="mx-auto h-10 w-10 text-[var(--text-4)]" />
            {anulaciones.length === 0 ? (
              <>
                <p className="text-sm text-[var(--text-3)]">Aún no hay anulaciones registradas</p>
                <p className="text-xs text-[var(--text-3)]">Empezá con “Nueva anulación”.</p>
              </>
            ) : (
              <>
                <p className="text-sm text-[var(--text-3)]">No se encontraron anulaciones con esos filtros</p>
                <p className="text-xs text-[var(--text-3)]">Probá con otro cliente, N° factura o rango de fechas.</p>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto [color-scheme:dark]">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">N° Factura</th>
                  <th className="px-4 py-3 font-medium">Cliente</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Motivo</th>
                  <th className="px-4 py-3 font-medium w-12" aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {anulacionesPagina.map((an) => (
                  <tr key={an.idAnulacion} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--text-2)]">{fmtFechaHora(an.fechaAnulacion)}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[var(--text-1)]">{an.numeroFactura || "—"}</td>
                    <td className="px-4 py-3 text-[var(--text-2)]">{an.clienteNombre || "Sin Nombre"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-1)]">{fmtMoneda(an.totalGeneral)}</td>
                    <td className="px-4 py-3 text-[var(--text-2)]">{motivoAnulacion(an.motivo)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDetalleSel(an)}
                          title="Ver detalle de la anulación"
                          aria-label="Ver detalle de la anulación"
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

      {!loading && anulacionesFiltradas.length > 0 && (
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
        <NuevaAnulacionModal
          onCerrar={() => setShowModal(false)}
          onAnulada={handleAnulada}
        />
      )}

      {detalleSel && (
        <DetalleAnulacionModal
          anulacion={detalleSel}
          onCerrar={() => setDetalleSel(null)}
        />
      )}
    </div>
  );
}

/* ───────────── Wizard: buscar factura → motivo → anular ───────────── */

function NuevaAnulacionModal({ onCerrar, onAnulada }) {
  const [consulta, setConsulta] = useState("");
  const [facturas, setFacturas] = useState([]);
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [errorFacturas, setErrorFacturas] = useState(null);
  const [facturaSel, setFacturaSel] = useState(null);
  const [motivo, setMotivo] = useState("");
  const [registrando, setRegistrando] = useState(false);
  const [errorOperacion, setErrorOperacion] = useState(null);

  const pasoDetalle = Boolean(facturaSel);

  useEscape(useCallback(() => {
    if (pasoDetalle) {
      setFacturaSel(null);
      setMotivo("");
    } else {
      onCerrar();
    }
  }, [pasoDetalle, onCerrar]));

  // Busca facturas del back: búsqueda libre si hay texto, si no las más recientes.
  useEffect(() => {
    let activo = true;
    const q = consulta.trim();
    setCargandoFacturas(true);
    setErrorFacturas(null);
    (async () => {
      try {
        const res = q.length >= 2
          ? await buscarFacturasVenta(q, { pageSize: 50, sortDir: "DESC" })
          : await getFacturasVenta({ page: 0, pageSize: 50, sortDir: "DESC" });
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
  }, [consulta]);

  const resumen = useMemo(() => {
    const detalles = Array.isArray(facturaSel?.detalles) ? facturaSel.detalles : [];
    if (!detalles.length) return null;
    const porTasa = detalles.reduce((acc, d) => {
      const t = Number(d.tasaIva);
      (acc[t] = acc[t] || []).push(d);
      return acc;
    }, {});
    return [...Object.entries(porTasa)].map(([tasa, lista]) => ({
      tasa: Number(tasa),
      nombres: lista.map((d) => d.nombreProducto || `Producto #${d.idProducto}`),
      cantidad: lista.reduce((s, d) => s + (Number(d.cantidad) || 0), 0),
      total: lista.reduce((s, d) => s + Math.round((Number(d.cantidad) || 0) * (Number(d.precioUnitario) || 0)), 0),
    }));
  }, [facturaSel]);

  const puedeRegistrar = facturaSel && !registrando;

  const handleRegistrar = async () => {
    if (!puedeRegistrar) return;
    // Red de seguridad del plazo: la selección ya bloquea facturas fuera de
    // plazo en la capa 1; esto cubre el borde de que cambie el día con el
    // wizard abierto (el back igualmente rechazaría con 400).
    const dias = diasDesdeEmision(facturaSel);
    if (dias > DIAS_PERMITIDOS_ANULACION_VENTA) {
      setErrorOperacion(
        `Fuera de plazo: la factura fue emitida hace ${dias} días (máximo ${DIAS_PERMITIDOS_ANULACION_VENTA}).`
      );
      return;
    }
    setErrorOperacion(null);
    setRegistrando(true);
    try {
      const resp = await anularFacturaVenta({
        idFacturaVenta: facturaSel.idFacturaVenta,
        motivo: String(motivo || "").trim() || undefined,
      });
      onAnulada(resp, facturaSel);
    } catch (err) {
      console.error("Error al registrar anulación:", err);
      // El mensaje de Axios ("Request failed with status code 400") siempre
      // existe y taparía el detalle de validación del back.
      setErrorOperacion(apiErrorMessage(err) || err?.message);
      setRegistrando(false);
    }
  };

  /* ── Capa 1: buscar / escanear la factura ── */
  const renderBusqueda = () => (
    <div className="space-y-4 p-5">
      <div>
        <SearchField
          id="buscar-factura-anulacion"
          value={consulta}
          onChange={setConsulta}
          placeholder="N° de factura, timbrado o cliente…"
          ariaLabel="Buscar factura a anular por número, timbrado o cliente"
          label="Buscar factura a anular"
          autoFocus
        />
        <p className="mt-1 text-xs text-[var(--text-3)]">
          Escribí al menos 2 caracteres para buscar; vacío muestra las facturas más recientes. Solo se anula la factura completa.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs">
        <p className="text-[var(--text-3)]">
          {cargandoFacturas ? "Buscando…" : `${facturas.length} factura(s) anulables`}
        </p>
      </div>

      {errorFacturas && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {errorFacturas}
        </div>
      )}

      <div className={TABLE_SHELL}>
        <div className="max-h-[45vh] overflow-y-auto [color-scheme:dark] [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--bg-panel)]">
              <tr className={THEAD_ROW}>
                <th className="whitespace-nowrap px-4 py-3 font-medium">N° Factura</th>
                <th className="whitespace-nowrap px-4 py-3 font-medium">Fecha</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {!cargandoFacturas && facturas.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-[var(--text-4)]">
                    No hay facturas anulables con esa búsqueda.
                  </td>
                </tr>
              )}
              {facturas.map((f) => {
                // Plazo: facturas emitidas hace más de 15 días NO son anulables
                // (espejo del 400 del back) — se muestran bloqueadas.
                const dias = diasDesdeEmision(f);
                const fueraDePlazo = dias > DIAS_PERMITIDOS_ANULACION_VENTA;
                return (
                  <tr
                    key={f.idFacturaVenta}
                    role={fueraDePlazo ? undefined : "button"}
                    tabIndex={fueraDePlazo ? -1 : 0}
                    aria-disabled={fueraDePlazo || undefined}
                    onClick={fueraDePlazo ? undefined : () => setFacturaSel(f)}
                    onKeyDown={fueraDePlazo ? undefined : (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFacturaSel(f); } }}
                    className={`${fueraDePlazo ? "cursor-not-allowed opacity-45" : "cursor-pointer"} border-b border-[var(--border)] transition-colors last:border-b-0 focus:outline-none focus-visible:bg-[var(--bg-hover)] ${fueraDePlazo ? "" : "hover:bg-[var(--bg-hover)]"}`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-[var(--text-1)]">
                      <span className="flex flex-col">
                        <span>{f.numeroFactura || "—"}</span>
                        {fueraDePlazo && (
                          <span className="flex items-center gap-1 text-[10px] font-medium text-[var(--state-red)]">
                            <AlertTriangle className="h-3 w-3" aria-hidden />
                            Fuera de plazo ({dias} días)
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--text-2)]">{fmtFechaHora(f.fechaEmision || f.fechaCreacion)}</td>
                    <td className="px-4 py-3 text-[var(--text-2)]">{f.nombreCliente || "Sin Nombre"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-1)]">{fmtMoneda(f.totalGeneral)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  /* ── Capa 2: resumen de la factura + motivo + confirmación ── */
  const renderDetalle = () => (
    <div className="space-y-4 p-5">
      <div className="space-y-3 rounded-none border border-red-500/20 bg-red-500/[0.03] p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
          <Ban className="h-4 w-4 text-[var(--state-red)]" />
          Anulación total de la factura
        </h3>
        {resumen && (
          <div className={TABLE_SHELL}>
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-2 font-medium">Producto</th>
                  <th className="px-4 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {resumen.map((r) => (
                  <tr key={r.tasa} className="border-b border-[var(--border)] last:border-0">
                    <td className="px-4 py-2.5 text-[var(--text-2)]">{r.nombres.join(", ")}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-2)]">{fmtMoneda(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div>
          <label htmlFor="motivo-anulacion" className={labelClass}>
            Motivo (opcional)
          </label>
          <textarea
            id="motivo-anulacion"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ej.: error de carga, cliente devolvió la mercadería…"
            className={`${fieldClass} resize-none`}
          />
        </div>
      </div>

      {errorOperacion && (
        <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
          <AlertTriangle className="h-5 w-5 shrink-0" /> {errorOperacion}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Capa 1: búsqueda de factura */}
      {createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Nueva anulación"
            className={`${modalShell} max-w-4xl max-h-[90vh]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
                  <Ban className="h-4 w-4 text-[var(--text-3)]" />
                  Nueva anulación
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">Buscá la factura de venta a anular.</p>
              </div>
              <button type="button" onClick={onCerrar} aria-label="Cerrar"
                className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">{renderBusqueda()}</div>
          </div>
        </div>,
        document.body
      )}

      {/* Capa 2: confirmación de la anulación */}
      {pasoDetalle && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setFacturaSel(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar anulación"
            className={`${modalShell} max-w-4xl max-h-[90vh]`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
                  <ShieldAlert className="h-4 w-4 text-[var(--state-red)]" />
                  Confirmar anulación
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">
                  Factura <span className="whitespace-nowrap tabular-nums">{facturaSel?.numeroFactura || "—"}</span> · {facturaSel?.nombreCliente || "Sin Nombre"}
                </p>
              </div>
              <button
                  type="button"
                  onClick={() => { setFacturaSel(null); setMotivo(""); setErrorOperacion(null); }}
                  aria-label="Cerrar"
                  className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

            <div className="flex-1 overflow-y-auto">{renderDetalle()}</div>

            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3.5">
              <div className="flex flex-1 items-start gap-2 text-xs">
                <p className="text-[var(--text-3)]">
                  La anulación reintegra al inventario todos los productos de la factura y no se puede deshacer.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setFacturaSel(null); setMotivo(""); setErrorOperacion(null); }}
                  className="flex items-center gap-1 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-3 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
                >
                  Volver
                </button>
                <button
                  type="button"
                  onClick={handleRegistrar}
                  disabled={!puedeRegistrar}
                  className="flex items-center gap-2 rounded-none bg-red-500 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Ban className="h-4 w-4" />
                  {registrando ? "Anulando…" : "Confirmar anulación"}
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

/* ───────────── Detalle de una anulación ───────────── */

function DetalleAnulacionModal({ anulacion, onCerrar }) {
  useEscape(onCerrar);

  const [factura, setFactura] = useState(null);
  const [cargandoFactura, setCargandoFactura] = useState(Boolean(anulacion?.idFacturaVenta));
  const [errorFactura, setErrorFactura] = useState(null);

  useEffect(() => {
    const id = anulacion?.idFacturaVenta;
    if (!id) { setCargandoFactura(false); return; }
    let activo = true;
    setCargandoFactura(true);
    setErrorFactura(null);
    (async () => {
      try {
        const res = await getFacturaVentaById(id);
        if (activo) setFactura(res);
      } catch (err) {
        if (activo) setErrorFactura(apiErrorMessage(err) || "No se pudo cargar la factura.");
      } finally {
        if (activo) setCargandoFactura(false);
      }
    })();
    return () => { activo = false; };
  }, [anulacion?.idFacturaVenta]);

  const detalles = Array.isArray(factura?.detalles) ? factura.detalles : [];
  const numeroFactura = factura?.numeroFactura || anulacion.numeroFactura;
  const cliente = factura?.nombreCliente || anulacion.clienteNombre;
  const timbrado = factura?.numeroTimbrado || anulacion.numeroTimbrado;
  const totalFactura = factura?.totalGeneral ?? anulacion.totalGeneral;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalle de la anulación"
        className={`${modalShell} max-w-3xl max-h-[90vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
            <FileText className="h-4 w-4 text-[var(--state-sky)]" /> Factura anulada{" "}
            <span className="whitespace-nowrap tabular-nums">{numeroFactura || "—"}</span>
            <span className="text-[var(--text-4)]">·</span>
            <span className="font-medium text-[var(--text-2)]">{cliente || "Sin Nombre"}</span>
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Datos de la factura (mismo patrón que VerFacturaModal de compras) */}
          <div className="grid grid-cols-2 gap-4 rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm lg:grid-cols-4">
            <div>
              <p className="text-xs text-[var(--text-3)]">N° timbrado</p>
              <p className="whitespace-nowrap tabular-nums text-[var(--text-1)]">{timbrado || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Fecha de emisión</p>
              <p className="text-[var(--text-1)]">{cargandoFactura ? "…" : fmtFechaHora(factura?.fechaEmision || factura?.fechaCreacion)}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Fecha de anulación</p>
              <p className="text-[var(--text-1)]">{fmtFechaHora(anulacion.fechaAnulacion)}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-3)]">Estado</p>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-none border border-red-500/40 bg-[var(--state-red-dim)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--state-red)]">
                <Ban className="h-3 w-3" /> Anulada
              </span>
            </div>
          </div>

          <div className={TABLE_SHELL}>
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 text-center font-medium">Cant.</th>
                  <th className="px-4 py-3 text-right font-medium">P. unitario</th>
                  <th className="px-4 py-3 text-right font-medium">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {cargandoFactura && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-[var(--text-3)]">Cargando productos…</td>
                  </tr>
                )}
                {!cargandoFactura && errorFactura && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-[var(--state-red)]">{errorFactura}</td>
                  </tr>
                )}
                {!cargandoFactura && !errorFactura && detalles.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-[var(--text-4)]">La factura no tiene productos</td>
                  </tr>
                )}
                {!cargandoFactura && !errorFactura && detalles.map((d, i) => (
                  <tr key={d.idDetalle ?? i} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 text-[var(--text-2)]">{d.nombreProducto || `Producto #${d.idProducto}`}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums text-[var(--text-2)]">{fmtCantidad(d.cantidad)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{fmtMoneda(d.precioUnitario)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-1)]">
                      {fmtMoneda(d.subtotal ?? (Number(d.cantidad) || 0) * (Number(d.precioUnitario) || 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end border-t border-[var(--border)] pt-3">
            <p className="text-sm text-[var(--text-1)]">Total de la factura anulada:{" "}
              <span className="text-lg font-bold tabular-nums text-[var(--state-red)]">{fmtMoneda(totalFactura)}</span>
            </p>
          </div>

          <div className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
            <p className="text-xs text-[var(--text-3)]">Motivo de la anulación</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--text-2)]">
              {anulacion.motivo?.trim() ? anulacion.motivo : "Sin motivo registrado."}
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}