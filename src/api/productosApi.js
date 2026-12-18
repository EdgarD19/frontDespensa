import { api } from "./client";
import { apiErrorMessage } from "./errors";

export { apiErrorMessage };

// Helpers internos

/**
 * Convierte el ProductoResponse del backend al shape que usa el frontend.
 *
 * Campos relevantes del response: idProducto, nombre, codigoBarra, descripcion,
 * stockActual, stockMinimo, idCategoria/categoriaNombre,
 * idSubcategoria/subcategoriaNombre, idUnidadMedida/nombreUnidadMedida,
 * tasaIva, activo, precioVentaVigente/fechaPrecioVentaVigente y
 * precioVentaFuturo/fechaPrecioVentaFuturo.
 */
// Número decimal opcional (>= 0): acepta coma como separador.
function parseDecimal(v) {
  if (v == null || String(v).trim() === "") return undefined;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function toFrontendProduct(backend) {
  if (!backend) return null;

  const precioStr =
    backend.precioVentaVigente != null ? String(backend.precioVentaVigente) : "";
  const unidadNombre = String(
    backend.nombreUnidadMedida ?? backend.unidadNombre ?? ""
  );

  return {
    id: backend.idProducto,
    nombre: backend.nombre ?? "",
    descripcion: backend.descripcion ?? "",
    codigoBarras: backend.codigoBarra ?? "",

    idCategoria: backend.idCategoria ?? "",
    categoria: backend.categoriaNombre ?? "",
    // Subcategoría opcional: llega como id + nombre.
    idSubcategoria: backend.idSubcategoria ?? "",
    subcategoria: backend.subcategoriaNombre ?? "",

    // "Vende por peso" solo aplica a Kilogramo. Litro y Unidad se venden por
    // unidad, aunque Litro sí admita cantidades decimales.
    productoPesable: /kilo/i.test(unidadNombre) ? "si" : "no",

    stockMinimo: backend.stockMinimo != null ? String(backend.stockMinimo) : null,

    idMarca: "",
    marca: "",

    idUnidad: backend.idUnidadMedida ?? backend.idUnidad ?? "",
    unidadMedida: unidadNombre,
    unitAbbreviation: "",

    precioVenta: precioStr,
    precio: precioStr,

    stockActual: backend.stockActual ?? "",

    precioCompra: "",

    iva: backend.tasaIva != null ? String(backend.tasaIva) : "10",

    idProveedor: "",
    proveedor: "",

    activo: backend.activo !== false,

    // ProductoResponse expone precioVentaFuturo / fechaPrecioVentaFuturo
    precioFuturo: backend.precioVentaFuturo ?? null,
    fechaVigencia: backend.fechaPrecioVentaFuturo ?? null,
  };
}

/**
 * Arma el body para POST /api/productos.
 *
 * ProductoRequest (Spring): nombre, codigoBarra, descripcion, stockActual,
 * stockMinimo, idCategoria, idSubcategoria, idUnidad, tasaIva, activo.
 */
function toCreateBody(frontend, idUnidad) {
  const codigoBarras = String(frontend.codigoBarras || "").replace(/\D/g, "");
  const descripcion = (frontend.descripcion || "").trim();

  return {
    nombre: frontend.nombre?.trim(),
    codigoBarra: codigoBarras || null,
    descripcion: descripcion.length > 0 ? descripcion : null,
    stockActual: 0,
    stockMinimo: parseDecimal(frontend.stockMinimo),
    idCategoria: Number(frontend.idCategoria) || undefined,
    idSubcategoria: Number(frontend.idSubcategoria) || undefined,
    idUnidad: idUnidad ? Number(idUnidad) : undefined,
    tasaIva: frontend.iva != null ? Number(frontend.iva) : 10,
    // Un producto nuevo se crea INACTIVO (se activa al comprarlo o a mano).
    activo: frontend.activo !== true,
  };
}

/**
 * Arma el body para PUT /api/productos/{id}.
 *
 * ProductoRequest (Spring): nombre, codigoBarra, descripcion, stockActual,
 * stockMinimo, idCategoria, idSubcategoria, idUnidad, tasaIva, activo.
 *
 * Limitación del back: un campo en `null`/`undefined` significa "no tocar", no
 * "borrar". Por eso la subcategoría y el stock mínimo no se pueden vaciar desde
 * el formulario (ver TestDespensa/docs/SOLICITUD_QUITAR_SUBCATEGORIA_STOCK_MINIMO.md).
 */
function toPatchBody(producto, stockActual) {
  return {
    nombre: producto.nombre?.trim() ?? undefined,
    codigoBarra: String(producto.codigoBarras || "").replace(/\D/g, "") || undefined,
    descripcion: (producto.descripcion || "").trim() || undefined,
    stockActual: stockActual != null ? Number(stockActual) : undefined,
    stockMinimo: parseDecimal(producto.stockMinimo),
    idCategoria: Number(producto.idCategoria) || undefined,
    idSubcategoria: Number(producto.idSubcategoria) || undefined,
    idUnidad: Number(producto.idUnidad) || undefined,
    tasaIva: producto.iva != null ? Number(producto.iva) : 10,
    activo: producto.activo !== false,
  };
}

// ---------------------------------------------------------------------------
// Funciones exportadas
// ---------------------------------------------------------------------------

/**
 * GET /api/productos
 * Params: page, size, sortBy, sortDirection
 * Respuesta: { data: { content, page, size, totalElements, totalPages }, mensaje }
 */
export async function getProductos(params = {}) {
  const searchTrim = params.search != null ? String(params.search).trim() : "";
  const signal = params.signal;
  const estado =
    params.estado === "activos" || params.estado === "inactivos" ? params.estado : "todos";
  const page = params.page ?? 0;
  const pageSize = params.pageSize ?? 20;

  // Búsqueda + estado: el back no tiene endpoint que combine ambos
  // (GET /activos/buscar ignora el parámetro q), así que traemos todas las
  // coincidencias y aplicamos filtro de estado + paginación acá.
  const combinar = Boolean(searchTrim) && estado !== "todos";

  let url = "/api/productos";
  if (searchTrim) url = "/api/productos/buscar";
  else if (estado === "activos") url = "/api/productos/activos";
  else if (estado === "inactivos") url = "/api/productos/inactivos";

  const { data } = await api.get(url, {
    signal,
    params: {
      ...(searchTrim ? { nombre: searchTrim } : {}),
      page: combinar ? 0 : page,
      size: combinar ? 1000 : pageSize,
      sortBy: params.sortBy || params.sortField || undefined,
      sortDirection: params.sortDir || "asc",
    },
  });

  const pageData = data?.data ?? data ?? {};
  const content = Array.isArray(pageData.content)
    ? pageData.content
    : Array.isArray(pageData)
    ? pageData
    : [];

  if (combinar) {
    const filtrado = content.filter((p) =>
      estado === "activos" ? p?.activo === true : p?.activo === false
    );
    const totalFiltrado = filtrado.length;
    const desde = page * pageSize;
    return {
      content: filtrado.slice(desde, desde + pageSize).map(toFrontendProduct).filter(Boolean),
      totalElements: totalFiltrado,
      totalPages: Math.max(1, Math.ceil(totalFiltrado / pageSize)),
      page,
      size: pageSize,
    };
  }

  return {
    content: content.map(toFrontendProduct).filter(Boolean),
    totalElements: pageData.totalElements ?? content.length,
    totalPages: pageData.totalPages ?? 0,
    page: pageData.page ?? 0,
    size: pageData.size ?? content.length,
  };
}

/**
 * GET /api/productos recorriendo todas las páginas.
 *
 * Para pantallas que filtran/calculan sobre el catálogo completo (consulta de
 * inventario, ajuste de stock). No usar en listados que ya paginan en el back.
 * Devuelve el array de productos del frontend (no el wrapper de página).
 */
export async function getTodosLosProductos(params = {}) {
  const pageSize = Math.max(1, Number(params.pageSize) || 200);
  const all = [];
  let page = 0;

  for (;;) {
    const res = await getProductos({ ...params, page, pageSize });
    const content = res.content || [];
    all.push(...content);
    if (!content.length || all.length >= 20000) break;

    // Si el back no informa totalPages, seguimos hasta recibir una página vacía.
    const totalPages = Number(res.totalPages) || 0;
    page += 1;
    if (totalPages > 0 && page >= totalPages) break;
  }

  return all;
}

/**
 * Catálogo LIGERO compartido con cache de módulo (TTL 5 min): para pantallas
 * que solo necesitan nombre/unidad de los productos (Dashboard, Intercambio
 * de ventas), evita que cada una baje 500 filas al abrir. No sirve donde se
 * necesita el stock fresco (POS, ABM de inventario): ahí el fetch completo
 * sigue siendo la fuente correcta.
 */
let _catalogoLigero = null;
let _catalogoTs = 0;
const CATALOGO_TTL_MS = 5 * 60 * 1000;

export async function getCatalogoLigero() {
  if (_catalogoLigero && Date.now() - _catalogoTs < CATALOGO_TTL_MS) {
    return { content: _catalogoLigero };
  }
  const res = await getProductos({ page: 0, pageSize: 500, sortDir: "asc" });
  _catalogoLigero = (res.content || []).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    unidadMedida: p.unidadMedida,
  }));
  _catalogoTs = Date.now();
  return { content: _catalogoLigero };
}

export function invalidarCatalogoLigero() {
  _catalogoLigero = null;
}

/**
 * GET /api/productos/stock-bajo
 * Productos cuyo stock está por debajo del mínimo (default 10).
 */
export async function getProductosStockBajo(params = {}) {
  const { data } = await api.get("/api/productos/stock-bajo", {
    params: {
      minimo: params.minimo ?? 10,
      page: params.page ?? 0,
      size: params.pageSize ?? 50,
      sortBy: params.sortBy || "stockActual",
      sortDirection: params.sortDir || "asc",
    },
  });

  const pageData = data?.data ?? data ?? {};
  const content = Array.isArray(pageData.content)
    ? pageData.content
    : Array.isArray(pageData)
    ? pageData
    : [];

  return {
    content: content.map(toFrontendProduct).filter(Boolean),
    totalElements: pageData.totalElements ?? content.length,
    totalPages: pageData.totalPages ?? 0,
    page: pageData.page ?? 0,
    size: pageData.size ?? content.length,
  };
}

/**
 * GET /api/productos/{id}
 */
export async function getProductoById(id) {
  const { data } = await api.get(`/api/productos/${id}`);
  return toFrontendProduct(data?.data ?? data);
}

/**
 * GET /api/productos/codigo/{codigoBarra}
 * Devuelve null si el backend responde 404.
 */
export async function getProductoByCodigo(codigo) {
  try {
    const { data } = await api.get(`/api/productos/codigo/${encodeURIComponent(codigo.trim())}`);
    return toFrontendProduct(data?.data ?? data);
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

/**
 * GET /api/precios-compra/vigente/{productoId}
 * Devuelve el último precio de costo registrado (entero) o 0 si no existe.
 */
export async function getPrecioCompraVigente(productoId) {
  try {
    const { data } = await api.get(`/api/precios-compra/vigente/${productoId}`);
    const precio = Number(data?.data?.precio ?? data?.precio);
    return Number.isFinite(precio) && precio > 0 ? Math.round(precio) : 0;
  } catch {
    return 0;
  }
}

/**
 * POST /api/productos
 * El backend responde 201 con el producto creado.
 */
export async function createProducto(producto, idUnidad, idProveedor) {
  const body = toCreateBody(producto, idUnidad, idProveedor);
  const { data } = await api.post("/api/productos", body);
  return toFrontendProduct(data?.data ?? data);
}

/**
 * PUT /api/productos/{id}
 * Actualiza el producto. Si se pasa `stockActual`, sobreescribe el stock.
 * Devuelve el producto actualizado.
 */
export async function updateProducto(id, producto, stockActual) {
  const body = toPatchBody(producto, stockActual);
  const { data } = await api.put(`/api/productos/${id}`, body);
  return toFrontendProduct(data?.data ?? data);
}

/**
 * POST /api/precios-venta
 * Crea/actualiza el precio de venta vigente de un producto (APPEND-ONLY).
 * fechaHora (ISO local) programa el precio a futuro: no se aplica hasta esa fecha.
 */
export async function updateProductoPrecio(id, precio, fechaHora = null) {
  const precioNum = Number(precio);
  const body = {
    productoId: Number(id),
    precio: Number.isFinite(precioNum) ? precioNum : 0,
  };
  if (fechaHora) body.fechaHora = fechaHora;
  const { data } = await api.post("/api/precios-venta", body);
  return toFrontendProduct(data?.data ?? data);
}

/**
 * DELETE /api/productos/{id}/programacion
 * Cancela el precio de venta programado a futuro.
 */
export async function cancelarProgramacionPrecio(id) {
  const { data } = await api.delete(`/api/productos/${id}/programacion`);
  return toFrontendProduct(data?.data ?? data);
}

/**
 * GET /api/precios-venta/producto/{productoId}
 * Historial de precios de venta de un producto.
 * Mapea al shape que espera el modal (incluye estado / variación).
 */
export async function getHistorialPrecios(productoId) {
  // El endpoint es paginado: recorrer todas las páginas para no perder
  // registros cuando un producto tiene muchas actualizaciones de precio.
  const rows = [];
  let page = 0;
  let totalPages = 1;
  do {
    const { data } = await api.get(`/api/precios-venta/producto/${productoId}`, {
      params: { page, size: 100, sortBy: "fechaHora", sortDirection: "desc" },
    });
    const content = Array.isArray(data)
      ? data
      : data?.content || data?.data?.content || [];
    rows.push(...content);
    totalPages = Number(data?.totalPages ?? data?.data?.totalPages) || 1;
    if (!content.length) break;
    page += 1;
  } while (page < totalPages && rows.length < 5000);

  const ahora = Date.now();
  const parseTs = (r) => {
    const raw = r.fechaHora ?? r.fecha;
    if (!raw) return null;
    const norm = String(raw).slice(0, 19).replace(" ", "T");
    const ts = new Date(norm).getTime();
    return Number.isNaN(ts) ? null : ts;
  };
  const ordenados = [...rows].sort((a, b) => (parseTs(b) ?? 0) - (parseTs(a) ?? 0));
  let vigenteId = null;
  for (const r of ordenados) {
    const ts = parseTs(r);
    if (ts != null && ts <= ahora) {
      vigenteId = r.idPrecioVenta ?? r.id ?? null;
      break;
    }
  }
  return ordenados.map((r, idx) => {
    const ts = parseTs(r);
    const esProgramado = ts != null && ts > ahora;
    const precioAnterior = idx < ordenados.length - 1 ? Number(ordenados[idx + 1]?.precio) : null;
    const precioActual = Number(r.precio);
    let variacion = null;
    if (precioAnterior != null && Number.isFinite(precioAnterior) && precioAnterior !== 0 && Number.isFinite(precioActual)) {
      variacion = Math.round(((precioActual - precioAnterior) / precioAnterior) * 10000) / 100;
    }
    let estado = "HISTORICO";
    if (esProgramado) {
      estado = "PROGRAMADO";
    } else if (vigenteId != null && (r.idPrecioVenta ?? r.id) === vigenteId) {
      estado = "VIGENTE";
    }
    return {
      id: r.idPrecioVenta ?? r.id ?? (idx + 1),
      codigoBarra: "",
      precioCompra: "",
      precioVenta: r.precio ?? "",
      margen: "",
      margenPorcentaje: "",
      estado,
      precioVentaAnterior: precioAnterior,
      variacionPorcentaje: variacion,
      vigencia: "",
      fecha: r.fechaHora ? String(r.fechaHora).slice(0, 10) : (r.fecha ?? ""),
      hora: r.fechaHora ? String(r.fechaHora).slice(11, 19) : (r.hora ?? ""),
    };
  });
}
