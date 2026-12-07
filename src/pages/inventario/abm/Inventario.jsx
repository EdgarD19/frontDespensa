import { useState, useEffect, useCallback, useRef } from "react";
import PageHeader from "../../../components/ui/PageHeader";

import ProductForm from "./ProductForm";
import ProductList from "./ProductList";
import PrecioProductoModal from "./PrecioProductoModal";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import {
  getProductos,
  createProducto,
  updateProducto,
  invalidarCatalogoLigero,
  apiErrorMessage,
} from "../../../api/productosApi";
import {
  getCategorias,
  getUnidades,
  getSubcategorias,
} from "../../../api/maestrosApi";

const DEBOUNCE_MS = 400;

// Plantilla vacía del formulario: se usa al crear un producto y al limpiarlo.
const INITIAL_FORM = {
  id: null,
  codigoBarras: "",
  nombre: "",
  descripcion: "",
  idCategoria: "",
  categoria: "",
  idSubcategoria: "",
  subcategoria: "",
  idMarca: "",
  marca: "",
  productoPesable: "no",
  idUnidad: "",
  unidadMedida: "",
  idProveedor: "",
  proveedor: "",
  precio: "",
  iva: "10",
  stockMinimo: "",
  // Los productos nuevos se crean INACTIVOS: recién se vuelven vendibles al
  // comprarlos (la compra reactiva automáticamente) o al activarlos a mano.
  activo: false,
};

// Al fusionar respuestas parciales, conserva los campos que `next` no trajo.
function mergeProductoLista(prev, next) {
  const m = { ...prev, ...next };

  if (!next.categoria)     m.categoria     = prev.categoria;
  if (!next.idCategoria)   m.idCategoria   = prev.idCategoria;
  if (!next.idSubcategoria) m.idSubcategoria = prev.idSubcategoria;
  if (!next.subcategoria)  m.subcategoria  = prev.subcategoria;
  if (!next.idUnidad)      m.idUnidad      = prev.idUnidad;
  if (!next.unidadMedida)  m.unidadMedida  = prev.unidadMedida;
  if (!next.idProveedor)   m.idProveedor   = prev.idProveedor;
  if (!next.proveedor)     m.proveedor     = prev.proveedor;

  if (!next.precioCompra    && prev.precioCompra)    m.precioCompra    = prev.precioCompra;
  if (!next.precioCompraKg  && prev.precioCompraKg)  m.precioCompraKg  = prev.precioCompraKg;

  return m;
}

export default function Inventario() {
  const [productos, setProductos]       = useState([]);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState(null);
  const [formData, setFormData]         = useState(INITIAL_FORM);
  const [editingId, setEditingId]       = useState(null);
  const [search, setSearch]             = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("todos");
  const [page, setPage]                 = useState(0);
  const [totalPages, setTotalPages]     = useState(0);
  const [totalItems, setTotalItems]     = useState(0);
  const [modalOpen, setModalOpen]       = useState(false);
  const [precioProducto, setPrecioProducto] = useState(null);
  const [confirmarProducto, setConfirmarProducto] = useState(null);
  const [cambiandoEstadoId, setCambiandoEstadoId] = useState(null);

  const [categorias, setCategorias]     = useState([]);
  const [unidades, setUnidades]         = useState([]);
  const [subcategorias, setSubcategorias] = useState([]);

  useEffect(() => {
    const safe = async (fn) => { try { const v = await fn(); return Array.isArray(v) ? v : []; } catch { return []; } };
    (async () => {
      const [cats, unids] = await Promise.all([safe(getCategorias), safe(getUnidades)]);
      setCategorias(cats); setUnidades(unids);
    })();
  }, []);

  useEffect(() => {
    if (formData.idCategoria) {
      getSubcategorias(Number(formData.idCategoria))
        .then(setSubcategorias).catch(() => setSubcategorias([]));
    } else {
      setSubcategorias([]);
    }
  }, [formData.idCategoria]);

  useEffect(() => {
    const timer = setTimeout(() => { setSearchDebounced(search); setPage(0); }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const loadProductos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getProductos({ search: searchDebounced, estado: filtroEstado, page, pageSize: 10, sortBy: "nombre", sortDir: "ASC" });
      setProductos(Array.isArray(res.content) ? res.content : []);
      setTotalPages(typeof res.totalPages === "number" ? res.totalPages : 0);
      setTotalItems(typeof res.totalElements === "number" ? res.totalElements : 0);
    } catch (err) {
      setError(apiErrorMessage(err) || "Error al cargar productos");
      setProductos([]);
      setTotalItems(0);
    } finally {
      setLoading(false);
    }
  }, [searchDebounced, page, filtroEstado]);

  useEffect(() => { loadProductos(); }, [loadProductos]);

  // Refresco imperativo (p. ej. tras activar/desactivar) sin recrear el callback.
  const loadRef = useRef(null);
  useEffect(() => { loadRef.current = loadProductos; }, [loadProductos]);

  const cambiarFiltroEstado = (valor) => {
    setFiltroEstado(valor);
    setPage(0);
  };

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setFormData(INITIAL_FORM);
    setEditingId(null);
    setError(null);
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (ev) => {
      // No cerrar el formulario mientras se está guardando.
      if (ev.key === "Escape" && !guardandoRef.current) closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [modalOpen, closeModal]);

  const openModalForAdd = () => {
    setFormData(INITIAL_FORM);
    setEditingId(null);
    setError(null);
    setModalOpen(true);
  };

  const [guardando, setGuardando] = useState(false);

  const guardandoRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (guardandoRef.current) return;
    const data = { ...formData };

    const idUnid = data.idUnidad ? Number(data.idUnidad) : null;

    // Validar ANTES de activar el guard por ref: si una validación falla, el
    // ref debe quedar libre para que el usuario pueda corregir y reintentar.
    if (!String(data.nombre || "").trim()) {
      setError("El nombre del producto es obligatorio.");
      return;
    }

    if (!data.idUnidad) {
      setError("La unidad de medida es obligatoria.");
      return;
    }

    if (!editingId) {
      const cb = String(data.codigoBarras || "").replace(/\D/g, "");
      if (cb && !/^\d{8,13}$/.test(cb)) {
        setError("El código de barras debe tener entre 8 y 13 dígitos, solo números.");
        return;
      }
      data.codigoBarras = cb;
    }

    // Guard por ref: los clics múltiples SINCRÓNICOS llegan antes de que React
    // re-renderice, así que el estado `guardando` solo no alcanza.
    guardandoRef.current = true;

    try {
      setGuardando(true);
      setError(null);
      if (editingId) {
        const updated = await updateProducto(editingId, data);
        setProductos((prev) => prev.map((p) => (p.id === editingId ? mergeProductoLista(p, updated) : p)));
        setEditingId(null);
      } else {
        await createProducto(data, idUnid);
        await loadProductos();
      }
      invalidarCatalogoLigero();
      setFormData(INITIAL_FORM);
      setModalOpen(false);
    } catch (err) {
      setError(apiErrorMessage(err) || "Error al guardar");
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  const handleEdit = (producto) => {
    setFormData({
      ...producto,
      id: producto.id,
      idCategoria:   producto.idCategoria   ?? "",
      idSubcategoria: producto.idSubcategoria ?? "",
      idUnidad:      producto.idUnidad      ?? "",
      idProveedor:   producto.idProveedor   ?? "",
      idMarca:       producto.idMarca       ?? "",
      productoPesable: producto.productoPesable || "no",
      iva: producto.iva != null ? String(producto.iva) : "10",
      // Única fuente de verdad: la columna stock_minimo del back.
      stockMinimo: producto.stockMinimo != null ? String(producto.stockMinimo) : "",
      activo:        producto.activo !== false,
    });
    setEditingId(producto.id);
    setModalOpen(true);
  };

  const openPrecioModal = (producto) => {
    setError(null);
    setPrecioProducto(producto);
  };

  const closePrecioModal = () => {
    setPrecioProducto(null);
  };

  const handlePrecioActualizado = (updated) => {
    if (updated?.id) {
      setProductos((prev) => {
        const m = prev.map((p) => (p.id === updated.id ? mergeProductoLista(p, updated) : p));
        const index = m.findIndex((p) => p.id === updated.id);
        if (index === -1) return m;
        const [producto] = m.splice(index, 1);
        return [producto, ...m];
      });
    }
  };

  const handleToggleActivo = (producto) => {
    const id = producto.id;
    const nombre = producto.nombre || `producto #${id}`;
    const nuevoEstado = producto.activo === false;
    setConfirmarProducto({
      id,
      nombre,
      activar: nuevoEstado,
    });
  };

  const confirmarCambioEstado = async () => {
    // Evita doble PUT concurrente: dos peticiones sobre el mismo producto
    // chocan con el locking optimista del back (@Version) y devuelven
    // "El registro fue modificado por otro usuario".
    if (!confirmarProducto || cambiandoEstadoId != null) return;
    const { id, activar } = confirmarProducto;

    setCambiandoEstadoId(id);
    setError(null);
    try {
      await updateProducto(id, { ...productos.find((p) => p.id === id), activo: activar });
      setProductos((prev) =>
        prev.map((p) => (p.id === id ? { ...p, activo: activar } : p))
      );
      invalidarCatalogoLigero();
      // Si el filtro de estado ya no incluye al producto, lo sacamos de la lista
      // con una recarga (también corrige contadores de paginación).
      loadRef.current?.();
      setConfirmarProducto(null);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo cambiar el estado del producto.");
      setConfirmarProducto(null);
    } finally {
      setCambiandoEstadoId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader backTo="/inventario" title="Productos" />

      {error && (
        <div className="mb-4 px-4 bg-[var(--state-red-dim)] border border-red-500/30 text-[var(--state-red)] text-sm rounded-none py-3">{error}</div>
      )}

      <ProductList
        products={loading ? [] : productos}
        loading={loading}
        search={search}
        onSearch={setSearch}
        filtroEstado={filtroEstado}
        onFiltroEstadoChange={cambiarFiltroEstado}
        onSeleccionar={handleEdit}
        onToggleActivo={handleToggleActivo}
        cambiandoEstadoId={cambiandoEstadoId}
        onPrecio={openPrecioModal}
        onNuevo={openModalForAdd}
        paginacion={{ page, totalPages }}
        onPageChange={setPage}
        totalItems={totalItems}
        pageSize={10}
      />

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
          onClick={() => { if (!guardandoRef.current) closeModal(); }}
        >
          <div role="dialog" aria-modal="true" className="relative w-full max-w-5xl max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}>
            <ProductForm
              formData={formData}
              setFormData={setFormData}
              onSubmit={handleSubmit}
              onClose={closeModal}
              isEditing={!!editingId}
              categorias={categorias}
              subcategorias={subcategorias}
              unidades={unidades}
              guardando={guardando}
              loading={loading}
            />
          </div>
        </div>
      )}

      {precioProducto && (
        <PrecioProductoModal
          producto={precioProducto}
          onClose={closePrecioModal}
          onPrecioActualizado={handlePrecioActualizado}
        />
      )}

      {confirmarProducto && (
        <ConfirmModal
          abierto
          titulo={confirmarProducto.activar ? "Activar producto" : "Inactivar producto"}
          mensaje={`¿${confirmarProducto.activar ? "Activar" : "Inactivar"} "${confirmarProducto.nombre}"?`}
          confirmarLabel={confirmarProducto.activar ? "Activar" : "Inactivar"}
          confirmarClass={
            confirmarProducto.activar
              ? "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]"
              : "bg-red-500 text-white hover:bg-red-400"
          }
          onConfirmar={confirmarCambioEstado}
          cargando={cambiandoEstadoId != null}
          onCerrar={() => setConfirmarProducto(null)}
        />
      )}
    </div>
  );
}
