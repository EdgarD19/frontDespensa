import React, { useState, useEffect, useRef } from "react";
import SearchField from "../../../../components/ui/SearchField";
import { Truck, Search, Barcode, Trash2, ShoppingCart, Check, Calendar, FileText, X, PackageCheck, Plus, Settings2 } from "lucide-react";
import { getProductos, getProductoByCodigo, getPrecioCompraVigente } from "../../../../api/productosApi";
import { getProveedorById } from "../../../../api/proveedoresApi";
import { getPedidoParaRecibir } from "../../../../api/comprasApi";
import {
  crearFacturaCompra,
  getTimbradosProveedor,
} from "../../../../api/facturasCompraApi";
import { apiErrorMessage } from "../../../../api/errors";
import CantidadInput from "../../../../components/ui/CantidadInput";
import TimbradosModal from "../../factura/TimbradosModal";
import ResumenCompraExito from "../../ResumenCompraExito";
import { money, hoyAsuncion, formatoFactura, esPesable, ivaLineaCompra, totalLineaCompra, CANTIDAD_MINIMA_KG, estadoTimbrado, etiquetaTimbrado, FORMAS_PAGO_COMPRA, S } from "../../utils";

export default function RecepcionPedidoModal({ pedido, onClose, onCambio }) {
  const [proveedor, setProveedor] = useState(null);
  const [productos, setProductos] = useState([]);
  const [prodSearch, setProdSearch] = useState("");
  const [showProductos, setShowProductos] = useState(false);

  const [timbrados, setTimbrados] = useState([]);
  const [timbradoId, setTimbradoId] = useState("");
  const [cargandoTimbrados, setCargandoTimbrados] = useState(false);
  const [showTimbradosModal, setShowTimbradosModal] = useState(false);
  const [refrescoTimbrados, setRefrescoTimbrados] = useState(0);
  const [numeroComprobante, setNumeroComprobante] = useState("");
  const [formaPago, setFormaPago] = useState("CONTADO");
  const [fechaEmision, setFechaEmision] = useState(() => hoyAsuncion());

  const [lineas, setLineas] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const [errores, setErrores] = useState({}); // validación pegada a cada campo
  const [exito, setExito] = useState(null);

  const prodRef = useRef(null);

  const idProveedor = pedido?.idProveedor;

  // Proveedor + datos del pedido + precios de costo vigentes
  useEffect(() => {
    if (idProveedor == null) return;
    let activo = true;

    (async () => {
      try {
        const res = await getProveedorById(idProveedor);
        const prov = res?.data?.data ?? res?.data ?? {};
        if (activo) setProveedor(prov);
      } catch { /* el proveedor es opcional: se ignora si falla */ }
    })();

    setTimbrados([]);
    setTimbradoId("");
    setCargandoTimbrados(true);
    getTimbradosProveedor(idProveedor)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fechaEmision sólo elige el timbrado vigente; no re-consultar al cambiarla
  }, [idProveedor, refrescoTimbrados]);

  // Líneas precargadas desde el pedido (GET /api/pedidos/{id}/para-recibir) + precio de costo vigente
  useEffect(() => {
    if (!pedido?.idPedido) return;
    let activo = true;

    (async () => {
      let detalles = pedido.detalles || [];
      try {
        const precargado = await getPedidoParaRecibir(pedido.idPedido);
        const d = precargado?.detalles || precargado?.data?.detalles || detalles;
        if (Array.isArray(d) && d.length > 0) detalles = d;
        if (activo && precargado?.idProveedor != null) {
          setProveedor((prev) => ({ ...(prev || {}), idProveedor: precargado.idProveedor, nombre: precargado.nombreProveedor || prev?.nombre }));
        }
      } catch { /* fallback: usa los detalles que ya trajo la lista de pedidos */ }

      const filas = await Promise.all(
        detalles.map(async (d) => {
          const costo = await getPrecioCompraVigente(d.idProducto).catch(() => 0);
          const producto = {
            id: d.idProducto,
            nombre: d.nombreProducto || "",
            unidadMedida: d.nombreUnidadMedida || "",
            unitAbbreviation: "",
            iva: d.tasaIva != null ? d.tasaIva : 10,
          };
          const min = esPesable(producto) ? CANTIDAD_MINIMA_KG : 1;
          const cant = Number(d.cantidad);
          return {
            producto,
            cantidad: Number.isFinite(cant) && cant >= min ? Math.round(cant * 100) / 100 : min,
            precioUnitario: costo > 0 ? costo : 0,
          };
        })
      );
      if (activo) setLineas(filas);
    })();

    return () => { activo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pedido.detalles no cambia sin cambiar el pedido; evita recargar en cada render
  }, [pedido?.idPedido]);

  useEffect(() => {
    const handler = (e) => {
      if (prodRef.current && !prodRef.current.contains(e.target)) setShowProductos(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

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

  const agregarLinea = async (prod) => {
    const existente = lineas.find((l) => l.producto.id === prod.id);
    if (existente) {
      setLineas((prev) =>
        prev.map((l) =>
          l.producto.id === prod.id ? { ...l, cantidad: l.cantidad + (esPesable(prod) ? CANTIDAD_MINIMA_KG : 1) } : l
        )
      );
    } else {
      let costo = Number(prod.precioCompra);
      if (!(costo > 0)) costo = await getPrecioCompraVigente(prod.id).catch(() => 0);
      setLineas((prev) => [...prev, {
        producto: { ...prod, iva: prod.iva != null ? prod.iva : 10 },
        cantidad: esPesable(prod) ? 1.0 : 1,
        precioUnitario: costo > 0 ? costo : 0,
      }]);
    }
    setProdSearch("");
    setShowProductos(false);
  };

  const buscarPorCodigo = async (codigo) => {
    if (!codigo.trim()) return;
    const prod = await getProductoByCodigo(codigo.trim()).catch(() => null);
    if (prod) { agregarLinea(prod); setProdSearch(""); return; }
    setProdSearch(codigo);
  };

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

  const ivaLinea = (l) => ivaLineaCompra(l.precioUnitario, l.cantidad, l.producto.iva ?? 10);
  const tasasLineas = (tasa) => lineas.filter((l) => Number(l.producto.iva ?? 10) === tasa);
  const iva5 = tasasLineas(5).reduce((s, l) => s + ivaLinea(l), 0);
  const iva10 = tasasLineas(10).reduce((s, l) => s + ivaLinea(l), 0);
  const totalIva = iva5 + iva10;

  const handleSubmit = async () => {
    // Errores pegados a cada campo (igual que Nueva compra) + foco al primero.
    const e = {};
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
      if (!Number.isFinite(precio) || precio <= 0) e.productos = `Indicá el precio de costo de "${l.producto.nombre}"`;
      else if (!Number.isFinite(cant) || cant < min) e.productos = `La cantidad de "${l.producto.nombre}" debe ser al menos ${min}`;
    }
    setErrores(e);
    const focoError = (selector) => {
      const el = document.querySelector(selector);
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus({ preventScroll: true }); }
    };
    if (e.timbrado) { focoError("#rc-timbrado"); return; }
    if (e.factura) { focoError("#rc-factura"); return; }
    if (e.fecha) { focoError("#rc-fecha"); return; }
    if (e.productos) { focoError(e.costoLinea || "#rc-productos"); return; }
    setGuardando(true);
    setError(null);
    try {
      const res = await crearFacturaCompra({
        idProveedor: idProveedor ?? proveedor?.idProveedor ?? proveedor?.id,
        idTimbrado: Number(timbradoId),
        numeroFactura: numeroComprobante.trim(),
        condicionPago: formaPago,
        fechaEmision,
        detalles: lineas.map((l) => ({ idProducto: l.producto.id, cantidad: l.cantidad, precioUnitario: l.precioUnitario })),
        idPedido: pedido.idPedido,
      });
      setExito(res?.data ?? res);
    } catch (err) {
      setError(apiErrorMessage(err) || "Error al registrar factura");
    } finally {
      setGuardando(false);
    }
  };

  const volverSinCambios = () => {
    if (guardando) return;
    if (onCambio) onCambio();
    onClose();
  };

  if (exito) {
    const f = exito;
    const filasIva = [
      // "Gravadas" = IVA INCLUIDO (base + IVA del back); así suma con Exentas = totalGeneral.
      { etiqueta: "Exentas", tasa: 0, subtotal: f.subtotalExento ?? 0, iva: null },
      { etiqueta: "Gravadas 5%", tasa: 5, subtotal: (f.subtotal5 ?? 0) + (f.iva5 ?? 0), iva: f.iva5 ?? 0 },
      { etiqueta: "Gravadas 10%", tasa: 10, subtotal: (f.subtotal10 ?? 0) + (f.iva10 ?? 0), iva: f.iva10 ?? 0 },
    ];
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
          <ResumenCompraExito
            titulo="Pedido recibido y factura registrada"
            datos={[
              { label: "Proveedor", value: f.nombreProveedor },
              { label: "N° de factura", value: f.numeroFactura || "—" },
            ]}
            filasIva={filasIva}
            ivaTotal={f.ivaTotal ?? 0}
            total={f.totalGeneral ?? 0}
          >
            <button
              onClick={volverSinCambios}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-sm font-semibold transition-colors rounded-none"
            >
              <PackageCheck className="w-4 h-4" /> Volver a pedidos
            </button>
          </ResumenCompraExito>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] sticky top-0 bg-[var(--bg-panel)] z-10">
          <div className="flex items-center gap-3">
            <span className="rounded-none bg-[var(--accent)]/10 p-2 text-[var(--accent-text)]">
              <PackageCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-1)]">Recepcionar Pedido #{pedido?.idPedido}</h2>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">{error}</div>
          )}

          {/* Proveedor (precargado) */}
          <div>
            <label className={S.eyebrow}>Proveedor</label>
            <dl className="mt-1 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1.5 rounded-none border border-[var(--border)] bg-[var(--bg-field)] p-3.5">
              <div>
                <dt className={S.eyebrow}>RUC / Doc.</dt>
                <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedor?.numeroDocumento || "—"}</dd>
              </div>
              <div>
                <dt className={S.eyebrow}>Razón social</dt>
                <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedor?.tipoPersona === "FISICA" ? [proveedor?.nombre, proveedor?.apellido].filter(Boolean).join(" ") : (proveedor?.nombreRazonSocial || proveedor?.nombre || pedido?.nombreProveedor || "—")}</dd>
              </div>
              <div>
                <dt className={S.eyebrow}>Dirección</dt>
                <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedor?.direccion || "—"}</dd>
              </div>
              <div>
                <dt className={S.eyebrow}>Celular</dt>
                <dd className="text-[0.8125rem] font-medium text-[var(--text-1)]">{proveedor?.celular || proveedor?.telefono || "—"}</dd>
              </div>
            </dl>
          </div>

          {/* Formulario comprobante */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className={S.eyebrow} htmlFor="rc-timbrado">Timbrado *</label>
              <select
                id="rc-timbrado"
                value={timbradoId}
                onChange={(e) => { setTimbradoId(e.target.value); setErrores((er) => ({ ...er, timbrado: null })); }}
                disabled={cargandoTimbrados}
                className={`${S.field} mt-1 appearance-none`}
              >
                {cargandoTimbrados ? (
                  <option value="">Cargando timbrados...</option>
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
              {timbradoSel && estadoTimbradoSel && estadoTimbradoSel.tipo !== "vigente" && (
                <p className="mt-1.5 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-2.5 py-1.5 text-xs text-[var(--state-red)]">
                  {estadoTimbradoSel.msg}
                </p>
              )}
              {timbrados.length === 0 && !cargandoTimbrados && (
                <button
                  onClick={() => setShowTimbradosModal(true)}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:text-[var(--accent-text)] transition-colors"
                  type="button"
                >
                  <Plus size={13} /> Registrar timbrado
                </button>
              )}
              {timbrados.length > 0 && (
                <button
                  onClick={() => setShowTimbradosModal(true)}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
                  type="button"
                >
                  <Settings2 size={13} /> Gestionar timbrados
                </button>
              )}
              {errores.timbrado && (
                <p className="mt-1 text-[11px] text-[var(--state-red)]">{errores.timbrado}</p>
              )}
            </div>

            <div>
              <label className={S.eyebrow} htmlFor="rc-factura">N° factura *</label>
              <div className="relative mt-1">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--text-3)]">
                  <FileText size={14} />
                </span>
                <input
                  id="rc-factura"
                  value={numeroComprobante}
                  onChange={(e) => { setNumeroComprobante(formatoFactura(e.target.value)); setErrores((er) => ({ ...er, factura: null })); }}
                  placeholder="000-000-0000000"
                  maxLength={15}
                  className={`${S.fieldMono} pl-[2.2rem]`}
                />
                {errores.factura && (
                  <p className="mt-1 text-[11px] text-[var(--state-red)]">{errores.factura}</p>
                )}
              </div>
            </div>

            <div>
              <label className={S.eyebrow} htmlFor="rc-condicion">Forma de pago *</label>
              <select
                id="rc-condicion"
                value={formaPago}
                onChange={(e) => setFormaPago(e.target.value)}
                className={`${S.field} mt-1 appearance-none`}
              >
                {FORMAS_PAGO_COMPRA.map((fp) => (
                  <option key={fp.value} value={fp.value}>{fp.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={S.eyebrow} htmlFor="rc-fecha">Fecha emisión *</label>
              <div className="relative mt-1">
                <input
                  id="rc-fecha"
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

          {/* Productos precargados del pedido */}
          <div className="mt-1" ref={prodRef}>
            <label className={S.eyebrow}>Productos</label>
            {errores.productos && (
              <p className="mt-1 text-[11px] text-[var(--state-red)]">{errores.productos}</p>
            )}
            <div className="relative mt-1">
              <SearchField
                value={prodSearch}
                onChange={(v) => { setProdSearch(v); setShowProductos(true); }}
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
                        {Number(p.precioCompra) > 0 ? money(p.precioCompra) : "Sin costo registrado"}
                        {p.unidadMedida ? ` (${p.unitAbbreviation || p.unidadMedida})` : ""}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Tabla de líneas */}
          <div className="max-h-[26vh] overflow-y-auto rounded-none">
            <div className="w-full grid grid-cols-[1fr_80px_90px_64px_120px_120px_36px] gap-x-2 gap-y-1 items-center">
              <div className="pb-1 pl-3 text-left text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Producto</div>
              <div className="pb-1 text-center text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">U.M.</div>
              <div className="pb-1 text-center text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Cantidad</div>
              <div className="pb-1 text-center text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">IVA %</div>
              <div className="pb-1 text-right text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Precio costo</div>
              <div className="pb-1 pr-3 text-right text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Importe</div>
              <div className="pb-1"></div>

              {lineas.length === 0 ? (
                <div className="col-span-7 text-center py-6 text-sm text-[var(--text-3)] border border-dashed border-[var(--border)] rounded-none">
                  Todavía no agregaste productos a esta factura.
                </div>
              ) : lineas.map((l) => (
                <React.Fragment key={l.producto.id}>
                  <div className="py-1.5 pl-3 text-sm font-medium text-[var(--text-1)] bg-[var(--bg-subtle)] rounded-l-none">
                    {l.producto.nombre}
                  </div>
                  <div className="py-1.5 text-center text-sm text-[var(--text-1)] bg-[var(--bg-subtle)]">
                    <span className="rounded-none px-1.5 py-0.5 text-xs bg-[var(--bg-hover)] text-[var(--text-3)]">
                      {l.producto.unitAbbreviation || l.producto.unidadMedida || "UNI"}
                    </span>
                  </div>
                  <div className="py-1.5 text-right bg-[var(--bg-subtle)]">
                    <CantidadInput
                      unidadMedida={l.producto.unidadMedida}
                      value={l.cantidad}
                      onChange={(v) => actualizarCantidad(l.producto.id, v)}
                      className="mx-auto w-20"
                      maxDecimales={2}
                      ariaLabel={`Cantidad de ${l.producto.nombre}`}
                    />
                  </div>
                  <div className="py-1.5 text-center text-sm text-[var(--text-1)] bg-[var(--bg-subtle)]">
                    <span className="rounded-none px-1.5 py-0.5 text-xs bg-[var(--bg-hover)] text-[var(--text-3)]">
                      {l.producto.iva != null ? `${l.producto.iva}%` : "10%"}
                    </span>
                  </div>
                  <div className="py-1.5 text-right bg-[var(--bg-subtle)]">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      id={`costo-${l.producto.id}`}
                      value={l.precioUnitario}
                      onChange={(e) => { actualizarPrecio(l.producto.id, e.target.value); setErrores((er) => ({ ...er, productos: null })); }}
                      className="w-28 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-2 py-1 text-right text-sm font-mono text-[var(--text-1)] outline-none transition-colors focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="py-1.5 pr-3 text-right font-semibold font-mono text-sm text-[var(--text-1)] bg-[var(--bg-subtle)]">
                    {money(subtotalLinea(l))}
                  </div>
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

          {/* Totales + Acciones: resumen arriba, botones abajo (2 filas limpias) */}
          <div className="pt-3 border-t border-[var(--border)] space-y-3">
            {/* Resumen: liquidación de IVA a la izquierda, total a la derecha */}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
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
                  <span className="text-[var(--text-3)]">Total IVA: </span>{money(totalIva)}
                </span>
              </div>

              <div className="text-right">
                <p className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Total factura</p>
                <p className="font-mono text-2xl font-bold tracking-tight whitespace-nowrap tabular-nums text-[var(--accent-text)]">
                  {money(total)}
                </p>
              </div>
            </div>

            {/* Acciones: Cancelar a la izquierda, acción principal a la derecha */}
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={onClose}
                className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2.5 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
              >
                Cancelar
              </button>
              <button
                onClick={handleSubmit}
                disabled={guardando || timbradoBloqueado}
                className="inline-flex items-center justify-center gap-2 rounded-none bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Truck size={16} />
                {guardando ? "Registrando…" : "Recepcionar y registrar compra"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {showTimbradosModal && proveedor && (
        <TimbradosModal
          proveedor={proveedor}
          onClose={() => setShowTimbradosModal(false)}
          onCambio={() => setRefrescoTimbrados((n) => n + 1)}
        />
      )}
    </div>
  );
}