import { useState, useEffect, useMemo, useCallback } from "react";
const nfGsLista = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
import { TABLE_SHELL,THEAD_ROW } from "../../../components/ui/styles";

import PageHeader from "../../../components/ui/PageHeader";
import { Link } from "react-router-dom";
import { ChevronDown, Eye, X, Receipt, Building2, Package, Percent } from "lucide-react";
import { getFacturasCompraCompletas, apiErrorMessage } from "../../../api/facturasCompraApi";
import { getProveedores, getProveedorId, getProveedorNombre } from "../../../api/proveedoresApi";
import { formaPagoLabel, fmtCant, totalLineaCompra, ivaLineaCompra } from "../utils";
import { INPUT_COMPACTO } from "../../../components/ui/styles";

const money = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? `Gs. ${nfGsLista.format(Math.round(v))}` : "—";
};

// El back marca las compras anuladas con estado "ANULADO" (no "CANCELADA").
const esAnulada = (f) => {
  const estado = String(f?.estado || "").toUpperCase();
  return estado === "ANULADO" || estado === "ANULADA"
    || estado === "CANCELADA" || f?.activo === false;
};

const fmtFecha = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("es-PY", { day: "2-digit", month: "2-digit", year: "numeric" });
};

function asuncionYMD(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Asuncion", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return { y: Number(get("year")), m: Number(get("month")), d: Number(get("day")) };
}

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function mesActual() {
  const { y, m, d } = asuncionYMD();
  return { desde: iso(y, m, 1), hasta: iso(y, m, d) };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fmtMes = (ym) => {
  const [y, m] = String(ym).split("-");
  const mi = Number(m) - 1;
  return `${MESES[mi] ?? m} ${y}`;
};

const S = {
  field:
    "w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-2.5 py-1.5 text-sm text-[var(--text-1)] " +
    "placeholder:text-[var(--text-4)] outline-none transition-colors duration-150 focus:border-[var(--accent)]",
  eyebrow: "text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]",
};

const REPORTES = [
  { id: "periodo", label: "Compras por período", icon: Receipt },
  { id: "proveedor", label: "Por proveedor", icon: Building2 },
  { id: "producto", label: "Por producto", icon: Package },
  { id: "iva", label: "Resumen de IVA", icon: Percent },
];

export default function ReportesCompras() {
  const [todas, setTodas] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  const [desde, setDesde] = useState(() => mesActual().desde);
  const [hasta, setHasta] = useState(() => mesActual().hasta);
  const [selProveedores, setSelProveedores] = useState(() => new Set());
  const [selProductos, setSelProductos] = useState(() => new Set());
  const [abiertoProveedores, setAbiertoProveedores] = useState(false);
  const [abiertoProductos, setAbiertoProductos] = useState(false);
  const [reporte, setReporte] = useState("periodo");
  const [agrupFecha, setAgrupFecha] = useState("none");
  const [detalle, setDetalle] = useState(null);

  const proveedoresMap = useMemo(() => {
    const m = {};
    for (const pr of proveedores) {
      const id = getProveedorId(pr) ?? pr.idProveedor;
      if (id != null) m[id] = pr;
    }
    return m;
  }, [proveedores]);

  const nombreProv = useCallback((f) => {
    if (!f) return "—";
    const id = f.idProveedor ?? f.id;
    const fromMap = id != null ? proveedoresMap[id] : null;
    if (fromMap) return getProveedorNombre(fromMap) || f.nombreProveedor || "—";
    return f.nombreProveedor || "—";
  }, [proveedoresMap]);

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

  useEffect(() => {
    let activo = true;
    (async () => {
      setCargando(true);
      setError(null);
      try {
        const res = await getFacturasCompraCompletas();
        if (activo) setTodas(Array.isArray(res) ? res : []);
      } catch (err) {
        if (activo) setError(apiErrorMessage(err) || "Error al cargar facturas");
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => { activo = false; };
  }, []);

  const vigentes = useMemo(() => todas.filter((f) => !esAnulada(f)), [todas]);
  const rangoInvertido = Boolean(desde && hasta && desde > hasta);

  const productosDisponibles = useMemo(() => {
    const set = new Set();
    for (const f of vigentes) {
      for (const d of Array.isArray(f.detalles) ? f.detalles : []) {
        set.add(d.nombreProducto || `Producto #${d.idProducto}`);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [vigentes]);

  const limpiarFiltros = () => {
    const r = mesActual();
    setDesde(r.desde);
    setHasta(r.hasta);
    setSelProveedores(new Set());
    setSelProductos(new Set());
  };

  const toggleProveedor = (id) => {
    setSelProveedores((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleProducto = (nombre) => {
    setSelProductos((prev) => {
      const next = new Set(prev);
      if (next.has(nombre)) next.delete(nombre);
      else next.add(nombre);
      return next;
    });
  };

  const filtradas = useMemo(() => {
    return vigentes.filter((f) => {
      const fe = f.fechaEmision;
      if (fe && desde && String(fe) < String(desde)) return false;
      if (fe && hasta && String(fe) > String(hasta)) return false;
      if (selProveedores.size > 0 && !selProveedores.has(Number(f.idProveedor))) return false;
      if (selProductos.size > 0) {
        const tiene = (Array.isArray(f.detalles) ? f.detalles : []).some(
          (d) => selProductos.has(d.nombreProducto || `Producto #${d.idProducto}`)
        );
        if (!tiene) return false;
      }
      return true;
    });
  }, [vigentes, desde, hasta, selProveedores, selProductos]);

  const kpis = useMemo(() => {
    const montoTotal = filtradas.reduce((s, f) => s + Number(f.totalGeneral || 0), 0);
    const volumen = filtradas.length;
    return { montoTotal, volumen };
  }, [filtradas]);

  const totalUnidades = useMemo(() => {
    return filtradas.reduce((s, f) => {
      const ds = Array.isArray(f.detalles) ? f.detalles : [];
      return s + ds.reduce((a, d) => a + Number(d.cantidad || 0), 0);
    }, 0);
  }, [filtradas]);

  const porProveedor = useMemo(() => {
    const map = new Map();
    for (const f of filtradas) {
      const key = f.idProveedor != null ? String(f.idProveedor) : "?";
      const row = map.get(key) || {
        idProveedor: f.idProveedor,
        nombre: nombreProv(f) || "Sin proveedor",
        cantFacturas: 0,
        cantProductos: 0,
        importe: 0,
      };
      row.cantFacturas += 1;
      row.cantProductos += (Array.isArray(f.detalles) ? f.detalles : []).reduce(
        (s, d) => s + Number(d.cantidad || 0), 0
      );
      row.importe += Number(f.totalGeneral || 0);
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => b.importe - a.importe);
  }, [filtradas, nombreProv]);

  const porProducto = useMemo(() => {
    const map = new Map();
    for (const f of filtradas) {
      for (const d of Array.isArray(f.detalles) ? f.detalles : []) {
        const key = d.idProducto != null ? String(d.idProducto) : String(d.nombreProducto || "");
        const row = map.get(key) || {
          idProducto: d.idProducto,
          nombre: d.nombreProducto || `Producto #${d.idProducto}`,
          cantidad: 0,
          monto: 0,
        };
        row.cantidad += Number(d.cantidad || 0);
        // Se prefiere el total persistido por el back para no desviar 1 Gs.
        const totalLinea = d?.total != null && Number.isFinite(Number(d.total))
          ? Number(d.total)
          : totalLineaCompra(d?.precioUnitario, d?.cantidad, d?.tasaIva);
        row.monto += totalLinea;
        map.set(key, row);
      }
    }
    return [...map.values()].sort((a, b) => b.monto - a.monto);
  }, [filtradas]);

  const montoProductos = useMemo(() => porProducto.reduce((s, r) => s + r.monto, 0), [porProducto]);

  const resumenIva = useMemo(() => {
    let exento = 0, s5 = 0, s10 = 0, ivaE = 0, iva5 = 0, iva10 = 0, ivaT = 0, tot = 0;
    for (const f of filtradas) {
      exento += Number(f.subtotalExento || 0);
      s5 += Number(f.subtotal5 || 0);
      s10 += Number(f.subtotal10 || 0);
      ivaE += Number(f.ivaExento || 0);
      iva5 += Number(f.iva5 || 0);
      iva10 += Number(f.iva10 || 0);
      ivaT += Number(f.ivaTotal || 0);
      tot += Number(f.totalGeneral || 0);
    }
    return { exento, s5, s10, ivaE, iva5, iva10, ivaT, tot, subtotal: exento + s5 + s10 };
  }, [filtradas]);

  const porFecha = useMemo(() => {
    const map = new Map();
    for (const f of filtradas) {
      const base = String(f.fechaEmision || "");
      if (!base) continue;
      const clave = agrupFecha === "dia" ? base.slice(0, 10) : base.slice(0, 7);
      const row = map.get(clave) || { fecha: clave, cant: 0, unidades: 0, importe: 0 };
      row.cant += 1;
      row.unidades += (Array.isArray(f.detalles) ? f.detalles : []).reduce(
        (s, d) => s + Number(d.cantidad || 0), 0
      );
      row.importe += Number(f.totalGeneral || 0);
      map.set(clave, row);
    }
    // Más reciente arriba: los días/meses con actividad más nueva primero.
    return [...map.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [filtradas, agrupFecha]);

  const paramsHeader = useMemo(() => {
    const fechas = desde || hasta
      ? `${fmtFecha(desde) || "inicio"} — ${fmtFecha(hasta) || "hoy"}`
      : "Todo el período";
    const provs = selProveedores.size === 0
      ? "Todos los proveedores"
      : proveedores.filter((p) => selProveedores.has(Number(p.id ?? p.idProveedor))).map((p) => p.nombre).join(", ") || "—";
    const prods = selProductos.size === 0
      ? "Todos los productos"
      : `${[...selProductos].slice(0, 3).join(", ")}${selProductos.size > 3 ? ` (+${selProductos.size - 3} más)` : ""}`;
    return { fechas, provs, prods };
  }, [desde, hasta, proveedores, selProveedores, selProductos]);

  useEffect(() => {
    const cerrar = () => { setAbiertoProveedores(false); setAbiertoProductos(false); };
    window.addEventListener("click", cerrar);
    return () => window.removeEventListener("click", cerrar);
  }, []);

  const th = "px-4 py-3 font-medium whitespace-nowrap";
  const thR = "px-4 py-3 font-medium text-right whitespace-nowrap";

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 space-y-6">
      <PageHeader
        backTo="/compras"
        title="Reportes de compras"
        subtitle="Consulta de compras por período, proveedor y producto"
      />

      {/* Filtros */}
      <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className={S.eyebrow} htmlFor="desde">Desde</label>
            <input id="desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={`${INPUT_COMPACTO} mt-1`} />
          </div>
          <div>
            <label className={S.eyebrow} htmlFor="hasta">Hasta</label>
            <input id="hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={`${INPUT_COMPACTO} mt-1`} />
          </div>
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <label className={S.eyebrow} htmlFor="proveedores">Proveedor</label>
            <button
              type="button"
              id="proveedores"
              onClick={() => setAbiertoProveedores((v) => !v)}
              className={`${INPUT_COMPACTO} mt-1 flex items-center justify-between gap-2 text-left cursor-pointer`}
            >
              <span className="truncate">
                {selProveedores.size === 0
                  ? "Todos los proveedores"
                  : proveedores.filter((p) => selProveedores.has(Number(p.id ?? p.idProveedor))).map((p) => p.nombre).join(", ") || "—"}
              </span>
              <ChevronDown size={14} className="shrink-0 text-[var(--text-3)]" />
            </button>
            {abiertoProveedores && (
              <div className="absolute z-20 mt-1 w-full max-h-52 overflow-y-auto bg-[var(--bg-panel)] border border-[var(--border)] rounded-none p-1.5 space-y-0.5 shadow-xl">
                <label className="flex items-center gap-2 px-2 py-1.5 rounded-none text-sm text-[var(--text-1)] hover:bg-[var(--bg-subtle)] cursor-pointer">
                  <input type="checkbox" checked={selProveedores.size === 0} onChange={() => setSelProveedores(new Set())} />
                  Todos los proveedores
                </label>
                {proveedores.map((p) => {
                  const id = Number(p.id ?? p.idProveedor);
                  return (
                    <label key={id} className="flex items-center gap-2 px-2 py-1.5 rounded-none text-sm text-[var(--text-1)] hover:bg-[var(--bg-subtle)] cursor-pointer">
                      <input type="checkbox" checked={selProveedores.has(id)} onChange={() => toggleProveedor(id)} />
                      {p.nombre}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <label className={S.eyebrow} htmlFor="productos">Producto</label>
            <button
              type="button"
              id="productos"
              onClick={() => setAbiertoProductos((v) => !v)}
              className={`${INPUT_COMPACTO} mt-1 flex items-center justify-between gap-2 text-left cursor-pointer`}
            >
              <span className="truncate">
                {selProductos.size === 0
                  ? "Todos los productos"
                  : `${[...selProductos].slice(0, 3).join(", ")}${selProductos.size > 3 ? ` (+${selProductos.size - 3})` : ""}`}
              </span>
              <ChevronDown size={14} className="shrink-0 text-[var(--text-3)]" />
            </button>
            {abiertoProductos && (
              <div className="absolute z-20 mt-1 w-full max-h-52 overflow-y-auto bg-[var(--bg-panel)] border border-[var(--border)] rounded-none p-1.5 space-y-0.5 shadow-xl">
                <label className="flex items-center gap-2 px-2 py-1.5 rounded-none text-sm text-[var(--text-1)] hover:bg-[var(--bg-subtle)] cursor-pointer">
                  <input type="checkbox" checked={selProductos.size === 0} onChange={() => setSelProductos(new Set())} />
                  Todos los productos
                </label>
                {productosDisponibles.map((nombre) => (
                  <label key={nombre} className="flex items-center gap-2 px-2 py-1.5 rounded-none text-sm text-[var(--text-1)] hover:bg-[var(--bg-subtle)] cursor-pointer">
                    <input type="checkbox" checked={selProductos.has(nombre)} onChange={() => toggleProducto(nombre)} />
                    {nombre}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-[var(--text-3)]">
            {filtradas.length} compra{filtradas.length !== 1 ? "s" : ""} según los filtros seleccionados
          </p>
          <button
            type="button"
            onClick={limpiarFiltros}
            title="Limpiar los filtros y realizar una nueva consulta"
            className="px-3 py-1.5 rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-2)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)] transition-colors"
          >
            Limpiar filtros
          </button>
        </div>
      </div>

      {rangoInvertido && (
        <div className="rounded-none border border-amber-500/30 bg-[var(--state-amber-dim)] text-[var(--state-amber)] text-sm px-4 py-3">
          La fecha “Desde” es posterior a “Hasta”: el reporte no muestra compras. Corregí el rango para ver resultados.
        </div>
      )}

      {error && (
        <div className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] text-[var(--state-red)] text-sm px-4 py-3">{error}</div>
      )}

      {/* Encabezado del reporte: nombre + rango + parámetros usados */}
      <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-4 py-3 text-xs text-[var(--text-2)] flex flex-col sm:flex-row gap-1.5 sm:gap-6">
        <span>
          <span className="font-medium text-[var(--text-2)]">Reporte:</span> {REPORTES.find((r) => r.id === reporte)?.label}
        </span>
        <span>
          <span className="font-medium text-[var(--text-2)]">Rango:</span> {paramsHeader.fechas}
        </span>
        <span className="truncate">
          <span className="font-medium text-[var(--text-2)]">Proveedores:</span> {paramsHeader.provs}
        </span>
        <span className="truncate">
          <span className="font-medium text-[var(--text-2)]">Productos:</span> {paramsHeader.prods}
        </span>
      </div>

      {/* Catálogo de reportes */}
      <div className="flex flex-wrap gap-2">
        {REPORTES.map((r) => {
          const Icon = r.icon;
          const activo = reporte === r.id;
          return (
            <button
              key={r.id}
              type="button"
              disabled={r.disabled}
              onClick={() => setReporte(r.id)}
              title={r.motivo}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-none text-sm font-medium border transition-colors ${
                r.disabled
                  ? "text-[var(--text-4)] border-[var(--border)] cursor-not-allowed"
                  : activo
                    ? "bg-[var(--accent)]/15 border-[var(--accent)]/40 text-[var(--accent-text)]"
                    : "text-[var(--text-2)] border-[var(--border)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]"
              }`}
            >
              <Icon size={16} aria-hidden />
              {r.label}
              {r.disabled && <span className="text-[10px] font-normal">(requiere pagos)</span>}
            </button>
          );
        })}
      </div>

      {/* Contenido del reporte */}
      {cargando ? (
        <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none p-4 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-8 bg-[var(--bg-hover)] rounded-none animate-pulse w-full" />
          ))}
        </div>
      ) : reporte === "periodo" ? (
        <ReportePeriodo
          desde={desde}
          hasta={hasta}
          agrupFecha={agrupFecha}
          setAgrupFecha={setAgrupFecha}
          filtradas={filtradas}
          porFecha={porFecha}
          kpis={kpis}
          totalUnidades={totalUnidades}
          onVer={(f) => setDetalle(f)}
          th={th}
          thR={thR}
          nombreProv={nombreProv}
        />
      ) : reporte === "proveedor" ? (
        <div className={TABLE_SHELL}>
          <div className="px-4 py-3 border-b border-[var(--border)]">
            <h2 className="text-sm font-semibold text-[var(--text-1)]">Compras por proveedor</h2>
            <p className="text-xs text-[var(--text-3)]">Totales por proveedor en el rango seleccionado</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className={th}>Proveedor</th>
                  <th className={thR}>Cant. Facturas</th>
                  <th className={thR}>Unidades</th>
                  <th className={thR}>Importe Total</th>
                </tr>
              </thead>
              <tbody>
                {porProveedor.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-[var(--text-4)]">No hay compras en el rango seleccionado.</td></tr>
                )}
                {porProveedor.map((r) => (
                  <tr key={r.idProveedor ?? r.nombre} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 text-[var(--text-1)]">{r.nombre}</td>
                    <td className="px-4 py-3 text-[var(--text-2)] text-right tabular-nums">{r.cantFacturas}</td>
                    <td className="px-4 py-3 text-[var(--text-2)] text-right tabular-nums">{fmtCant(r.cantProductos)}</td>
                    <td className="px-4 py-3 text-[var(--text-1)] font-medium text-right tabular-nums">{money(r.importe)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--border)] bg-[var(--bg-subtle)]">
                  <td className="px-4 py-3 font-semibold text-[var(--text-1)]">Totales</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--text-1)] tabular-nums">{kpis.volumen}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--text-1)] tabular-nums">{fmtCant(totalUnidades)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--accent-text)] tabular-nums">{money(kpis.montoTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : reporte === "producto" ? (
        <div className={TABLE_SHELL}>
          <div className="px-4 py-3 border-b border-[var(--border)]">
            <h2 className="text-sm font-semibold text-[var(--text-1)]">Compras por producto</h2>
            <p className="text-xs text-[var(--text-3)]">Cantidades y montos comprados en el rango seleccionado</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className={th}>Producto</th>
                  <th className={thR}>Cantidad</th>
                  <th className={thR}>Monto Comprado</th>
                </tr>
              </thead>
              <tbody>
                {porProducto.length === 0 && (
                  <tr><td colSpan={3} className="px-4 py-8 text-center text-[var(--text-4)]">No hay productos en el rango seleccionado.</td></tr>
                )}
                {porProducto.map((r) => (
                  <tr key={r.idProducto ?? r.nombre} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 text-[var(--text-1)]">{r.nombre}</td>
                    <td className="px-4 py-3 text-[var(--text-2)] text-right tabular-nums">{fmtCant(r.cantidad)}</td>
                    <td className="px-4 py-3 text-[var(--text-1)] font-medium text-right tabular-nums">{money(r.monto)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--border)] bg-[var(--bg-subtle)]">
                  <td className="px-4 py-3 font-semibold text-[var(--text-1)]">Totales</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--text-1)] tabular-nums">{fmtCant(totalUnidades)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--accent-text)] tabular-nums">{money(montoProductos)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : reporte === "iva" ? (
        <div className={TABLE_SHELL}>
          <div className="px-4 py-3 border-b border-[var(--border)]">
            <h2 className="text-sm font-semibold text-[var(--text-1)]">Resumen de impuestos (IVA)</h2>
            <p className="text-xs text-[var(--text-3)]">Desglose del IVA de las compras en el rango seleccionado</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className={th}>Concepto</th>
                  <th className={thR}>Base Imponible</th>
                  <th className={thR}>IVA</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.length === 0 && (
                  <tr><td colSpan={3} className="px-4 py-8 text-center text-[var(--text-4)]">No hay compras en el rango seleccionado.</td></tr>
                )}
                {filtradas.length > 0 && (
                  <>
                    <tr className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3 text-[var(--text-2)]">Exentas</td>
                      <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">{money(resumenIva.exento)}</td>
                      <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">{money(resumenIva.ivaE)}</td>
                    </tr>
                    <tr className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3 text-[var(--text-2)]">IVA 5%</td>
                      <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">{money(resumenIva.s5)}</td>
                      <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">{money(resumenIva.iva5)}</td>
                    </tr>
                    <tr className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3 text-[var(--text-2)]">IVA 10%</td>
                      <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">{money(resumenIva.s10)}</td>
                      <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">{money(resumenIva.iva10)}</td>
                    </tr>
                    <tr className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3 text-[var(--text-2)]">Subtotal general</td>
                      <td className="px-4 py-3 text-right text-[var(--text-1)] tabular-nums">{money(resumenIva.subtotal)}</td>
                      <td className="px-4 py-3 text-right text-[var(--text-2)] tabular-nums">—</td>
                    </tr>
                  </>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--border)] bg-[var(--bg-subtle)]">
                  <td className="px-4 py-3 font-semibold text-[var(--text-1)]">Total IVA</td>
                  <td className="px-4 py-3" />
                  <td className="px-4 py-3 text-right font-semibold text-[var(--state-amber)] tabular-nums">{money(resumenIva.ivaT)}</td>
                </tr>
                <tr className="bg-[var(--bg-subtle)]">
                  <td className="px-4 py-3 font-semibold text-[var(--text-1)]">Total Compras</td>
                  <td className="px-4 py-3" />
                  <td className="px-4 py-3 text-right font-semibold text-[var(--accent-text)] tabular-nums">{money(resumenIva.tot)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : null}

      {detalle && (
        <DetalleCompra factura={detalle} onClose={() => setDetalle(null)} nombreProv={nombreProv} />
      )}
    </div>
  );
}

function ReportePeriodo({ agrupFecha, setAgrupFecha, filtradas, porFecha, kpis, totalUnidades, onVer, th, thR, nombreProv }) {
  const agrupado = agrupFecha !== "none";

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <KpiCard label="Total de Compras" value={String(kpis.volumen)} accent="var(--accent)" />
        <KpiCard label="Importe Total Comprado" value={money(kpis.montoTotal)} accent="var(--state-sky)" />
      </div>

      <div className={TABLE_SHELL}>
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-1)]">
              {agrupado ? "Compras agrupadas por fecha" : "Listado de Compras"}
            </h2>
            <p className="text-xs text-[var(--text-3)]">
              {filtradas.length} compra{filtradas.length !== 1 ? "s" : ""} según los filtros seleccionados
            </p>
          </div>
          <div className="w-full sm:w-52">
            <label className={S.eyebrow} htmlFor="agrup-fecha">Agrupar por fecha</label>
            <select
              id="agrup-fecha"
              value={agrupFecha}
              onChange={(e) => setAgrupFecha(e.target.value)}
              className={`${INPUT_COMPACTO} mt-1`}
            >
              <option value="none">Sin agrupar</option>
              <option value="dia">Día</option>
              <option value="mes">Mes</option>
            </select>
          </div>
        </div>

        {agrupado ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className={th}>{agrupFecha === "dia" ? "Fecha" : "Mes"}</th>
                  <th className={thR}>Cant. Facturas</th>
                  <th className={thR}>Unidades</th>
                  <th className={thR}>Importe Total</th>
                </tr>
              </thead>
              <tbody>
                {porFecha.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-[var(--text-4)]">No hay compras en el rango seleccionado.</td></tr>
                )}
                {porFecha.map((r) => (
                  <tr key={r.fecha} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 text-[var(--text-1)] whitespace-nowrap">
                      {agrupFecha === "dia" ? fmtFecha(r.fecha) : fmtMes(r.fecha)}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-2)] text-right tabular-nums">{r.cant}</td>
                    <td className="px-4 py-3 text-[var(--text-2)] text-right tabular-nums">{fmtCant(r.unidades)}</td>
                    <td className="px-4 py-3 text-[var(--text-1)] font-medium text-right tabular-nums">{money(r.importe)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--border)] bg-[var(--bg-subtle)]">
                  <td className="px-4 py-3 font-semibold text-[var(--text-1)]">Totales</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--text-1)] tabular-nums">{kpis.volumen}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--text-1)] tabular-nums">{fmtCant(totalUnidades)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--accent-text)] tabular-nums">{money(kpis.montoTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className={th}>Fecha</th>
                  <th className={th}>N° Factura</th>
                  <th className={th}>Proveedor</th>
                  <th className={thR}>Unidades</th>
                  <th className={thR}>Importe Total</th>
                  <th className={`${th} w-12`} aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {filtradas.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[var(--text-4)]">
                      No se encontraron compras que coincidan con los filtros seleccionados.
                    </td>
                  </tr>
                )}
                {filtradas.map((f) => (
                  <tr key={f.idFactura} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 text-[var(--text-1)] whitespace-nowrap">{fmtFecha(f.fechaEmision)}</td>
                    <td className="px-4 py-3 text-[var(--text-2)] whitespace-nowrap">{f.numeroFactura || "—"}</td>
                    <td className="px-4 py-3 text-[var(--text-1)]">{nombreProv(f)}</td>
                    <td className="px-4 py-3 text-[var(--text-2)] text-right whitespace-nowrap">
                      {Number.isFinite(Number(f.cantidadProductos)) ? Number(f.cantidadProductos) : "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-1)] font-medium text-right whitespace-nowrap">{money(f.totalGeneral)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onVer(f)}
                        title="Ver detalle de la compra"
                        aria-label="Ver detalle de la compra"
                        className="p-1.5 rounded-none text-[var(--text-3)] hover:text-[var(--accent-text)] hover:bg-[var(--accent)]/10 transition-colors"
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--border)] bg-[var(--bg-subtle)]">
                  <td colSpan={3} className="px-4 py-3 font-semibold text-[var(--text-1)]">Totales</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--text-1)] tabular-nums">{fmtCant(totalUnidades)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--accent-text)] tabular-nums">{money(kpis.montoTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// Piezas del detalle (mismas que ListaFacturas, declaradas fuera del render).
function DetalleDato({ titulo, children }) {
  return (
    <div>
      <dt className="text-xs text-[var(--text-3)]">{titulo}</dt>
      <dd className="mt-1 text-sm font-medium text-[var(--text-1)]">{children}</dd>
    </div>
  );
}

function DetalleTasaBadge({ tasa }) {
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

const formaPagoBadgeDetalle = (c) => {
  const label = formaPagoLabel(c);
  const cls = c === "CONTADO"
    ? "bg-[var(--state-emerald-dim)] text-[var(--state-emerald)]"
    : c === "TRANSFERENCIA"
      ? "bg-[var(--state-sky-dim)] text-[var(--state-sky)]"
      : c === "CREDITO"
        ? "bg-[var(--state-amber-dim)] text-[var(--state-amber)]"
        : "bg-[var(--bg-hover)] text-[var(--text-2)]";
  return <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${cls}`}>{label}</span>;
};

// Detalle de una factura en el reporte: MISMO diseño que el detalle del
// historial de compras (ListaFacturas.DetalleFactura) — diálogo con scroll
// interno, tabla con tasa/IVA por línea y pie con liquidación de IVA.
function DetalleCompra({ factura, onClose, nombreProv }) {
  const detalles = Array.isArray(factura.detalles) ? factura.detalles : [];

  // Se prefiere el valor persistido por el back; fórmula espejo solo de respaldo.
  const ivaLinea = (d) => {
    const iva = Number(d?.iva);
    if (d?.iva != null && Number.isFinite(iva)) return iva;
    return ivaLineaCompra(d?.precioUnitario, d?.cantidad, d?.tasaIva);
  };
  const totalLinea = (d) =>
    d?.total != null && Number.isFinite(Number(d.total))
      ? Number(d.total)
      : totalLineaCompra(d?.precioUnitario, d?.cantidad, d?.tasaIva);
  const totalFactura = (f) => {
    const total = Number(f?.totalGeneral);
    if (f?.totalGeneral != null && Number.isFinite(total)) return total;
    return detalles.reduce((s, d) => s + totalLinea(d), 0);
  };
  const desglose = detalles.reduce(
    (acc, d) => {
      const t = Number(d.tasaIva) || 0;
      (acc[t] || (acc[t] = { subtotal: 0, iva: 0 })).subtotal += totalLinea(d) - ivaLinea(d);
      if (t > 0) acc[t].iva += ivaLinea(d);
      return acc;
    },
    { 5: { subtotal: 0, iva: 0 }, 10: { subtotal: 0, iva: 0 }, 0: { subtotal: 0, iva: 0 } },
  );
  const iva5 = factura.iva5 != null && Number.isFinite(Number(factura.iva5)) ? Number(factura.iva5) : desglose[5].iva;
  const iva10 = factura.iva10 != null && Number.isFinite(Number(factura.iva10)) ? Number(factura.iva10) : desglose[10].iva;
  const ivaTotal = factura.ivaTotal != null && Number.isFinite(Number(factura.ivaTotal)) ? Number(factura.ivaTotal) : iva5 + iva10;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalle de factura"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl"
      >
        {/* Cabecera */}
        <header className="flex items-start justify-between gap-4 px-6 pt-6">
          <h2 className="text-lg font-semibold text-[var(--text-1)]">
            Factura {factura.numeroFactura || "—"}
          </h2>
          <div className="flex items-center gap-3">
            <p className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 text-sm font-medium text-[var(--text-2)]">{nombreProv(factura) || "Proveedor desconocido"}</p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="-mr-2 -mt-1 rounded-none p-2 text-[var(--text-3)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]"
            >
              <X size={20} />
            </button>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-4 px-6 py-5 sm:grid-cols-3">
          <DetalleDato titulo="Fecha de emisión">{fmtFecha(factura.fechaEmision)}</DetalleDato>
          <DetalleDato titulo="N° de timbrado">{factura.numeroTimbrado || "—"}</DetalleDato>
          <DetalleDato titulo="Forma de pago">{formaPagoBadgeDetalle(factura.condicionPago)}</DetalleDato>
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
                  <th scope="col" className="sticky top-0 z-10 bg-[var(--bg-panel)] border-b border-[var(--border)] px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]">Producto</th>
                  <th scope="col" className="sticky top-0 z-10 bg-[var(--bg-panel)] border-b border-[var(--border)] px-4 py-3 text-right text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]">Cant.</th>
                  <th scope="col" className="sticky top-0 z-10 bg-[var(--bg-panel)] border-b border-[var(--border)] px-4 py-3 text-right text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]">Costo unit.</th>
                  <th scope="col" className="sticky top-0 z-10 bg-[var(--bg-panel)] border-b border-[var(--border)] px-4 py-3 text-center text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]">Tasa</th>
                  <th scope="col" className="sticky top-0 z-10 bg-[var(--bg-panel)] border-b border-[var(--border)] px-4 py-3 text-right text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]">IVA</th>
                  <th scope="col" className="sticky top-0 z-10 bg-[var(--bg-panel)] border-b border-[var(--border)] px-4 py-3 text-right text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-text)]">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {detalles.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-[var(--text-4)]">Sin productos.</td></tr>
                )}
                {detalles.map((d) => (
                  <tr key={d.idDetalle ?? `${d.idProducto}-${d.nombreProducto}`} className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]">
                    <td className="px-4 py-3 font-medium text-[var(--text-1)]">{d.nombreProducto || `Producto #${d.idProducto}`}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{fmtCant(d.cantidad)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">{money(d.precioUnitario)}</td>
                    <td className="px-4 py-3 text-center">
                      <DetalleTasaBadge tasa={Number(d.tasaIva)} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[var(--text-2)]">
                      {Number(d.tasaIva) ? money(ivaLinea(d)) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-[var(--text-1)]">
                      {money(totalLinea(d))}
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
                  <span className="text-[var(--text-3)]">5%: </span>{money(iva5)}
                </span>
              )}
              {iva10 > 0 && (
                <span className="text-[var(--text-2)]">
                  <span className="text-[var(--text-3)]">10%: </span>{money(iva10)}
                </span>
              )}
              <span className="text-[var(--text-2)] font-semibold">
                <span className="text-[var(--text-3)]">Total IVA: </span>{money(ivaTotal)}
              </span>
            </div>

            <div className="shrink-0 text-right">
              <p className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Total factura</p>
              <p className="text-xl font-semibold tabular-nums text-[var(--accent-text)]">{money(totalFactura(factura))}</p>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

function KpiCard({ label, value, accent }) {
  return (
    <div className="bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none p-4 space-y-2">
      <p className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">{label}</p>
      <p className="text-xl font-semibold text-[var(--text-1)] truncate" style={{ color: accent }}>{value}</p>
    </div>
  );
}
