import React, { useState, useEffect, useCallback, useRef } from "react";
import SearchField from "../../../components/ui/SearchField";
import { THEAD_ROW } from "../../../components/ui/styles";
import { Truck, Search, Barcode, Trash2, ShoppingCart, Check, Calendar, FileText, Plus, Settings2, X } from "lucide-react";
import { getProductos, getProductoByCodigo, getPrecioCompraVigente } from "../../../api/productosApi";
import { getProveedores, getProveedorId, getProveedorNombre } from "../../../api/proveedoresApi";
import { crearFacturaCompra, getTimbradosProveedor } from "../../../api/facturasCompraApi";
import { apiErrorMessage } from "../../../api/errors";
import TimbradosModal from "./TimbradosModal";
import ResumenCompraExito from "../ResumenCompraExito";
import { money, hoyAsuncion, formatoFactura, esPesable, ivaLineaCompra, totalLineaCompra, CANTIDAD_MINIMA_KG, estadoTimbrado, etiquetaTimbrado, FORMAS_PAGO_COMPRA, S } from "../utils";
import CantidadInput from "../../../components/ui/CantidadInput";

// Desglose de IVA de la factura guardada. Se prefieren los totales que devuelve
// el back (suma exacta por línea); la fórmula espejo queda solo como respaldo.
function desgloseFactura(f) {
  const factura = f?.data ?? f;
  const detalles = factura?.detalles || [];
  const porTasa = (tasa) => detalles.filter((d) => Number(d.tasaIva) === tasa);
  const ivaDe = (d) => (d?.iva != null && Number.isFinite(Number(d.iva))
    ? Number(d.iva)
    : ivaLineaCompra(d?.precioUnitario, d?.cantidad, d?.tasaIva));
  const totalDe = (d) => (d?.total != null && Number.isFinite(Number(d.total))
    ? Number(d.total)
    : totalLineaCompra(d?.precioUnitario, d?.cantidad, d?.tasaIva));
  const baseDe = (d) => (d?.baseImponible != null && Number.isFinite(Number(d.baseImponible))
    ? Number(d.baseImponible)
    : totalDe(d) - ivaDe(d));
  const suma = (arr, fn) => arr.reduce((s, d) => s + fn(d), 0);

  const iva10 = suma(porTasa(10), ivaDe);
  const iva5 = suma(porTasa(5), ivaDe);
  const total10 = suma(porTasa(10), totalDe);
  const total5 = suma(porTasa(5), totalDe);
  const totalExento = suma(porTasa(0), totalDe);
  const respaldo = {
    subtotal10: suma(porTasa(10), baseDe),
    subtotal5: suma(porTasa(5), baseDe),
    subtotalExento: totalExento,
    iva10,
    iva5,
    ivaExento: 0,
    ivaTotal: iva10 + iva5,
    total: total10 + total5 + totalExento,
  };
  const delBack = (campo, respaldoCampo) => {
    const valor = factura?.[campo];
    return valor != null && Number.isFinite(Number(valor)) ? Number(valor) : respaldoCampo;
  };
  return {
    subtotal10: delBack("subtotal10", respaldo.subtotal10),
    subtotal5: delBack("subtotal5", respaldo.subtotal5),
    subtotalExento: delBack("subtotalExento", respaldo.subtotalExento),
    iva10: delBack("iva10", respaldo.iva10),
    iva5: delBack("iva5", respaldo.iva5),
    ivaExento: delBack("ivaExento", respaldo.ivaExento),
    ivaTotal: delBack("ivaTotal", respaldo.ivaTotal),
    total: delBack("totalGeneral", respaldo.total),
  };
}

export default function CompraEspontanea({ onVolver }) {
  const [proveedores, setProveedores] = useState([]);
  const [proveedorSearch, setProveedorSearch] = useState("");
  const [proveedorSel, setProveedorSel] = useState(null);
  const [showProveedores, setShowProveedores] = useState(false);

  const [timbrados, setTimbrados] = useState([]);
  const [timbradoId, setTimbradoId] = useState("");
  const [cargandoTimbrados, setCargandoTimbrados] = useState(false);
  const [showTimbradosModal, setShowTimbradosModal] = useState(false);
  const [refrescoTimbrados, setRefrescoTimbrados] = useState(0);
  const [numeroComprobante, setNumeroComprobante] = useState("");
  const [formaPago, setFormaPago] = useState("CONTADO");
  const [fechaEmision, setFechaEmision] = useState(() => hoyAsuncion());

  const [productos, setProductos] = useState([]);
  const [prodSearch, setProdSearch] = useState("");
  const [showProductos, setShowProductos] = useState(false);

  const [lineas, setLineas] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const [errores, setErrores] = useState({}); // errores de validación pegados a cada campo
  const [exito, setExito] = useState(null);

  const provRef = useRef(null);
  const prodRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (provRef.current && !provRef.current.contains(e.target)) setShowProveedores(false);
      if (prodRef.current && !prodRef.current.contains(e.target)) setShowProductos(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (!showProveedores) return;
    const t = setTimeout(async () => {
      try {
        const res = await getProveedores({ search: proveedorSearch || undefined, pageSize: 20 });
        setProveedores((res?.content || []).filter((p) => p.activo !== false));
      } catch { setProveedores([]); }
    }, proveedorSearch.length > 0 ? 300 : 0);
    return () => clearTimeout(t);
  }, [proveedorSearch, showProveedores]);

  useEffect(() => {
    const id = proveedorSel ? getProveedorId(proveedorSel) : null;
    setTimbrados([]);
    setTimbradoId("");
    if (id == null) return;
    let activo = true;
    setCargandoTimbrados(true);
    getTimbradosProveedor(id)
      .then((res) => {
        if (!activo) return;
        const lista = res?.content || [];
        setTimbrados(lista);
        const vigente = lista.find((t) => estadoTimbrado(t, fechaEmision).tipo === "vigente");
        setTimbradoId(vigente ? String(vigente.idTimbrado) : "");
      })
      .catch(() => { if (activo) setTimbrados([]); })
      .finally(() => { if (activo) setCargandoTimbrados(false); });
    return () => { activo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fechaEmision sólo elige el timbrado vigente; no re-consultar al cambiarla (evita pisar la selección manual)
  }, [proveedorSel, refrescoTimbrados]);

  useEffect(() => {
    if (!showProductos) return;
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        // signal: cancela la búsqueda anterior mientras se escribe (sin carreras).
        const res = await getProductos({ search: prodSearch || undefined, pageSize: 20, signal: ac.signal });
        const content = (res?.content || []).map((p) => ({ ...p, precioCompra: Number(p.precioCompra) }));
        const conCosto = await Promise.all(
          content.map(async (p) => {
            if (p.precioCompra > 0) return p;
            const costo = await getPrecioCompraVigente(p.id);
            return { ...p, precioCompra: costo };
          })
        );
        setProductos(conCosto);
      } catch (err) {
        if (err?.code === "ERR_CANCELED" || err?.name === "CanceledError") return;
        setProductos([]);
      }
    }, prodSearch.length > 0 ? 300 : 0);
    return () => { ac.abort(); clearTimeout(t); }
  }, [prodSearch, showProductos]);

  const agregarLinea = useCallback(async (prod) => {
    const existente = lineas.find((l) => l.producto.id === prod.id);
    if (existente) {
      setLineas((prev) =>
        prev.map((l) =>
          l.producto.id === prod.id ? { ...l, cantidad: l.cantidad + (esPesable(prod) ? CANTIDAD_MINIMA_KG : 1) } : l
        )
      );
    } else {
      let costo = Number(prod.precioCompra);
      if (!(costo > 0)) costo = await getPrecioCompraVigente(prod.id);
      setErrores((er) => ({ ...er, productos: null }));
      setLineas((prev) => [...prev, {
        producto: prod,
        cantidad: esPesable(prod) ? 1.0 : 1,
        precioUnitario: costo > 0 ? costo : 0,
      }]);
    }
    setProdSearch("");
    setShowProductos(false);
  }, [lineas]);

  const buscarPorCodigo = useCallback(async (codigo) => {
    if (!codigo.trim()) return;
    const prod = await getProductoByCodigo(codigo.trim()).catch(() => null);
    if (prod) { agregarLinea(prod); setProdSearch(""); return; }
    setProdSearch(codigo);
  }, [agregarLinea]);

  const eliminarLinea = (id) => setLineas((prev) => prev.filter((l) => l.producto.id !== id));

  const actualizarCantidad = (id, val) => {
    const texto = String(val ?? "").trim();
    setLineas((prev) => prev.map((l) => {
      if (l.producto.id !== id) return l;
      // Campo vacío: se conserva vacío (el submit lo rechaza) en vez de
      // “clampear” silenciosamente a la cantidad mínima.
      if (texto === "") return { ...l, cantidad: "" };
      const n = Number(texto.replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) return l;
      return { ...l, cantidad: esPesable(l.producto) ? Math.round(n * 100) / 100 : Math.floor(n) };
    }));
  };

  const actualizarPrecio = (id, val) => {
    const n = Math.round(parseFloat(String(val).replace(",", ".")));
    if (!Number.isFinite(n) || n < 0) return;
    setLineas((prev) => prev.map((l) => (l.producto.id === id ? { ...l, precioUnitario: n } : l)));
  };

  const subtotalLinea = (l) => totalLineaCompra(l.precioUnitario, l.cantidad, l.producto.iva ?? 10);
  const total = lineas.reduce((sum, l) => sum + subtotalLinea(l), 0);

  const timbradoSel = timbrados.find((t) => String(t.idTimbrado) === String(timbradoId)) || null;
  const estadoTimbradoSel = timbradoSel ? estadoTimbrado(timbradoSel, fechaEmision) : null;
  const timbradoBloqueado = estadoTimbradoSel && estadoTimbradoSel.tipo !== "vigente";

  // Desglose de IVA (misma fórmula que el backend: precio CON IVA -> base + IVA)
  const ivaLinea = (l) => ivaLineaCompra(l.precioUnitario, l.cantidad, l.producto.iva ?? 10);
  const tasasLineas = (tasa) => lineas.filter((l) => Number(l.producto.iva ?? 10) === tasa);
  const iva5 = tasasLineas(5).reduce((s, l) => s + ivaLinea(l), 0);
  const iva10 = tasasLineas(10).reduce((s, l) => s + ivaLinea(l), 0);
  // Las líneas exentas (tasa 0) no aportan IVA: ivaLinea devuelve 0 para ellas.
  const totalIva = iva5 + iva10;

  const handleSubmit = async () => {
    // Errores pegados a cada campo (como en Nuevo proveedor) + foco al primero.
    const e = {};
    if (!proveedorSel) e.proveedor = "Seleccioná un proveedor";
    if (!timbradoId) e.timbrado = "Seleccioná el timbrado del proveedor";
    if (timbradoBloqueado) e.timbrado = estadoTimbradoSel.msg;
    if (!numeroComprobante.match(/^\d{3}-\d{3}-\d{7}$/)) e.factura = "Formato: 000-000-0000000";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaEmision)) e.fecha = "Indicá la fecha de emisión";
    else if (fechaEmision > hoyAsuncion()) e.fecha = "La fecha de emisión no puede ser futura";
    if (lineas.length === 0) e.productos = "Agregá al menos un producto";
    for (const l of lineas) {
      const precio = Number(l.precioUnitario);
      const cant = Number(l.cantidad);
      const min = esPesable(l.producto) ? CANTIDAD_MINIMA_KG : 1;
      if (!Number.isFinite(precio) || precio <= 0) {
        e.productos = `Indicá el precio de costo de "${l.producto.nombre}"`;
        e.costoLinea = `#costo-${l.producto.id}`;
      }
      else if (!Number.isFinite(cant) || cant < min) e.productos = `La cantidad de "${l.producto.nombre}" debe ser al menos ${min}`;
    }
    setErrores(e);
    const focoError = (selector) => {
      const el = document.querySelector(selector);
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus({ preventScroll: true }); }
    };
    if (e.proveedor) { focoError("#proveedor"); return; }
    if (e.timbrado) { focoError("#timbrado"); return; }
    if (e.factura) { focoError("#factura"); return; }
    if (e.fecha) { focoError("#fecha"); return; }
    if (e.productos) { focoError(e.costoLinea || "#buscar"); return; }
    setGuardando(true);
    setError(null);
    try {
      const res = await crearFacturaCompra({
        idProveedor: getProveedorId(proveedorSel),
        idTimbrado: Number(timbradoId),
        numeroFactura: numeroComprobante.trim(),
        condicionPago: formaPago,
        fechaEmision,
        detalles: lineas.map((l) => ({ idProducto: l.producto.id, cantidad: l.cantidad, precioUnitario: l.precioUnitario })),
      });
      setExito(res?.data ?? res);
    } catch (err) {
      setError(apiErrorMessage(err) || "Error al registrar factura");
    } finally {
      setGuardando(false);
    }
  };

  if (exito) {
    const f = exito;
    const dg = desgloseFactura(f);
    // El back sólo manda `nombre` en nombreProveedor; para FISICA mostramos nombre + apellido.
    const nombreProveedorMostrar = getProveedorNombre(proveedorSel) || f.nombreProveedor || "—";

    const filasIva = [
      // "Gravadas" = IVA INCLUIDO (base + IVA), mismo criterio del back.
      { etiqueta: "Exentas", tasa: 0, subtotal: dg.subtotalExento, iva: null },
      { etiqueta: "Gravadas 5%", tasa: 5, subtotal: dg.subtotal5 + dg.iva5, iva: dg.iva5 },
      { etiqueta: "Gravadas 10%", tasa: 10, subtotal: dg.subtotal10 + dg.iva10, iva: dg.iva10 },
    ];
    const reiniciarFormulario = () => {
      setExito(null); setLineas([]); setProveedorSel(null); setProveedorSearch("");
      setTimbrados([]); setTimbradoId(""); setNumeroComprobante(""); setFormaPago("CONTADO");
      setFechaEmision(hoyAsuncion());
    };
    return (
      /* Resumen como modal, con cabecera alineada a la pantalla ("Nueva compra") */
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
        <ResumenCompraExito
        titulo="Factura registrada correctamente"
        datos={[
          { label: "Proveedor", value: nombreProveedorMostrar },
          { label: "N° de factura", value: f.numeroFactura || "—" },
        ]}
        filasIva={filasIva}
        ivaTotal={dg.ivaTotal}
        total={dg.total}
      >
        <button
          onClick={reiniciarFormulario}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-sm font-semibold transition-colors rounded-none"
        >
          <ShoppingCart className="w-4 h-4" /> Nueva compra
        </button>
        {onVolver && (
          <button
            onClick={onVolver}
            className="px-5 py-3 bg-[var(--bg-subtle)] text-[var(--text-1)] border border-[var(--border)] text-sm font-medium hover:bg-[var(--bg-hover)] transition-colors rounded-none"
          >
            Volver
          </button>
        )}
          </ResumenCompraExito>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-0">
      {/* Error */}
      {error && (
        <div className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)] mb-5">
          {error}
        </div>
      )}

      {/* Panel principal */}
      <section className="rounded-none border border-[var(--border)] bg-[var(--bg-panel)] p-4 sm:p-5">
        {/* Proveedor */}
        <label className={S.eyebrow} htmlFor="proveedor">Proveedor *</label>
        <div className="relative mt-1" ref={provRef}>
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-3)]">
            <Truck size={16} />
          </span>
          <input
            id="proveedor"
            autoFocus
            value={proveedorSearch}
            onChange={(e) => { setProveedorSearch(e.target.value); setProveedorSel(null); setShowProveedores(true); setErrores((er) => ({ ...er, proveedor: null })); }}
            onFocus={() => setShowProveedores(true)}
            placeholder="Buscar proveedor..."
            className={`${S.field} pl-[2.5rem]`}
          />
          {showProveedores && (
            <div className={S.dropdown}>
              {proveedores.length === 0 ? (
                <div className="px-2.5 py-1.5 text-sm italic text-[var(--text-3)]">Sin resultados</div>
              ) : proveedores.map((p) => {
                const id = p.id ?? p.idProveedor;
                return (
                  <button
                    key={id} type="button"
                    onClick={() => { setProveedorSel(p); setProveedorSearch(p.tipoPersona === "FISICA" ? [p.nombre, p.apellido].filter(Boolean).join(" ") : (p.nombre || "")); setShowProveedores(false); }}
                    className={S.dropdownItem}
                  >
                    {p.tipoPersona === "FISICA" ? [p.nombre, p.apellido].filter(Boolean).join(" ") : p.nombre}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {errores.proveedor && (
          <p className="mt-1 text-[11px] text-[var(--state-red)]">{errores.proveedor}</p>
        )}

        {/* Info proveedor */}
        {proveedorSel && !showProveedores && (
          <dl className="mt-2.5 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1.5 rounded-none border border-[var(--border)] bg-[var(--bg-field)] p-3.5">
            <div>
              <dt className={S.eyebrow}>RUC / Doc.</dt>
              <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedorSel.numeroDocumento || "—"}</dd>
            </div>
            <div>
              <dt className={S.eyebrow}>Razón social</dt>
              <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedorSel.tipoPersona !== "JURIDICA" ? [proveedorSel.nombre, proveedorSel.apellido].filter(Boolean).join(" ") : (proveedorSel.nombreRazonSocial || proveedorSel.nombre || "—")}</dd>
            </div>
            <div>
              <dt className={S.eyebrow}>Dirección</dt>
              <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedorSel.direccion || "—"}</dd>
            </div>
            <div>
              <dt className={S.eyebrow}>Celular</dt>
              <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedorSel.celular || proveedorSel.telefono || "—"}</dd>
            </div>
          </dl>
        )}

        {/* Formulario comprobante */}
        <div className="mt-3.5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Timbrado */}
          <div>
            <label className={S.eyebrow} htmlFor="timbrado">Timbrado *</label>
            <div className="relative mt-1">
              <select
                id="timbrado"
                value={timbradoId}
                onChange={(e) => { setTimbradoId(e.target.value); setErrores((er) => ({ ...er, timbrado: null })); }}
                disabled={!proveedorSel || cargandoTimbrados}
                className={`${S.field} appearance-none pr-8`}
              >
                {cargandoTimbrados ? (
                  <option value="">Cargando timbrados...</option>
                ) : !proveedorSel ? (
                  <option value="">Seleccioná un proveedor</option>
                ) : timbrados.length === 0 ? (
                  <option value="">Sin timbrados registrados</option>
                ) : (
                  <>
                    <option value="">Seleccionar timbrado</option>
                    {timbrados.map((t) => {
                      const st = estadoTimbrado(t, fechaEmision);
                      return (
                        <option key={t.idTimbrado} value={t.idTimbrado}>
                          {t.numeroTimbrado} — {etiquetaTimbrado(st.tipo)}
                        </option>
                      );
                    })}
                  </>
                )}
              </select>

              {/* Aviso visual de timbrado no vigente */}
              {timbradoSel && estadoTimbradoSel && estadoTimbradoSel.tipo !== "vigente" && (
                <p className="mt-1.5 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-2.5 py-1.5 text-xs text-[var(--state-red)]">
                  {estadoTimbradoSel.msg}
                </p>
              )}
              {proveedorSel && timbrados.length === 0 && !cargandoTimbrados && (
                <button
                  onClick={() => setShowTimbradosModal(true)}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:text-[var(--accent-text)] transition-colors"
                  type="button"
                >
                  <Plus size={13} /> Registrar timbrado
                </button>
              )}
            </div>
            {proveedorSel && timbrados.length > 0 && (
              <button
                onClick={() => setShowTimbradosModal(true)}
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
                type="button"
              >
                <Settings2 size={13} /> Gestionar timbrados
              </button>
            )}
          </div>

          {/* N° Factura */}
          <div>
            <label className={S.eyebrow} htmlFor="factura">N° factura *</label>
            <div className="relative mt-1">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-3)]">
                <FileText size={14} />
              </span>
              <input
                id="factura"
                value={numeroComprobante}
                onChange={(e) => { setNumeroComprobante(formatoFactura(e.target.value)); setErrores((er) => ({ ...er, factura: null })); }}
                placeholder="XXX-XXX-XXXXXXX"
                maxLength={15}
                className={`${S.fieldMono} pl-[2.2rem]`}
              />
              {errores.factura && (
                <p className="mt-1 text-[11px] text-[var(--state-red)]">{errores.factura}</p>
              )}
            </div>
          </div>

          {/* Forma de pago */}
          <div>
            <label className={S.eyebrow} htmlFor="condicion">Forma de pago *</label>
            <select
              id="condicion"
              value={formaPago}
              onChange={(e) => setFormaPago(e.target.value)}
              className={`${S.field} mt-1 appearance-none`}
            >
              {FORMAS_PAGO_COMPRA.map((fp) => (
                <option key={fp.value} value={fp.value}>{fp.label}</option>
              ))}
            </select>
          </div>

          {/* Fecha emisión */}
          <div>
            <label className={S.eyebrow} htmlFor="fecha">Fecha emisión *</label>
            <div className="relative mt-1">
              <input
                id="fecha"
                type="date"
                value={fechaEmision}
                onChange={(e) => { setFechaEmision(e.target.value); setErrores((er) => ({ ...er, fecha: null })); }}
                className={`${S.field} pr-[2.2rem]`}
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-3)]">
                <Calendar size={14} />
              </span>
            </div>
            {errores.fecha && (
              <p className="mt-1 text-[11px] text-[var(--state-red)]">{errores.fecha}</p>
            )}
          </div>
        </div>

        {/* Productos */}
        <div className="mt-4" ref={prodRef}>
          <label className={S.eyebrow} htmlFor="buscar">Productos</label>
          {errores.productos && (
            <p className="mt-1 text-[11px] text-[var(--state-red)]">{errores.productos}</p>
          )}
          <div className="relative mt-1">
            <SearchField
              id="buscar"
            value={prodSearch}
            onChange={(v) => { setProdSearch(v); setShowProductos(true); setErrores((er) => ({ ...er, productos: null })); }}
            onEnter={(e) => { e.preventDefault(); buscarPorCodigo(prodSearch); }}
            onFocus={() => setShowProductos(true)}
            placeholder="Escanear código de barras o buscar por nombre..."
            ariaLabel="Buscar producto o escanear código de barras"
            right={
              prodSearch ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setProdSearch("")}
                  title="Limpiar búsqueda"
                  aria-label="Limpiar búsqueda"
                  className="p-1.5 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
                >
                  <X size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => buscarPorCodigo(prodSearch)}
                  title="Buscar por código"
                  aria-label="Buscar por código de barras"
                  className="p-1.5 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
                >
                  <Barcode size={16} />
                </button>
              )
            }
          />

            {showProductos && (
              <div className={S.dropdown}>
                {productos.length === 0 ? (
                  <div className="px-2.5 py-1.5 text-sm italic text-[var(--text-3)]">Sin resultados</div>
                ) : productos.map((p) => (
                  <button
                    key={p.id} type="button" onClick={() => agregarLinea(p)}
                    className={`${S.dropdownItem} flex items-center justify-between`}
                  >
                    <span>{p.nombre}</span>
                    <span className="text-xs text-[var(--text-3)]">
                      {Number(p.precioCompra) > 0
                        ? money(p.precioCompra)
                        : "Sin costo registrado"}
                      {p.unidadMedida ? ` (${p.unitAbbreviation || p.unidadMedida})` : ""}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tabla */}
        <div className="mt-3 max-h-[26vh] overflow-y-auto rounded-none">
          <div className="w-full grid grid-cols-[1fr_80px_90px_64px_120px_120px_36px] gap-x-2 gap-y-1 items-center">
            {/* Headers */}
            <div className="pb-1 pl-3 text-left text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Producto</div>
            <div className="pb-1 text-center text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">U.M.</div>
            <div className="pb-1 text-center text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Cantidad</div>
            <div className="pb-1 text-center text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">IVA %</div>
            <div className="pb-1 text-right text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Precio costo</div>
            <div className="pb-1 pr-3 text-right text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Importe</div>
            <div className="pb-1"></div>

            {/* Filas */}
            {lineas.length === 0 ? (
              <div className="col-span-7 text-center py-6 text-sm text-[var(--text-3)] border border-dashed border-[var(--border)] rounded-none">
                Todavía no agregaste productos a esta factura.
              </div>
            ) : lineas.map((l) => (
              <React.Fragment key={l.producto.id}>
                {/* Producto */}
                <div className="py-1.5 pl-3 text-sm font-medium text-[var(--text-1)] bg-[var(--bg-subtle)] rounded-l-none">
                  {l.producto.nombre}
                </div>
                {/* U.M. */}
                <div className="py-1.5 text-center text-sm text-[var(--text-1)] bg-[var(--bg-subtle)]">
                  <span className="rounded-none px-1.5 py-0.5 text-xs bg-[var(--bg-hover)] text-[var(--text-3)]">
                    {l.producto.unitAbbreviation || l.producto.unidadMedida || "UNI"}
                  </span>
                </div>
                {/* Cantidad */}
                <div className="py-1.5 text-right bg-[var(--bg-subtle)]">
                  <CantidadInput
                unidadMedida={l.producto.unidadMedida}
                value={l.cantidad}
                onChange={(v) => actualizarCantidad(l.producto.id, v)}
                maxDecimales={2}
              />
                </div>
                {/* IVA % */}
                <div className="py-1.5 text-center text-sm text-[var(--text-1)] bg-[var(--bg-subtle)]">
                  <span className="rounded-none px-1.5 py-0.5 text-xs bg-[var(--bg-hover)] text-[var(--text-3)]">
                    {l.producto.iva != null ? `${l.producto.iva}%` : "10%"}
                  </span>
                </div>
                {/* Precio costo */}
                <div className="py-1.5 text-right bg-[var(--bg-subtle)]">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    id={`costo-${l.producto.id}`}
                    value={l.precioUnitario}
                    onChange={(e) => actualizarPrecio(l.producto.id, e.target.value)}
                    className="w-28 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-2 py-1 text-right text-sm font-mono text-[var(--text-1)] outline-none transition-colors focus:border-[var(--accent)]"
                  />
                </div>
                {/* Subtotal */}
                <div className="py-1.5 pr-3 text-right font-semibold font-mono text-sm text-[var(--text-1)] bg-[var(--bg-subtle)]">
                  {money(subtotalLinea(l))}
                </div>
                {/* Eliminar */}
                <div className="py-1.5 pr-3 text-right bg-[var(--bg-subtle)] rounded-r-none">
                  <button
                    onClick={() => eliminarLinea(l.producto.id)}
                    className="rounded-none p-1 text-[var(--text-3)] hover:bg-red-500/15 hover:text-[var(--state-red)] transition-colors"
                    aria-label={`Quitar ${l.producto.nombre}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Totales + Acciones */}
        <div className="mt-3 border-t border-[var(--border)] pt-3">
          {/* Liquidación IVA + Total factura — misma estructura que el detalle de
              /compras/consultas/facturas. En sm+ van en una sola línea: el total
              no rompe y los botones nunca bajan por un monto largo. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 font-mono text-sm">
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
                <span className="text-[var(--text-3)]">Total IVA: </span>{money(totalIva)}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-x-4 whitespace-nowrap">
              <div className="text-right">
                <p className="text-xs text-[var(--text-3)] uppercase tracking-[0.12em]">Total factura</p>
                <p className="font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--accent-text)] sm:text-3xl">
                  {money(total)}
                </p>
              </div>

              <div className="flex gap-2">
                {onVolver && (
                  <button
                    onClick={onVolver}
                    className="px-4 py-2 bg-[var(--bg-subtle)] text-[var(--text-1)] border border-[var(--border)] text-sm font-medium rounded-none hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  onClick={handleSubmit}
                  disabled={guardando || timbradoBloqueado}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-black text-sm font-semibold rounded-none transition-colors"
                >
                  <ShoppingCart size={16} />
                  {guardando ? "Guardando..." : "Registrar compra"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {showTimbradosModal && proveedorSel && (
        <TimbradosModal
          proveedor={proveedorSel}
          onClose={() => setShowTimbradosModal(false)}
          onCambio={() => setRefrescoTimbrados((n) => n + 1)}
        />
      )}
    </div>
  );
}
