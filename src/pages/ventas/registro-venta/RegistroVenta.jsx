import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import { CARD } from "../../../components/ui/styles";
import PageHeader from "../../../components/ui/PageHeader";
import { SkeletonLines } from "../../../components/ui/Skeleton";
import { Link } from "react-router-dom";
import {
  Search, ShoppingCart, Trash2, Scale, Package,
  Banknote, Landmark, Coins, AlertTriangle, RotateCcw, Check, CheckCircle,
  ArrowLeft, Barcode, X, ClipboardList, UserPlus,
} from "lucide-react";
import ClienteRapidoModal from "./ClienteRapidoModal";
import { getProductos, getProductoByCodigo } from "../../../api/productosApi";
import { getClientes } from "../../../api/clientesApi";
import { registrarVentaFactura } from "../../../api/ventasApi";
import { apiErrorMessage } from "../../../api/errors";
import { getConfiguracionEmpresa } from "../../../api/configuracionEmpresaApi";
import { getTimbradoVentaPorFecha } from "../../../api/timbradosVentaApi";
import { crearTransferenciaVenta, getTransferenciasPorEstado, recibirTransferenciaVenta, descartarTransferenciaVenta } from "../../../api/transferenciasVentaApi";
import TicketVenta from "./TicketVenta";
import { cargarUltimaVenta, guardarUltimaVenta } from "./ultimaVentaStorage";
import { printVenta, estadoImpresora } from "../../../services/printer";
import CantidadInput from "../../../components/ui/CantidadInput";
import {
  parsePrecioVenta, parseStockDisponible, esProductoPesable, unidadCorta, formatMoney,
  labelCliente, docCliente, labelFormaPago, hoyISO, soloDigitos,
  FORMA_PAGO_EFECTIVO, FORMA_PAGO_TRANSFERENCIA, FORMA_PAGO_MIXTO,
  parseBarcodeInput,
} from "./utils";
import { productoAdmiteDecimales } from "../../../utils/cantidad";
import { baseImponibleUnitaria, r2 } from "../../../utils/iva";

const QUICK_AMOUNTS = [5000, 10000, 20000, 50000, 100000];
// Contraparte de DetalleFacturaVentaRequest: @DecimalMin("0.01").
const CANTIDAD_MINIMA_KG = 0.01;

// Borrador de la venta en curso (localStorage): permite salir del POS (a la
// agenda, otro módulo) o refrescar el navegador sin perder carrito y pago.
const BORRADOR_POS_KEY = "despensa_pos_borrador_v1";

// Estilo compartido con Registrar Factura / Lista de Facturas / Inventario:
// fondo negro, tarjetas con borde white/10, etiquetas en mayúsculas espaciadas.
const MONO = { fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" };
const LABEL = "text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--text-3)]";
const TH = "sticky top-0 z-10 bg-[var(--bg-panel)] py-2.5 px-2 font-medium";

const ATAJOS = [
  ["Supr", "Quitar último"],
  ["F6", "Monto exacto"],
  ["F7", "Efectivo"],
  ["F8", "Transferencia"],
  ["Enter", "Cobrar"],
  ["Esc", "Cancelar"],
];

function Kbd({ children, tone = "neutral" }) {
  const estilos = tone === "accent"
    ? "border-black/20 bg-black/15 text-black/70"
    : "border-[var(--border)] bg-[var(--bg-hover)] text-[var(--text-2)]";
  return (
    <kbd className={`border px-1.5 py-1 text-[10px] font-medium leading-none ${estilos}`}>
      {children}
    </kbd>
  );
}


function construirLineaCarrito(producto) {
  return {
    productoId: producto.id,
    nombre: producto.nombre || "—",
    codigoBarras: producto.codigoBarras || "",
    precioUnitario: parsePrecioVenta(producto),
    cantidad: esProductoPesable(producto) ? 1.0 : 1,
    stockDisponible: parseStockDisponible(producto),
    productoPesable: producto.productoPesable,
    unidadMedida: producto.unidadMedida ?? producto.nombreUnidadMedida ?? "",
    unitAbbreviation: producto.unitAbbreviation ?? "",
    // Tasa de IVA del producto (5 / 10 / 0). El precio de venta ya la incluye.
    tasaIva: Number.isFinite(Number(producto.iva)) ? Number(producto.iva) : 10,
  };
}

export default function RegistroVenta() {
  const [productos, setProductos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [carrito, setCarrito] = useState([]);
  const [cliente, setCliente] = useState(null);
  const [montoPagado, setMontoPagado] = useState("");
  // Pago múltiple: parte transferencia (input) + parte efectivo (resto derivado).
  const [montoTransferencia, setMontoTransferencia] = useState("");
  const [formaPago, setFormaPago] = useState(FORMA_PAGO_EFECTIVO);
  const [errorGlobal, setErrorGlobal] = useState(null);
  const [confirmando, setConfirmando] = useState(false);
  const [editandoCantidad, setEditandoCantidad] = useState(null);
  const [datosImpresion, setDatosImpresion] = useState(cargarUltimaVenta);
  const [mostrarTicket, setMostrarTicket] = useState(false);
  const [clienteQuery, setClienteQuery] = useState("");
  const [clientesOpciones, setClientesOpciones] = useState([]);
  const [clienteInactivo, setClienteInactivo] = useState(null);
  const [mostrarClientes, setMostrarClientes] = useState(false);
  const [cargandoClientes, setCargandoClientes] = useState(false);
  const [empresaConfig, setEmpresaConfig] = useState(null);
  // Modal de transferencias pendientes + contador para el badge
  const [showTransferencias, setShowTransferencias] = useState(false);
  const [pendientesCount, setPendientesCount] = useState(null);

  // Estado de la impresora para el indicador de la franja de atajos:
  // { cargando, qzConectado, impresora, impresoras } — best-effort, nunca lanza.
  const [estadoPrinter, setEstadoPrinter] = useState({ cargando: true });
  const verificarImpresora = useCallback(async () => {
    try {
      const e = await estadoImpresora();
      setEstadoPrinter({ cargando: false, ...e });
    } catch {
      setEstadoPrinter({ cargando: false, qzConectado: false, impresora: null, impresoras: [] });
    }
  }, []);
  useEffect(() => { verificarImpresora(); }, [verificarImpresora]);
  // Re-chequear al volver el foco: la impresora puede conectarse/apagarse
  // mientras el POS queda abierto.
  useEffect(() => {
    const onFocus = () => verificarImpresora();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [verificarImpresora]);
  // Disponibilidad del timbrado de venta: null (cargando) | { estado: "ok" | "sinTimbrado", numero, fechaVencimiento }
  const [timbradoEstado, setTimbradoEstado] = useState(null);
  // Toast corto cuando un escaneo no matchea: no bloquea, se limpia solo en 2 s
  // y el campo queda apto para seguir escaneando.
  const [avisoScan, setAvisoScan] = useState(null); // { titulo, texto, tone: "amber"|"red", icono }
  const avisoScanTimer = useRef(null);
  useEffect(() => () => clearTimeout(avisoScanTimer.current), []);

  // Alta rápida de cliente desde el selector (sin salir del POS): null | { prefill }
  const [nuevoCliente, setNuevoCliente] = useState(null);
  // Aviso de "venta restaurada" tras recuperar el borrador (se puede cerrar).
  const [borradorAviso, setBorradorAviso] = useState(false);

  // ---- Borrador de venta en curso -----------------------------------------
  // Restaurar al montar (solo una vez): si el cajero se fue a la agenda o
  // refrescó el navegador, recupera carrito, cliente y pago cargado.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(BORRADOR_POS_KEY);
      if (!raw) return;
      const b = JSON.parse(raw);
      if (!Array.isArray(b?.carrito) || b.carrito.length === 0) return;
      setCarrito(b.carrito);
      if (b.cliente) setCliente(b.cliente);
      if (b.formaPago) setFormaPago(b.formaPago);
      if (b.montoPagado) setMontoPagado(String(b.montoPagado));
      if (b.montoTransferencia) setMontoTransferencia(String(b.montoTransferencia));
      setBorradorAviso(true);
    } catch {
      /* borrador corrupto o almacenamiento bloqueado: se ignora */
    }
  }, []);

  // Persistir ante cada cambio; con el carrito vacío se limpia el borrador
  // (cubre "Vaciar", la venta confirmada y el descarte de transferencia).
  useEffect(() => {
    try {
      if (carrito.length === 0) {
        localStorage.removeItem(BORRADOR_POS_KEY);
        return;
      }
      const borrador = {
        carrito,
        cliente,
        formaPago,
        montoPagado,
        montoTransferencia,
        guardadoEn: new Date().toISOString(),
      };
      localStorage.setItem(BORRADOR_POS_KEY, JSON.stringify(borrador));
    } catch {
      /* cuota de almacenamiento llena o modo privado: el POS sigue funcionando */
    }
  }, [carrito, cliente, formaPago, montoPagado, montoTransferencia]);

  // Modal efímero de validación (2 s, no bloquea clicks): lo usan el escáner,
  // producto inactivo, sin precio vigente y tope de stock en el carrito.
  const mostrarAviso = useCallback(({ titulo, texto, tone = "amber", icono = "barcode" }) => {
    clearTimeout(avisoScanTimer.current);
    setAvisoScan({ titulo, texto, tone, icono });
    avisoScanTimer.current = setTimeout(() => setAvisoScan(null), 2000);
  }, []);

  // Alias para el caso puntual de código escaneado sin match.
  const mostrarAvisoScan = useCallback((codigo) => {
    mostrarAviso({
      titulo: "Código no encontrado",
      texto: <>El lector escaneó <span className="font-medium text-[var(--text-1)]" style={MONO}>{codigo}</span> y no coincide con ningún producto del catálogo.</>,
      tone: "amber",
      icono: "barcode",
    });
  }, [mostrarAviso]);

  useEffect(() => {
    let activo = true;
    getConfiguracionEmpresa()
      .then((data) => {
        if (activo) setEmpresaConfig(data);
      })
      .catch(() => {
        if (activo) setEmpresaConfig(null);
      });
    return () => { activo = false; };
  }, []);

  const searchRef = useRef(null);
  const qtyInputRef = useRef(null);
  const dropdownRef = useRef(null);
  const clienteDropdownRef = useRef(null);
  const [mostrarDropdown, setMostrarDropdown] = useState(false);
  // Al tipear, la lista vuelve a abrirse: tras una selección el campo ya está
  // enfocado (el clic no roba el foco), así que sin esto la próxima letra no
  // mostraría el filtrado.
  useEffect(() => { if (search.trim()) setMostrarDropdown(true); }, [search]);
  const seleccionJustoAhoraRef = useRef(false);
  const confirmarRef = useRef(null);
  const carritoRef = useRef(null);
  const totalRef = useRef(null);
  const searchStringRef = useRef(null);
  const editandoRef = useRef(null);

  const focusSearch = useCallback(() => {
    setTimeout(() => searchRef.current?.focus(), 0);
  }, []);

  const cargarProductos = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getProductos({ pageSize: 500 });
      setProductos(res.content || []);
    } catch {
      setProductos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { cargarProductos(); }, [cargarProductos]);
  // Disponibilidad del timbrado: SOLO POR FECHA (fechaInicio <= hoy <=
  // fechaVencimiento, el día del vencimiento sigue contando). No depende del
  // flag activo del back ni del endpoint /vigente (que exige activo=true).
  // El estado solo es "ok" (hay timbrado que cubre la fecha) o "sinTimbrado".
  const rechequearTimbrado = useCallback(async () => {
    const hoy = hoyISO();
    try {
      const res = await getTimbradoVentaPorFecha(hoy);
      const t = res?.data ?? null;
      const venc = String(t?.fechaVencimiento ?? "");
      if (!t?.numeroTimbrado) {
        const estado = { estado: "sinTimbrado", numero: null, fechaVencimiento: null };
        setTimbradoEstado(estado);
        return estado;
      }
      const estado = { estado: "ok", numero: t.numeroTimbrado, fechaVencimiento: venc };
      setTimbradoEstado(estado);
      return estado;
    } catch {
      const estado = { estado: "sinTimbrado", numero: null, fechaVencimiento: null };
      setTimbradoEstado(estado);
      return estado;
    }
  }, []);
  useEffect(() => { rechequearTimbrado(); }, [rechequearTimbrado]);
  // Contador de transferencias pendientes (badge del botón). Best-effort: si
  // falla la consulta, el badge simplemente no se ve.
  const cargarPendientesCount = useCallback(async () => {
    try {
      const lista = await getTransferenciasPorEstado("PENDIENTE");
      setPendientesCount(Array.isArray(lista) ? lista.length : 0);
    } catch {
      setPendientesCount(null);
    }
  }, []);
  useEffect(() => { cargarPendientesCount(); }, [cargarPendientesCount]);
  // Mientras el bloqueo esté activo, re-consultar cada 15 s y al volver el foco
  // a la ventana (por si crearon el timbrado en otra pestaña).
  useEffect(() => {
    if (!timbradoEstado || timbradoEstado.estado === "ok") return;
    const id = setInterval(rechequearTimbrado, 15000);
    const onFocus = () => rechequearTimbrado();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(id); window.removeEventListener("focus", onFocus); };
  }, [timbradoEstado, rechequearTimbrado]);
  // autoFocus del input no alcanza: mientras `loading` está true el campo está
  // disabled y el foco se pierde al habilitarse. Se enfoca al terminar la carga.
  useEffect(() => {
    if (!loading) focusSearch();
  }, [loading, focusSearch]);
  // Impresión directa por impresora térmica (QZ Tray); no usar window.print() del navegador.
  useEffect(() => {
    if (editandoCantidad !== null) {
      setTimeout(() => {
        const el = qtyInputRef.current?.tagName === "INPUT"
          ? qtyInputRef.current
          : qtyInputRef.current?.querySelector("input");
        el?.focus();
        el?.select();
      }, 0);
    }
  }, [editandoCantidad]);

  const isBarcode = useMemo(() => /^\d{8,14}$/.test(search.trim()), [search]);

  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setMostrarDropdown(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (clienteDropdownRef.current && !clienteDropdownRef.current.contains(e.target)) setMostrarClientes(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Búsqueda de clientes (server-side) con debounce mientras el selector está abierto.
  useEffect(() => {
    if (cliente || !mostrarClientes) return;
    const ac = new AbortController();
    const t = setTimeout(async () => {
      setCargandoClientes(true);
      try {
        const res = await getClientes({ search: clienteQuery.trim(), pageSize: 8, signal: ac.signal });
        const body = res?.data ?? {};
        setClientesOpciones(Array.isArray(body.content) ? body.content : []);
      } catch (err) {
        if (err?.code === "ERR_CANCELED" || err?.name === "CanceledError") return;
        setClientesOpciones([]);
      } finally {
        setCargandoClientes(false);
      }
    }, 250);
    return () => { ac.abort(); clearTimeout(t); };
  }, [cliente, clienteQuery, mostrarClientes]);

  // Búsqueda de productos: server-side con debounce (250 ms) via
  // GET /api/productos/buscar?nombre= (ya convertidos al shape del front).
  // Si el server falla, se cae al filtro local sobre el catálogo precargado.
  const [serverProductos, setServerProductos] = useState(null); // null = sin búsqueda vigente
  useEffect(() => {
    const q = search.trim();
    if (!q || isBarcode) { setServerProductos(null); return; }
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        // signal: cancela la request anterior si el usuario sigue escribiendo
        // (sin carreras de respuestas desordenadas ni trabajo desperdiciado).
        const res = await getProductos({ search: q, page: 0, pageSize: 8, sortDir: "asc", signal: ac.signal });
        setServerProductos(Array.isArray(res.content) ? res.content : []);
      } catch (err) {
        if (err?.code === "ERR_CANCELED" || err?.name === "CanceledError") return;
        setServerProductos(null); // fallback al filtro local
      }
    }, 250);
    return () => { ac.abort(); clearTimeout(t); };
  }, [search, isBarcode]);

  const productosFiltrados = useMemo(() => {
    const q = search.trim().toLowerCase();
    // El dropdown SOLO aparece cuando hay texto (tecleado o escaneado): al
    // enfocar el buscador vacío no se lista nada, solo queda el puntero.
    if (!q) return [];
    if (isBarcode) return [];
    const fuente = serverProductos != null ? serverProductos : productos;
    return fuente
      .filter((p) => (p.nombre || "").toLowerCase().includes(q))
      .slice(0, 8);
  }, [productos, serverProductos, search, isBarcode]);

  // El precio de venta del back es IVA incluido y la tasa depende de cada
  // producto (5% / 10% / exento). Se replica el cálculo del back (CalculoIvaUtil)
  // para que el total a cobrar coincida con el total de la factura emitida.
  const totalConIva = useMemo(() => {
    const total = carrito.reduce((a, l) => {
      const tasa = Number.isFinite(Number(l.tasaIva)) ? Number(l.tasaIva) : 10;
      const base = r2(baseImponibleUnitaria(l.precioUnitario, tasa) * l.cantidad);
      const iva = r2((base * tasa) / 100);
      return a + base + iva;
    }, 0);
    return r2(total);
  }, [carrito]);

  // "Espejo" de los valores que los atajos de teclado deben leer sin re-render:
  // por regla de React las refs NO se escriben durante el render — el useEffect
  // asegura que la ref quede consistente después del commit (Concurrent-safe).
  useEffect(() => {
    carritoRef.current = carrito;
    totalRef.current = totalConIva;
    searchStringRef.current = search;
    editandoRef.current = editandoCantidad;
  }, [carrito, totalConIva, search, editandoCantidad]);

  const esEfectivo = formaPago === FORMA_PAGO_EFECTIVO;
  const esMixto = formaPago === FORMA_PAGO_MIXTO;
  // El input solo admite dígitos (guaraníes sin decimales), así que "50.000"
  // no se interpreta como 50: se guarda como "50000".
  const montoIngresado = montoPagado === "" ? NaN : Number(montoPagado);
  // Mixto: el operador ingresa el monto de la TRANSFERENCIA y el efectivo es
  // el resto (derivado siempre al total exacto; cero carga mental de cuentas).
  const montoTransferenciaNum = esMixto
    ? (montoTransferencia === "" ? NaN : Number(montoTransferencia))
    : null;
  const montoTransferenciaOk = esMixto
    ? Number.isFinite(montoTransferenciaNum) && montoTransferenciaNum >= 0 && montoTransferenciaNum <= totalConIva
    : true;
  const efectivoMixto = esMixto && montoTransferenciaOk
    ? Math.round((totalConIva - montoTransferenciaNum) * 100) / 100
    : 0;
  const montoNum = esEfectivo ? montoIngresado : (esMixto ? efectivoMixto : totalConIva);
  const montoOk = esEfectivo ? Number.isFinite(montoIngresado) && montoIngresado >= 0 : (esMixto ? montoTransferenciaOk : true);
  const cambio = esEfectivo && montoOk ? Math.max(0, montoIngresado - totalConIva) : 0;

  const puedeConfirmar = carrito.length > 0 && totalConIva > 0 &&
    montoOk && (esMixto ? montoTransferenciaOk : true) &&
    (!esEfectivo || montoIngresado >= totalConIva) &&
    (!timbradoEstado || timbradoEstado.estado === "ok");

  // Solo presentación: cuánto falta para cubrir el total y por qué está deshabilitado "Cobrar".
  const faltante = esEfectivo && montoPagado !== "" && montoOk
    ? Math.max(0, totalConIva - montoIngresado)
    : 0;
  const ayudaCobro = carrito.length === 0
    ? "Agregá productos para habilitar el cobro."
    : !montoTransferenciaOk
      ? "Ingresá el monto de la transferencia (hasta el total)."
      : esEfectivo && !puedeConfirmar
        ? "Ingresá un monto recibido igual o mayor al total."
        : null;

  const agregarProducto = useCallback((producto, cantidad) => {
    const stock = parseStockDisponible(producto);
    const precio = parsePrecioVenta(producto);
    const nombre = producto?.nombre || producto?.codigoBarras || "El producto";
    // Validaciones de catálogo: inactivo, sin precio vigente, sin stock.
    if (producto?.activo === false) {
      mostrarAviso({
        titulo: "Producto inactivo",
        texto: <> <span className="font-medium text-[var(--text-1)]">{nombre}</span> está inactivo y no está habilitado para la venta.</>,
        tone: "red",
        icono: "alerta",
      });
      return;
    }
    if (precio <= 0) {
      mostrarAviso({
        titulo: "Sin precio vigente",
        texto: <><span className="font-medium text-[var(--text-1)]">{nombre}</span> no tiene precio de venta vigente. Cargalo en Inventario → Precios.</>,
        tone: "red",
        icono: "alerta",
      });
      return;
    }
    if (stock <= 0) {
      mostrarAviso({
        titulo: "Sin stock",
        texto: <><span className="font-medium text-[var(--text-1)]">{nombre}</span> no tiene stock disponible.</>,
        tone: "red",
        icono: "alerta",
      });
      return;
    }
    const admiteDec = productoAdmiteDecimales(producto);
    // El back exige cantidad >= 0.01 (DetalleFacturaVentaRequest).
    const min = admiteDec ? CANTIDAD_MINIMA_KG : 1;
    const base = Number(String(cantidad ?? "").replace(",", "."));
    // Cantidad ausente/negativa/no numérica: no se agrega nada.
    if (!Number.isFinite(base) || base <= 0) return;
    const q = Math.min(Math.max(min, admiteDec ? Math.floor(base * 100) / 100 : Math.trunc(base)), stock);
    // Stock truncado a 0.01 o menos: no se puede vender una cantidad válida.
    if (!Number.isFinite(q) || q < min) {
      mostrarAviso({
        titulo: "Stock insuficiente",
        texto: <><span className="font-medium text-[var(--text-1)]">{nombre}</span> no alcanza el mínimo vendible ({min} {unidadCorta(producto)}).</>,
        tone: "amber",
        icono: "alerta",
      });
      return;
    }
    setErrorGlobal(null);
    setCarrito((prev) => {
      const idx = prev.findIndex((l) => l.productoId === producto.id);
      // Producto ya en el carrito: se SUMA la cantidad (segundo escaneo del
      // mismo código = +1, tercero = +2…), siempre respetando el stock.
      if (idx !== -1) {
        const line = prev[idx];
        // Redondeo a 2 decimales (kg) para evitar polvo flotante tipo 0.30000000000000004.
        const nc = Math.min(Math.round((line.cantidad + q) * 100) / 100, stock);
        if (nc === line.cantidad) {
          // Tope: el carrito ya acumuló todo el stock disponible del producto.
          mostrarAviso({
            titulo: "Stock al máximo en el carrito",
            texto: <><span className="font-medium text-[var(--text-1)]">{nombre}</span> ya suma {line.cantidad} y solo hay {stock} disponible.</>,
            tone: "amber",
            icono: "alerta",
          });
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...line, cantidad: nc, precioUnitario: precio, stockDisponible: stock };
        return next;
      }
      const line = construirLineaCarrito(producto);
      line.cantidad = q;
      return [...prev, line];
    });
  }, [mostrarAviso]);

  const handleCambiarCantidad = useCallback((productoId, raw) => {
    setCarrito((prev) => prev.map((line) => {
      if (line.productoId !== productoId) return line;
      const admiteDec = productoAdmiteDecimales(line);
      // Rechaza vacío, NaN y negativos en lugar de "clampearlos": un pegado de
      // "-2" no debe convertirse en 0.01 kg ni en 1 unidad.
      const v = admiteDec
        ? Math.round(Number(String(raw ?? "").trim().replace(",", ".")) * 100) / 100
        : Math.trunc(Number(raw));
      const min = admiteDec ? CANTIDAD_MINIMA_KG : 1;
      if (!Number.isFinite(v) || v < min) return line;
      const stock = Number(line.stockDisponible);
      if (!Number.isFinite(stock) || stock < min) return line;
      const q = Math.min(v, stock);
      return { ...line, cantidad: q };
    }));
  }, []);

  const handleEliminar = useCallback((productoId) => {
    setCarrito((prev) => prev.filter((l) => l.productoId !== productoId));
    setEditandoCantidad(null);
  }, []);

  const handleCancelarTodo = useCallback(() => {
    setCarrito([]);
    setCliente(null);
    setMontoPagado("");
    setMontoTransferencia("");
    setErrorGlobal(null);
    setEditandoCantidad(null);
    focusSearch();
  }, [focusSearch]);

  // Alta rápida de cliente: abre el modal sin salir del POS (carrito intacto).
  const abrirNuevoCliente = useCallback((prefill) => {
    setMostrarClientes(false);
    setNuevoCliente({ prefill: prefill ?? "" });
  }, []);

  const handleClienteCreado = useCallback((creado) => {
    setNuevoCliente(null);
    setClienteQuery("");
    if (creado) setCliente(creado);
  }, []);

  // Descartar el borrador restaurado: mismo efecto que "Vaciar".
  const descartarBorrador = useCallback(() => {
    handleCancelarTodo();
    setBorradorAviso(false);
  }, [handleCancelarTodo]);

  const seleccionarCliente = useCallback((c) => {
    // Clientes inactivos no pueden asignarse a la venta: se avisa con un popup.
    if (c?.activo === false) {
      setClienteInactivo({ nombre: labelCliente(c) });
      setClienteQuery("");
      setMostrarClientes(false);
      return;
    }
    setCliente(c);
    setClienteQuery("");
    setMostrarClientes(false);
  }, []);

  const quitarCliente = useCallback(() => {
    setCliente(null);
    setClienteQuery("");
  }, []);

  const handleSearchKeyDown = useCallback(async (e) => {
    if (e.key !== "Enter") return;
    const t = search.trim();
    if (!t) return;
    e.preventDefault();
    setErrorGlobal(null);

    const parsed = parseBarcodeInput(t);
    if (parsed) {
      try {
        const p = await getProductoByCodigo(parsed.barcode);
        if (p) {
          seleccionJustoAhoraRef.current = true;
          agregarProducto(p, parsed.quantity);
          setSearch(""); setMostrarDropdown(false); focusSearch();
        } else {
          // Escaneo sin match: aviso efímero + campo listo para el próximo scan
          // (el input se limpia solo; el banner rojo queda para errores reales).
          mostrarAvisoScan(parsed.barcode);
          setSearch("");
          focusSearch();
        }
      } catch (err) { setErrorGlobal(apiErrorMessage(err) || "Error al buscar por código."); }
      return;
    }

    if (productosFiltrados.length === 1) {
      seleccionJustoAhoraRef.current = true;
      agregarProducto(productosFiltrados[0], 1);
      setSearch("");
      setMostrarDropdown(false);
      focusSearch();
    }
  }, [search, productosFiltrados, agregarProducto, focusSearch, mostrarAvisoScan]);

  const handleGlobalKeyDown = useCallback((e) => {
    const isInput = e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA" || e.target?.tagName === "SELECT";
    const key = e.key;

    if (key === "F6") {
      e.preventDefault();
      const c = carritoRef.current;
      const t = totalRef.current;
      if (c.length > 0 && t > 0) {
        setFormaPago(FORMA_PAGO_EFECTIVO);
        // Guaraníes sin decimales: el efectivo se carga con enteros.
        setMontoPagado(String(Math.ceil(t)));
      }
      return;
    }
    if (key === "F7") { e.preventDefault(); setFormaPago(FORMA_PAGO_EFECTIVO); return; }
    if (key === "F8") { e.preventDefault(); setFormaPago(FORMA_PAGO_TRANSFERENCIA); return; }
    if (key === "F9") {
      e.preventDefault();
      if (puedeConfirmar && !confirmando) confirmarRef.current?.();
      return;
    }
    if (key === "Enter") {
      // Cobrar con Enter (convención de POS). Excepciones: en el buscador de
      // productos CON texto, Enter agrega el producto (lo maneja el propio
      // input); en el buscador de clientes, Enter no cobra (flujo de clientes).
      const id = e.target?.id;
      if (id === "venta-buscar" && searchStringRef.current?.trim()) return;
      if (id === "venta-cliente") return;
      if (puedeConfirmar && !confirmando) { e.preventDefault(); confirmarRef.current?.(); }
      return;
    }
    if (key === "Delete" && !isInput) {
      e.preventDefault();
      const c = carritoRef.current;
      if (c.length > 0) handleEliminar(c[c.length - 1].productoId);
      return;
    }
    if (key === "Escape") {
      if (editandoRef.current !== null) { setEditandoCantidad(null); return; }
      if (searchStringRef.current) { setSearch(""); return; }
      if (carritoRef.current.length > 0) { handleCancelarTodo(); return; }
    }
  }, [puedeConfirmar, confirmando, handleEliminar, handleCancelarTodo]);

  useEffect(() => {
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [handleGlobalKeyDown]);

  // Cierre de una venta registrada contra el backend: limpia el carrito, arma el
  // comprobante imprimible y refresca el catálogo. El número de factura y el
  // timbrado vienen del back; acá no se persiste nada en el navegador.
  const finalizarVenta = useCallback(async ({ numFactura, timbradoInfo, fechaVenta }) => {
    const snap = carrito.map((l) => ({ ...l }));
    const cliSnap = cliente;
    const mixtoSnap = esMixto
      ? { efectivo: efectivoMixto, transferencia: Math.round(montoTransferenciaNum ?? 0) }
      : null;
    // Reset completo del cobro (la forma de pago vuelve a Efectivo, el valor
    // más común en un POS, con menos esfuerzo para la siguiente venta).
    setCarrito([]); setMontoPagado(""); setMontoTransferencia(""); setCliente(null); setEditandoCantidad(null);
    setFormaPago(FORMA_PAGO_EFECTIVO);
    await cargarProductos();
    const datosTicket = {
      idComprobante: `${Date.now()}-${numFactura}`,
      // fechaVenta viene del back (fechaCreacion, con hora); fallback: hoy local
      fecha: fechaVenta || hoyISO(),
      numero: numFactura,
      cliente: cliSnap,
      lineas: snap,
      total: totalConIva,
      montoPagado: montoNum,
      // Pago múltiple: el ticket imprime el desglose Efectivo + Transferencia.
      montoMixto: mixtoSnap,
      cambio,
      tipo: "CONTADO",
      formaPago,
      formaPagoLabel: labelFormaPago(formaPago),
      timbrado: timbradoInfo ?? null,
      ...(empresaConfig || {}),
      empresaNombreComercial: empresaConfig?.nombreComercial || empresaConfig?.razonSocial,
      empresaRazonSocial: empresaConfig?.razonSocial,
      empresaRuc: empresaConfig?.ruc,
      empresaDireccion: empresaConfig?.direccion,
      empresaTelefono: empresaConfig?.telefono,
      empresaCiudad: empresaConfig?.ciudad,
      empresaEmail: empresaConfig?.email,
      empresaPieTicket: empresaConfig?.pieTicket,
    };
    setDatosImpresion(guardarUltimaVenta(datosTicket) ?? datosTicket);
    setMostrarTicket(true);
    try {
      await printVenta(datosTicket);
      setErrorImpresion(null);
    } catch (e) {
      console.warn("[VENTA] No se pudo imprimir directamente:", e);
      // Mensaje visible en el ticket: motivo + qué revisar.
      setErrorImpresion(
        `${e?.message || "Error de impresión."} Verificá que la térmica esté instalada en el sistema y que QZ Tray esté abierto.`
      );
    }
    focusSearch();
  }, [carrito, cliente, totalConIva, montoNum, cambio, formaPago, esMixto, montoTransferenciaNum, efectivoMixto, cargarProductos, focusSearch, empresaConfig]);

  const handleConfirmar = useCallback(async () => {
    if (!puedeConfirmar) return;
    // Red de seguridad: nunca enviar líneas con cantidad no finita, <= 0 o por
    // debajo del mínimo del back (0.01).
    const lineaInvalida = carrito.find((l) => {
      const n = Number(l.cantidad);
      return !Number.isFinite(n) || n < CANTIDAD_MINIMA_KG;
    });
    if (lineaInvalida) {
      setErrorGlobal(`La cantidad de “${lineaInvalida.nombre}” no es válida. Revisá el carrito antes de cobrar.`);
      return;
    }
    setConfirmando(true);
    setErrorGlobal(null);
    // Doble control de vigencia justo antes de enviar: si el timbrado llegó a
    // su fecha límite (o no hay vigente), bloquea y no se envía la venta.
    const vig = await rechequearTimbrado();
    if (vig.estado !== "ok") {
      setConfirmando(false);
      return;
    }
    // El back toma el precio vigente de cada producto (IVA incluido), calcula el
    // IVA por tasa, descuenta stock y asigna la fecha de emisión (no se envía:
    // el back usa su fecha local, evitando desfases de zona horaria del navegador).
    const payload = {
      idCliente: cliente?.idCliente ?? cliente?.id ?? undefined,
      detalles: carrito.map((l) => ({ idProducto: l.productoId, cantidad: l.cantidad })),
    };
    try {
      const data = await registrarVentaFactura(payload);
      // El back asigna el número de factura y el timbrado de venta vigente.
      // La vigencia (inicio/fin) no viene en la respuesta de la venta y se
      // consulta aparte: si falla, el ticket muestra solo el número.
      const numFactura = data?.numeroFactura ?? data?.numero_factura;
      let timbradoInfo = data?.numeroTimbrado ? { numeroTimbrado: data.numeroTimbrado } : null;
      try {
        // Disponibilidad por fecha (independiente del flag activo del back).
        const vig = await getTimbradoVentaPorFecha(data?.fechaEmision || hoyISO());
        const t = vig?.data ?? null;
        if (t?.numeroTimbrado) {
          timbradoInfo = {
            numeroTimbrado: t.numeroTimbrado,
            fechaInicio: t.fechaInicio ?? null,
            fechaVencimiento: t.fechaVencimiento ?? null,
          };
        }
      } catch { /* sin vigencia disponible */ }
      // fechaCreacion del back trae fecha + hora (LocalDateTime del servidor)
      const fechaVenta = data?.fechaCreacion ?? data?.fechaEmision ?? null;
      // Si el pago es por transferencia, se registra la transferencia vinculada
      // a la factura junto con el control de pago (VentaPendiente del back).
      // Best-effort: si falla, la venta queda registrada igual.
      // MIXTO: efectivo + transferencia deben sumar el total; el efectivo
      // se recibió exacto en el mostrador (vuelto 0, el back lo calcula).
      const montoTransfer = esMixto ? Math.round(montoTransferenciaNum) : null;
      const registrarTransferencia =
        (formaPago === FORMA_PAGO_TRANSFERENCIA || (esMixto && montoTransfer > 0)) &&
        data?.idFacturaVenta;
      if (registrarTransferencia) {
        try {
          await crearTransferenciaVenta({
            idFacturaVenta: data.idFacturaVenta,
            formaPago: esMixto ? "MIXTO" : "TRANSFERENCIA",
            monto: esMixto ? montoTransfer : totalConIva,
            montoEfectivo: esMixto ? Math.round(totalConIva - montoTransfer) : undefined,
            efectivoRecibido: esMixto ? Math.round(totalConIva - montoTransfer) : undefined,
            observacion: `Venta ${numFactura || "—"}`,
          });
        } catch (e) {
          console.warn("[VENTA] No se pudo registrar la transferencia:", e?.message || e);
        }
        // El badge de pendientes puede cambiar con esta venta
        cargarPendientesCount();
      }
      await finalizarVenta({ numFactura, timbradoInfo, fechaVenta });
    } catch (err) {
      // Sin fallback local: se muestra el error tal cual lo responde el back
      // (p. ej. 409 TIMBRADO_VENTA_NO_VIGENTE si no hay timbrado de venta).
      setErrorGlobal(apiErrorMessage(err) || "No se pudo registrar la venta.");
    } finally { setConfirmando(false); }
  }, [puedeConfirmar, cliente, carrito, finalizarVenta, rechequearTimbrado, formaPago, esMixto, montoTransferenciaNum, totalConIva, cargarPendientesCount]);

  confirmarRef.current = handleConfirmar;

  // Reimpresión del último ticket (si la impresora falló en el primer intento):
  // datosImpresion se hidrata desde sessionStorage y puede venir null.
  const [reimprimiendo, setReimprimiendo] = useState(false);
  const [errorImpresion, setErrorImpresion] = useState(null);
  const reimprimirTicket = useCallback(async () => {
    if (!datosImpresion || reimprimiendo) return;
    setReimprimiendo(true);
    setErrorGlobal(null);
    try {
      await printVenta(datosImpresion);
      setErrorImpresion(null);
    } catch (e) {
      console.warn("[VENTA] Reimpresión fallida:", e);
      setErrorImpresion(
        `${e?.message || "Error de impresión."} Verificá que la térmica esté instalada en el sistema y que QZ Tray esté abierto.`
      );
    } finally { setReimprimiendo(false); }
  }, [datosImpresion, reimprimiendo]);

  // Selección de impresora desde el ticket: queda guardada para las próximas.
  const elegirImpresora = useCallback(async (nombre) => {
    try { localStorage.setItem("despensa_qz_printer", nombre); } catch { /* sin persistencia */ }
    setErrorImpresion(null);
    await verificarImpresora();
  }, [verificarImpresora]);

  return (
    <div className="flex h-full flex-col overflow-hidden px-6 pt-6">
      {/* Encabezado estándar (PageHeader) */}
      <div className="shrink-0">
        <PageHeader
          backTo="/ventas"
          title="Nueva venta"
          right={
            <button
              type="button"
              onClick={verificarImpresora}
              title="Estado de la impresora térmica. Clic para re-verificar."
              aria-label="Estado de la impresora"
              className="flex items-center gap-1.5 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-xs text-[var(--text-2)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]"
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${
                estadoPrinter.cargando
                  ? "bg-[var(--text-3)]"
                  : !estadoPrinter.qzConectado
                    ? "bg-red-400"
                    : estadoPrinter.impresora
                      ? "bg-[var(--accent)]"
                      : "bg-amber-400"
              }`} />
              {estadoPrinter.cargando
                ? "Impresora: verificando…"
                : !estadoPrinter.qzConectado
                  ? "Impresora no conectada"
                  : estadoPrinter.impresora
                    ? `Impresora lista: ${estadoPrinter.impresora}`
                    : "Sin impresora instalada"}
            </button>
          }
        />
      </div>

      {errorGlobal && (
        <div role="alert"
          className="mb-3 flex shrink-0 items-start gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-1.5 text-sm text-[var(--state-red)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{errorGlobal}</span>
          <button type="button" onClick={() => setErrorGlobal(null)} aria-label="Cerrar aviso"
            className="rounded-none p-0.5 text-[var(--state-red)]/70 transition-colors hover:text-[var(--state-red)]">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-5 pb-5">
        {/* ───────── Columna izquierda: búsqueda + carrito ───────── */}
        <section className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex shrink-0 items-start gap-3">
            <div className="relative min-w-0 flex-1" ref={dropdownRef}>
              <label htmlFor="venta-buscar" className={`${LABEL} mb-2 block`}>Productos</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[var(--text-3)]" />
                <input
                  id="venta-buscar"
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={loading ? "Cargando productos…" : "Escanear código de barras o buscar por nombre…"}
                  disabled={loading}
                  autoFocus
                  autoComplete="off"
                  className="h-12 w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] pl-11 pr-24 text-base text-[var(--text-1)] outline-none transition-colors placeholder:text-[var(--text-4)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-dim)] disabled:opacity-50"
                  onFocus={() => {
                    if (seleccionJustoAhoraRef.current) {
                      seleccionJustoAhoraRef.current = false;
                      setMostrarDropdown(false);
                    } else {
                      setMostrarDropdown(true);
                    }
                  }}
                />
                <div className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-xs text-[var(--text-3)]">
                  {search
                    ? <><Kbd>Enter</Kbd> agrega</>
                    : <Barcode className="h-5 w-5 text-[var(--text-4)]" />}
                </div>
              </div>

              {mostrarDropdown && productosFiltrados.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-[var(--shadow-panel)]">
                  {productosFiltrados.map((p) => {
                    const precio = parsePrecioVenta(p);
                    const stock = parseStockDisponible(p);
                    const pesable = esProductoPesable(p);
                    const sinStock = stock <= 0;
                    const inactivo = p.activo === false;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={sinStock || inactivo}
                        // onMouseDown + preventDefault: el clic no roba el foco
                        // al buscador, así que el puntero queda en el campo.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { seleccionJustoAhoraRef.current = true; agregarProducto(p, 1); setSearch(""); setMostrarDropdown(false); focusSearch(); }}
                        className="flex w-full items-center gap-3 border-b border-[var(--border)] px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[var(--bg-hover)] disabled:pointer-events-none disabled:opacity-40">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none border border-[var(--border)] bg-[var(--bg-hover)]">
                          {pesable
                            ? <Scale className="h-4 w-4 text-[var(--cyan)]" />
                            : <Package className="h-4 w-4 text-[var(--accent-orange)]" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[var(--text-1)] first-letter:uppercase">{p.nombre}</p>
                          <p className="text-xs text-[var(--text-3)]">
                            {productoAdmiteDecimales(p) ? `${formatMoney(precio)}/${unidadCorta(p)}` : formatMoney(precio)}
                          </p>
                        </div>
                        {inactivo
                          ? <span className="rounded-full bg-[var(--state-amber-dim)] px-2 py-0.5 text-xs text-[var(--state-amber)]">Inactivo</span>
                          : sinStock
                            ? <span className="rounded-full bg-[var(--state-red-dim)] px-2 py-0.5 text-xs text-[var(--state-red)]">Sin stock</span>
                            : <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--text-2)]" style={MONO}>{stock} {unidadCorta(p)}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Buscador de cliente: 30% de la fila; el sobrante queda para Productos */}
            <div className="relative w-[30%] shrink-0" ref={clienteDropdownRef}>
              <label htmlFor="venta-cliente" className={`${LABEL} mb-2 block`}>Cliente</label>
              {cliente ? (
                <div className="flex h-12 items-center justify-between gap-2 rounded-none border border-[var(--border-accent)] bg-[var(--accent-dim)] px-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-1)]">{labelCliente(cliente)}</p>
                    {docCliente(cliente) && <p className="truncate text-xs text-[var(--text-3)]">{docCliente(cliente)}</p>}
                  </div>
                  <button type="button" onClick={quitarCliente} aria-label="Quitar cliente"
                    className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-3)]" />
                    <input
                      id="venta-cliente"
                      type="text"
                      value={clienteQuery}
                      onChange={(e) => { setClienteQuery(e.target.value); setMostrarClientes(true); }}
                      onFocus={() => setMostrarClientes(true)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") { e.stopPropagation(); setMostrarClientes(false); setClienteQuery(""); }
                      }}
                      placeholder="Buscar por nombre o documento…"
                      autoComplete="off"
                      className="h-12 w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] pl-9 pr-3 text-sm text-[var(--text-1)] outline-none transition-colors placeholder:text-[var(--text-4)] focus:border-[var(--accent)]"
                    />
                  </div>
                  {mostrarClientes && (
                    <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-[var(--shadow-panel)]">
                      {cargandoClientes && (
                        <p className="px-4 py-3 text-sm text-[var(--text-3)]">Buscando…</p>
                      )}
                      {!cargandoClientes && clientesOpciones.length === 0 && (
                        <p className="px-4 py-3 text-sm text-[var(--text-3)]">
                          Sin resultados para “{clienteQuery.trim()}”.
                        </p>
                      )}
                      {!cargandoClientes && clientesOpciones.map((c) => (
                        <button key={c.id ?? c.idCliente} type="button" onClick={() => seleccionarCliente(c)}
                          title={c?.activo === false ? "Cliente inactivo: no se puede asignar a la venta" : undefined}
                          className={`flex w-full items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5 text-left transition-colors last:border-b-0 hover:bg-[var(--bg-hover)] ${c?.activo === false ? "opacity-50" : ""}`}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-[var(--text-1)]">{labelCliente(c)}</span>
                            {docCliente(c) && <span className="block truncate text-xs text-[var(--text-3)]">{docCliente(c)}</span>}
                          </span>
                          {c?.activo === false && (
                            <span className="shrink-0 rounded-full bg-[var(--state-red-dim)] px-2 py-0.5 text-[10px] text-[var(--state-red)]">Inactivo</span>
                          )}
                        </button>
                      ))}
                      {/* Alta rápida: si el cliente no está en la agenda, se crea
                          desde el POS sin perder el carrito ni el pago cargado. */}
                      {!cargandoClientes && (
                        <button
                          type="button"
                          onClick={() => abrirNuevoCliente(clienteQuery)}
                          className="flex w-full items-center gap-2 border-t border-[var(--border)] px-4 py-2.5 text-left text-sm font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--bg-hover)]"
                        >
                          <UserPlus className="h-4 w-4 shrink-0" />
                          <span className="truncate">
                            Crear cliente nuevo{clienteQuery.trim() ? `: “${clienteQuery.trim()}”` : ""}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Aviso: borrador de venta restaurado */}
          {borradorAviso && (
            <div className={`${CARD} flex items-center gap-2 px-4 py-2`}>
              <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-2)]">
                Venta en curso restaurada (carrito, cliente y pago).
              </span>
              <button
                type="button"
                onClick={descartarBorrador}
                className="shrink-0 rounded-none px-2 py-1 text-xs font-medium text-[var(--state-red)] transition-colors hover:bg-[var(--state-red-dim)]"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => setBorradorAviso(false)}
                aria-label="Cerrar aviso"
                className="shrink-0 rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Carrito */}
          <div className={`${CARD} flex min-h-0 flex-1 flex-col overflow-hidden`}>
            <div className="flex shrink-0 items-center justify-between px-5 py-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-[var(--accent-text)]" />
                <h2 className="text-sm font-medium text-[var(--text-1)]">Carrito</h2>
                {carrito.length > 0 && (
                  <span className="rounded-full bg-[var(--accent-dim)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-text)]">
                    {carrito.length}
                  </span>
                )}
              </div>
              {carrito.length > 0 && (
                <button type="button" onClick={handleCancelarTodo} title="Esc"
                  className="flex items-center gap-1.5 rounded-none px-2.5 py-1.5 text-xs text-[var(--text-3)] transition-colors hover:bg-[var(--state-red-dim)] hover:text-[var(--state-red)]">
                  <RotateCcw className="h-3.5 w-3.5" />
                  Vaciar
                </button>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
              {carrito.length === 0 ? (
                <div className="flex h-full min-h-40 flex-col items-center justify-center rounded-none border border-dashed border-[var(--border)] px-6 text-center">
                  <ShoppingCart className="mb-3 h-8 w-8 text-[var(--text-4)]" />
                  <p className="text-sm text-[var(--text-3)]">Todavía no agregaste productos a esta venta.</p>
                  <p className="mt-1 text-xs text-[var(--text-4)]">
                    Escaneá un código o buscá por nombre. Con <span style={MONO}>3*código</span> cargás varias unidades.
                  </p>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-[0.14em] text-[var(--text-3)]">
                      <th scope="col" className={`${TH} w-10 text-center`}>#</th>
                      <th scope="col" className={`${TH} text-left`}>Producto</th>
                      <th scope="col" className={`${TH} w-36 text-center`}>Cantidad</th>
                      <th scope="col" className={`${TH} w-32 text-right`}>Precio</th>
                      <th scope="col" className={`${TH} w-36 text-right`}>Importe</th>
                      <th scope="col" className={`${TH} w-12`}><span className="sr-only">Quitar</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {carrito.map((line, idx) => {
                      const pesable = esProductoPesable(line);
                      const sub = line.precioUnitario * line.cantidad;
                      const editando = editandoCantidad === line.productoId;
                      return (
                        <tr key={line.productoId} className="border-t border-[var(--border)] transition-colors hover:bg-[var(--bg-subtle)]">
                          <td className="px-2 py-3.5 text-center text-xs text-[var(--text-4)]" style={MONO}>{idx + 1}</td>
                          <td className="w-full max-w-0 px-2 py-3.5">
                            <div className="flex items-center gap-2">
                              {pesable
                                ? <Scale className="h-4 w-4 shrink-0 text-[var(--cyan)]" aria-label="Producto pesable (kg)" />
                                : <Package className="h-4 w-4 shrink-0 text-[var(--accent-orange)]" aria-label="Producto por unidad" />}
                              <span className="block truncate text-base font-medium text-[var(--text-1)] first-letter:uppercase">{line.nombre}</span>
                            </div>
                          </td>
                          <td className="px-2 py-2 text-center">
                            {editando ? (
                              <div
                                ref={qtyInputRef}
                                className="text-center"
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === "Tab") setEditandoCantidad(null);
                                  e.stopPropagation();
                                }}
                              >
                                <CantidadInput
                                  unidadMedida={line.unidadMedida || ""}
                                  value={line.cantidad}
                                  max={line.stockDisponible}
                                  onChange={(v) => handleCambiarCantidad(line.productoId, v)}
                                  onBlur={() => setEditandoCantidad(null)}
                                  ariaLabel={`Cantidad de ${line.nombre}`}
                                  className="mx-auto w-20"
                                />
                              </div>
                            ) : (
                              <button type="button" onClick={() => setEditandoCantidad(line.productoId)} title="Editar cantidad"
                                className="whitespace-nowrap rounded-none px-3 py-1.5 text-base text-[var(--text-2)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]"
                                style={MONO}>
                                {line.cantidad} {unidadCorta(line)}
                              </button>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3.5 text-right text-base tabular-nums text-[var(--text-2)]">
                            {formatMoney(line.precioUnitario)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-3.5 text-right text-base font-semibold tabular-nums text-[var(--text-1)]">
                            {formatMoney(sub)}
                          </td>
                          <td className="px-1 py-2 text-right">
                            <button type="button" onClick={() => handleEliminar(line.productoId)}
                              title="Quitar" aria-label={`Quitar ${line.nombre}`}
                              className="rounded-none p-2 text-[var(--text-4)] transition-colors hover:bg-[var(--state-red-dim)] hover:text-[var(--state-red)] focus-visible:text-[var(--state-red)]">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[var(--border)] px-5 py-2.5 text-xs text-[var(--text-3)]">
              {ATAJOS.map(([tecla, desc]) => (
                <span key={tecla} className="flex items-center gap-1.5">
                  <Kbd>{tecla}</Kbd>{desc}
                </span>
              ))}

              {/* Transferencias pendientes: esquina derecha
                  de la franja de atajos, cerca del flujo de dinero */}
              <button type="button" onClick={() => setShowTransferencias(true)}
                title="Transferencias pendientes"
                aria-label="Transferencias pendientes"
                className="relative ml-auto flex items-center gap-2 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]">
                <ClipboardList className="h-3.5 w-3.5" />
                Transferencias
                {pendientesCount != null && pendientesCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-black">
                    {pendientesCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* ───────── Columna derecha: cobro ───────── */}
        <aside className={`${CARD} flex w-[440px] shrink-0 flex-col`}>
          <div className="px-4 pb-3 pt-4">
            <p className={LABEL}>Total a cobrar</p>
            <p className="mt-1 text-3xl font-semibold leading-none tracking-tight text-[var(--accent-text)]" style={MONO}>
              {formatMoney(totalConIva)}
            </p>
          </div>

          <div className="border-t border-[var(--border)] px-4 py-3">
            <p className={`${LABEL} mb-3`}>Forma de pago</p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Forma de pago">
              {[
                [FORMA_PAGO_EFECTIVO, "Efectivo", Banknote],
                [FORMA_PAGO_TRANSFERENCIA, "Transferencia", Landmark],
                [FORMA_PAGO_MIXTO, "Mixto", Coins],
              ].map(([codigo, texto, Icono]) => {
                const activo = formaPago === codigo;
                return (
                  <button key={codigo} type="button" aria-pressed={activo} onClick={() => setFormaPago(codigo)}
                    className={`flex items-center justify-center gap-1 whitespace-nowrap rounded-none border px-1.5 py-2 text-xs font-medium transition-colors sm:px-2 sm:text-sm ${
                      activo
                        ? "border-[var(--border-accent)] bg-[var(--accent-dim)] text-[var(--accent-text)]"
                        : "border-[var(--border)] bg-[var(--bg-field)] text-[var(--text-2)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]"
                    }`}>
                    <Icono className="h-4 w-4" />
                    <span className="truncate">{texto}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {esEfectivo ? (
            <div className="border-t border-[var(--border)] px-4 py-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="venta-recibido" className={`${LABEL} mb-2 block`}>Recibido</label>
                  <div className="flex h-11 items-center gap-2 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-2 transition-colors focus-within:border-[var(--accent)]">
                    <span className="text-sm text-[var(--text-3)] select-none">Gs.</span>
                    <input
                      id="venta-recibido"
                      type="text"
                      inputMode="numeric"
                      value={montoPagado}
                      onChange={(e) => setMontoPagado(soloDigitos(e.target.value))}
                      placeholder="0"
                      autoComplete="off"
                      className="flex-1 min-w-0 bg-transparent text-xl font-semibold text-[var(--text-1)] outline-none placeholder:text-[var(--text-4)]"
                      style={MONO}
                    />
                    <button type="button" onClick={() => setMontoPagado("")} title="Borrar recibido"
                      className="rounded-none p-1.5 text-[var(--text-4)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div>
                  <p className={`${LABEL} mb-2`}>{faltante > 0 ? "Falta" : "Vuelto"}</p>
                  <div
                    className={`flex h-11 items-center justify-end rounded-none border px-3 text-xl font-semibold ${
                      faltante > 0
                        ? "border-[var(--state-amber-dim)] bg-[var(--state-amber-dim)] text-[var(--state-amber)]"
                        : cambio > 0
                          ? "border-[var(--border-accent)] bg-[var(--accent-dim)] text-[var(--accent-text)]"
                          : "border-[var(--border)] bg-[var(--bg-field)] text-[var(--text-3)]"
                    }`}
                    style={MONO}>
                    {formatMoney(faltante > 0 ? faltante : cambio)}
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-5 gap-2">
                {QUICK_AMOUNTS.map((amt) => (
                  <button key={amt} type="button" onClick={() => setMontoPagado(String(amt))}
                    className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] py-1.5 text-sm font-medium text-[var(--text-2)] transition-colors hover:border-[var(--border-accent)] hover:text-[var(--text-1)]"
                    style={MONO}>
                    {amt / 1000}mil
                  </button>
                ))}
              </div>
              <button type="button" disabled={totalConIva <= 0} onClick={() => setMontoPagado(String(Math.ceil(totalConIva)))}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-none border border-[var(--border-accent)] bg-[var(--accent-dim)] py-2 text-sm font-semibold text-[var(--accent-text)] transition-all hover:brightness-125 disabled:pointer-events-none disabled:opacity-40">
                Monto exacto <Kbd>F6</Kbd>
              </button>
            </div>
          ) : (
            <div className="border-t border-[var(--border)] px-4 py-3 text-sm text-[var(--text-3)]">
              Se registra el cobro por el total exacto de la venta:{" "}
              <span className="text-[var(--text-2)]" style={MONO}>{formatMoney(totalConIva)}</span>.
            </div>
          )}

          {esMixto && (
            <div className="border-t border-[var(--border)] px-4 py-3 space-y-3">
              {/* Único input: monto que llega por transferencia */}
              <div>
                <label htmlFor="venta-mixto-transferencia" className={`${LABEL} mb-2 block`}>
                  Monto por transferencia
                </label>
                <div className="flex h-11 items-center gap-2 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-2 transition-colors focus-within:border-[var(--accent)]">
                  <span className="text-sm text-[var(--text-3)] select-none">Gs.</span>
                  <input
                    id="venta-mixto-transferencia"
                    type="text"
                    inputMode="numeric"
                    value={montoTransferencia}
                    onChange={(e) => setMontoTransferencia(soloDigitos(e.target.value))}
                    placeholder="0"
                    autoComplete="off"
                    className="flex-1 min-w-0 bg-transparent text-xl font-semibold text-[var(--text-1)] outline-none placeholder:text-[var(--text-4)]"
                    style={MONO}
                  />
                  <button
                    type="button"
                    onClick={() => setMontoTransferencia("")}
                    title="Borrar monto"
                    className="rounded-none p-1.5 text-[var(--text-4)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Efectivo derivado siempre al resto exacto */}
              <div>
                <p className={`${LABEL} mb-2`}>Efectivo (resto)</p>
                <div
                  className={`flex h-11 items-center justify-end rounded-none border px-3 text-xl font-semibold ${
                    montoTransferenciaOk
                      ? "border-[var(--border-accent)] bg-[var(--accent-dim)] text-[var(--accent-text)]"
                      : "border-[var(--state-amber-dim)] bg-[var(--state-amber-dim)] text-[var(--state-amber)]"
                  }`}
                  style={MONO}
                >
                  {formatMoney(efectivoMixto)}
                </div>
              </div>

              {Number.isFinite(montoTransferenciaNum) && montoTransferenciaNum > totalConIva && (
                <p className="text-xs text-[var(--state-amber)]">
                  El monto de transferencia excede el total ({formatMoney(totalConIva)}).
                </p>
              )}
            </div>
          )}

          <div className="mt-auto border-t border-[var(--border)] px-4 py-3">
            <button type="button" disabled={!puedeConfirmar || confirmando} onClick={handleConfirmar}
              className="flex w-full items-center justify-center gap-2.5 rounded-none bg-[var(--accent)] py-3 text-base font-semibold text-black transition-colors hover:bg-[var(--accent-hover)] disabled:pointer-events-none disabled:opacity-40"
              style={{ boxShadow: puedeConfirmar ? "0 4px 20px var(--accent-glow)" : "none" }}>
              <Check className="h-5 w-5" strokeWidth={3} />
              {confirmando ? "Registrando…" : "Cobrar"}
              <Kbd tone="accent">Enter</Kbd>
            </button>
            {ayudaCobro && <p className="mt-2 text-center text-xs text-[var(--text-3)]">{ayudaCobro}</p>}
          </div>
        </aside>
      </div>

      {mostrarTicket && datosImpresion && (
        <TicketVenta
          datos={datosImpresion}
          onCerrar={() => {
            // Cerrar el ticket NO borra datosImpresion: queda disponible para
            // reimprimir desde el botón del propio ticket.
            setMostrarTicket(false);
            focusSearch();
          }}
          onReimprimir={reimprimirTicket}
          reimprimiendo={reimprimiendo}
          errorImpresion={errorImpresion}
          estadoImpresora={estadoPrinter}
          onElegirImpresora={elegirImpresora}
        />
      )}

      {/* Validación efímera (2 s): código sin match, producto inactivo, sin
          precio vigente o stock al máximo. Modal centrado, no bloquea el
          click (pointer-events-none): el operador sigue escaneando mientras
          se desvanecí. */}
      {avisoScan && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-0 z-[130] flex items-center justify-center bg-black/45 p-4"
        >
          <div className={`flex w-full max-w-sm items-start gap-4 rounded-none border p-5 shadow-2xl ${
            avisoScan.tone === "red"
              ? "border-red-500/40 bg-[var(--bg-panel)]"
              : "border-amber-400/40 bg-[var(--bg-panel)]"
          }`}>
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-none border ${
              avisoScan.tone === "red"
                ? "border-red-500/30 bg-[var(--state-red-dim)] text-[var(--state-red)]"
                : "border-[var(--state-amber-dim)] bg-[var(--state-amber-dim)] text-[var(--state-amber)]"
            }`}>
              {avisoScan.icono === "alerta"
                ? <AlertTriangle className="h-5 w-5" aria-hidden />
                : <Barcode className="h-5 w-5" aria-hidden />}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className={`text-sm font-semibold ${
                avisoScan.tone === "red" ? "text-[var(--state-red)]" : "text-[var(--state-amber)]"
              }`}
              >
                {avisoScan.titulo}
              </h2>
              <p className="text-sm text-[var(--text-2)]">{avisoScan.texto}</p>
            </div>
          </div>
        </div>
      )}

      {/* Bloqueo total: si ningún timbrado cubre la fecha de hoy no se puede
          vender. Solo desaparece cuando exista un timbrado vigente por fecha
          (re-chequeo automático). */}
      {timbradoEstado && timbradoEstado.estado !== "ok" && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Timbrado de venta no vigente"
            className="w-full max-w-md rounded-none border border-red-500/40 bg-[var(--bg-panel)] p-6 shadow-2xl"
          >
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-none border border-red-500/30 bg-[var(--state-red-dim)] text-[var(--state-red)]">
                <AlertTriangle className="h-6 w-6" aria-hidden />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <h2 className="text-base font-semibold text-[var(--state-red)]">
                  No hay timbrado de venta vigente
                </h2>
                <p className="text-sm text-[var(--text-2)]">
                  Para registrar ventas necesitás un timbrado cuyo período de vigencia
                  cubra la fecha de hoy.
                  {" "}Creá uno nuevo en{" "}
                  <Link to="/configuracion/comprobantes" className="font-semibold text-[var(--accent-text)] underline underline-offset-2 hover:opacity-80">
                    Configuración → Comprobantes
                  </Link>. La pantalla se desbloquea sola cuando haya un timbrado vigente.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {clienteInactivo && (        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setClienteInactivo(null)}>
          <div role="dialog" aria-modal="true" aria-label="Cliente inactivo"
            className="w-full max-w-sm rounded-none border border-[var(--state-amber-dim)] bg-[var(--bg-panel)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-none border border-[var(--state-amber-dim)] bg-[var(--state-amber-dim)] text-[var(--state-amber)]">
                <AlertTriangle className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-sm font-semibold text-[var(--state-amber)]">Cliente inactivo</h2>
                <p className="text-sm text-[var(--text-2)]">
                  <span className="font-medium text-[var(--text-1)]">{clienteInactivo.nombre}</span> está inactivo y no puede
                  asignarse a la venta. Reactivá el cliente desde <span className="text-[var(--text-1)]">Ventas → Clientes</span>.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button type="button" autoFocus onClick={() => setClienteInactivo(null)}
                className="rounded-none bg-[var(--bg-hover)] px-4 py-2 text-sm font-medium text-[var(--text-1)] transition-colors hover:bg-[var(--bg-hover)]">
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {showTransferencias && (
        <TransferenciasPendientesModal
          onCerrar={() => { setShowTransferencias(false); cargarPendientesCount(); }}
          onCambio={cargarPendientesCount}
        />
      )}

      {/* Alta rápida de cliente desde el POS: sin navegación, carrito intacto */}
      {nuevoCliente && (
        <ClienteRapidoModal
          abierto
          prefill={nuevoCliente.prefill}
          onCerrar={() => setNuevoCliente(null)}
          onCreado={handleClienteCreado}
        />
      )}
    </div>
  );
}

/* ───────── Modal: transferencias pendientes ───────── */

function TransferenciasPendientesModal({ onCerrar, onCambio }) {
  const [lista, setLista] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(null); // id en acción
  // Descartar es irreversible: pide confirmación (reduce el miedo a pulsarlo).
  const [descartarId, setDescartarId] = useState(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const lista = await getTransferenciasPorEstado("PENDIENTE");
      setLista(Array.isArray(lista) ? lista : []);
    } catch (e) {
      setError(apiErrorMessage(e) || "No se pudieron cargar las transferencias.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCerrar]);

  const accionar = async (id, accion) => {
    setOcupado(id);
    try {
      if (accion === "recibir") await recibirTransferenciaVenta(id);
      else await descartarTransferenciaVenta(id);
      await cargar();
      onCambio?.();
      if (accion === "descartar") {
        // Regla del back: descartar anula la venta y reintegra el stock.
        setAviso("Transferencia descartada: la venta quedó anulada y el stock volvió al inventario.");
      }
    } catch (e) {
      setError(apiErrorMessage(e) || "No se pudo actualizar la transferencia.");
    } finally {
      setOcupado(null);
    }
  };

  const fmtF = (v) => {
    const s = String(v ?? "");
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? s
      : d.toLocaleString("es-PY", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  // Más reciente arriba: las últimas cobradas por transferencia quedan a la vista.
  const ordenada = useMemo(
    () => [...lista].sort((a, b) => String(b?.fechaCreacion ?? "").localeCompare(String(a?.fechaCreacion ?? ""))),
    [lista]
  );
  const totalPendiente = ordenada.reduce((acc, t) => acc + (Number(t?.monto) || 0), 0);

  return (
    <div className="fixed inset-0 z-[105] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Transferencias pendientes"
        className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-1)]">
            <ClipboardList className="h-4 w-4 text-[var(--text-3)]" />
            Transferencias pendientes
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {cargando ? (
            <SkeletonLines rows={4} className="h-14 w-full" />
          ) : error ? (
            <div className="flex items-center gap-2 rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
            </div>
          ) : (
            <>
              {aviso && (
                <div className="mb-3 flex items-center gap-2 rounded-none border border-[var(--border-accent)] bg-[var(--accent-dim)] px-4 py-2.5 text-sm text-[var(--accent-text)]">
                  <CheckCircle className="h-4 w-4 shrink-0" /> {aviso}
                </div>
              )}
              {lista.length === 0 ? (
                <p className="py-10 text-center text-sm text-[var(--text-3)]">
                  Sin transferencias pendientes.
                </p>
              ) : (
            <div className="space-y-2.5">
              {ordenada.map((t) => {
                // La transferencia paga la factura: si el monto difiere del total
                // de la factura, se muestra el faltante/sobra de forma explícita.
                const totalFactura = Number(t?.totalFactura);
                const monto = Number(t?.monto) || 0;
                const difiere = Number.isFinite(totalFactura) && Math.abs(totalFactura - monto) >= 1;
                return (
                  <div key={t.idTransferenciaVenta}
                    className="rounded-none border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      {/* Columna izquierda: identificación */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="flex flex-wrap items-baseline gap-x-2.5">
                          <span className="font-medium tabular-nums text-[var(--text-1)]" style={MONO}>
                            {t.numeroFactura || `Factura #${t.idFacturaVenta}`}
                          </span>
                          <span className="truncate text-xs text-[var(--text-2)]" title={t.nombreCliente || "Sin Nombre"}>
                            {t.nombreCliente || "Sin Nombre"}
                          </span>
                        </p>
                        <p className="text-[11px] text-[var(--text-3)]">
                          Registrada: <span className="whitespace-nowrap">{fmtF(t.fechaCreacion)}</span>
                          {t.usuarioRegistro ? <span> · por {t.usuarioRegistro}</span> : null}
                        </p>
                        {difiere ? (
                          <p className="flex items-center gap-1 text-[11px] text-[var(--state-amber)]">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            Total factura: {formatMoney(totalFactura)} (dif. {formatMoney(totalFactura - monto)})
                          </p>
                        ) : null}
                      </div>

                      {/* Fila derecha: monto + acciones en una sola línea */}
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-base font-bold tabular-nums text-[var(--accent-text)]" style={MONO}>
                          {formatMoney(monto)}
                        </span>
                        <button type="button" disabled={ocupado != null}
                          onClick={() => setDescartarId(t.idTransferenciaVenta)}
                          className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)] transition-colors hover:border-red-500/40 hover:text-[var(--state-red)] disabled:opacity-40">
                          Descartar
                        </button>
                        <button type="button" disabled={ocupado != null}
                          onClick={() => accionar(t.idTransferenciaVenta, "recibir")}
                          className="rounded-none bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40">
                          {ocupado === t.idTransferenciaVenta ? "Procesando…" : "Recibir"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-[var(--border)] px-5 py-3">
          <div className="flex items-baseline gap-3">
            <span className="text-xs text-[var(--text-3)]">
              {lista.length} pendiente{lista.length === 1 ? "" : "s"}
            </span>
            {lista.length > 0 && (
              <span className="text-xs text-[var(--text-3)]">
                Total a recibir:{" "}
                <span className="font-semibold tabular-nums text-[var(--accent-text)]" style={MONO}>
                  {formatMoney(totalPendiente)}
                </span>
              </span>
            )}
          </div>
          <button type="button" onClick={onCerrar}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]">
            Cerrar
          </button>
        </div>

        {/* Confirmación: descartar anula la venta y revierte el stock */}
        {descartarId != null && (
          <ConfirmModal
            abierto
            titulo="Descartar transferencia"
            mensaje={
              (() => {
                const t = lista.find((x) => x.idTransferenciaVenta === descartarId);
                const fact = t?.numeroFactura || (t?.idFacturaVenta ? `Factura #${t.idFacturaVenta}` : "");
                return `¿Descartar la transferencia${fact ? ` de ${fact}` : ""}? Se anulará la venta completa y se devolverá el stock. Si el cliente paga todo en efectivo, registrá una nueva venta.`;
              })()
            }
            confirmarLabel="Descartar y anular"
            confirmarClass="bg-red-500 text-white hover:bg-red-400"
            cargando={ocupado === descartarId}
            onConfirmar={async () => {
              await accionar(descartarId, "descartar");
              setDescartarId(null);
            }}
            onCerrar={() => setDescartarId(null)}
          />
        )}
      </div>
    </div>
  );
}


