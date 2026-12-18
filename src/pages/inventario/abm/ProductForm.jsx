import { X } from "lucide-react";
import CantidadInput from "../../../components/ui/CantidadInput";
import { unidadAdmiteDecimales } from "../../../utils/cantidad";

const inputClass =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:border-[var(--accent)] outline-none transition-colors";

const selectClass =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-1.5 text-sm text-[var(--text-1)] focus:border-[var(--accent)] outline-none cursor-pointer transition-colors";

const labelClass = "block space-y-0.5";

const labelText = "text-[11px] text-[var(--text-3)]";

/** Solo Kilogramo es "venta por peso"; Litro y Unidad se venden por unidad. */
function esUnidadDePeso(unidad) {
  const abv = String(unidad?.abreviatura || "").trim().toLowerCase();
  const nombre = String(unidad?.nombre || "").trim().toLowerCase();
  return ["kg", "kg.", "kgs"].includes(abv) || /kilo/.test(nombre);
}

/** El proyecto usa solo tres unidades: Kilogramo, Litro y Unidad. */
const UNIDADES_PERMITIDAS = /kilogramo|litro|unidad/i;

export default function ProductForm({
  formData,
  setFormData,
  onSubmit,
  onClose,
  isEditing,
  categorias = [],
  subcategorias = [],
  unidades = [],
  guardando = false,
  loading = false,
}) {
  const isPeso = formData.productoPesable === "si";
  const unidadesActivas = (unidades || []).filter((u) => u.activo !== false);
  const unidadActual = unidadesActivas.find(
    (u) => String(u.id) === String(formData.idUnidad)
  );
  const unidadOptions = unidadesActivas
    // Se restringe a las tres unidades del proyecto (Kilogramo, Litro, Unidad)
    // y al grupo que marca el radio "vende por peso".
    .filter((u) => UNIDADES_PERMITIDAS.test(u.nombre))
    .filter((u) => (isPeso ? esUnidadDePeso(u) : !esUnidadDePeso(u)));
  // Si el producto editado trae una unidad que ya no entra en el filtro, hay
  // que mostrarla igual para no perder silenciosamente el valor seleccionado.
  if (unidadActual && !unidadOptions.some((u) => u.id === unidadActual.id)) {
    unidadOptions.push(unidadActual);
  }
  const stockConDecimales = isPeso || (unidadActual ? unidadAdmiteDecimales(unidadActual.nombre) : false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleRadioChange = (e) => {
    const { name, value } = e.target;
    if (name === "productoPesable") {
      const nextIsPeso = value === "si";
      setFormData((prev) => {
        const actual = unidadesActivas.find(
          (u) => String(u.id) === String(prev.idUnidad)
        );
        const sigueSiendoValida =
          !actual ||
          (nextIsPeso ? esUnidadDePeso(actual) : !esUnidadDePeso(actual));
        return {
          ...prev,
          [name]: value,
          idUnidad: sigueSiendoValida ? prev.idUnidad : "",
        };
      });
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleCodigoBarrasChange = (e) => {
    const digits = e.target.value.replace(/\D/g, "").slice(0, 13);
    setFormData((prev) => ({ ...prev, codigoBarras: digits }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(e);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-2xl flex flex-col shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)] shrink-0">
          <h2 className="text-sm font-semibold text-[var(--text-1)]">
            {isEditing ? "Editar Producto" : "Nuevo Producto"}
          </h2>
          <button type="button" onClick={onClose} disabled={guardando}
            className="p-1 rounded-none text-[var(--text-3)] hover:text-[var(--text-1)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-40 disabled:pointer-events-none">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body — sin scroll, todo visible */}
        <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-2.5">

          {/* Fila 1: Codigo + Nombre */}
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>
              <span className={labelText}>Codigo de barras</span>
              <input
                type="text"
                name="codigoBarras"
                inputMode="numeric"
                autoComplete="off"
                value={formData.codigoBarras}
                onChange={handleCodigoBarrasChange}
                
                maxLength={13}
                placeholder="Opcional"
                className={inputClass}
              />
            </label>

            <label className={labelClass}>
              <span className={labelText}>
                Nombre <span className="text-[var(--state-red)]">*</span>
              </span>
              <input
                type="text"
                name="nombre"
                value={formData.nombre}
                onChange={handleChange}
                required
                
                placeholder="Nombre del producto"
                className={inputClass}
              />
            </label>
          </div>

          {/* Fila 2: Descripcion */}
          <label className={labelClass}>
            <span className={labelText}>Descripcion</span>
            <input
              type="text"
              name="descripcion"
              value={formData.descripcion || ""}
              onChange={handleChange}
              
              placeholder="Descripcion del producto"
              className={inputClass}
            />
          </label>

          {/* Fila 3: Categoria + Subcategoria */}
          <div className="grid grid-cols-2 gap-3">
            <label className={labelClass}>
              <span className={labelText}>Categoria</span>
              <select
                name="idCategoria"
                value={formData.idCategoria ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    idCategoria: e.target.value,
                    idSubcategoria: "",
                  }))
                }
                disabled={loading}
                className={selectClass}
              >
                <option value="">Seleccionar...</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}</option>
                ))}
              </select>
            </label>

            <label className={labelClass}>
              <span className={labelText}>Subcategoria</span>
              <select
                name="idSubcategoria"
                value={formData.idSubcategoria ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, idSubcategoria: e.target.value }))
                }
                disabled={loading || !formData.idCategoria}
                className={selectClass}
              >
                <option value="">Seleccionar...</option>
                {subcategorias.map((s) => (
                  <option key={s.id} value={s.id}>{s.nombre}</option>
                ))}
              </select>
            </label>
          </div>

          {/* Fila 4: Vende por peso + Stock mínimo + IVA + Unidad de medida */}
          <div className="grid grid-cols-4 gap-3">
            <div>
              <span className={labelText}>Vende por peso?</span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="productoPesable"
                    value="si"
                    checked={formData.productoPesable === "si"}
                    onChange={handleRadioChange}

                    className="accent-[var(--accent)]"
                  />
                  <span className="text-xs text-[var(--text-2)]">Si</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="productoPesable"
                    value="no"
                    checked={formData.productoPesable === "no"}
                    onChange={handleRadioChange}

                    className="accent-[var(--accent)]"
                  />
                  <span className="text-xs text-[var(--text-2)]">No</span>
                </label>
              </div>
            </div>

            <label className={labelClass}>
              <span className={labelText}>Stock de alerta</span>
              <CantidadInput
                unidadMedida={stockConDecimales ? "KG" : "UN"}
                name="stockMinimo"
                value={formData.stockMinimo ?? ""}
                onChange={(v) => setFormData((prev) => ({ ...prev, stockMinimo: v ?? "" }))}
                permitirCero
                placeholder="10"
                ariaLabel="Stock de alerta (mínimo que dispara el aviso en el Dashboard)"
              />
            </label>

            <div>
              <span className={labelText}>IVA</span>
              <select
                name="iva"
                value={formData.iva ?? "10"}
                onChange={handleChange}
                className={selectClass}
              >
                <option value="0">Exento</option>
                <option value="5">5%</option>
                <option value="10">10%</option>
              </select>
            </div>

            <label className={labelClass}>
              <span className={labelText}>
                Unidad de medida <span className="text-[var(--state-red)]">*</span>
              </span>
              <select
                name="idUnidad"
                value={formData.idUnidad ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, idUnidad: e.target.value }))
                }
                disabled={loading}
                required
                className={selectClass}
              >
                <option value="" disabled>Seleccionar...</option>
                {unidadOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}{u.abreviatura ? ` (${u.abreviatura})` : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Botones */}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} disabled={guardando}
              className="flex-1 rounded-none border border-[var(--border)] bg-[var(--bg-field)] py-1.5 text-sm text-[var(--text-2)] hover:text-[var(--text-1)] transition-colors disabled:cursor-not-allowed disabled:opacity-40">
              Cancelar
            </button>
            <button type="submit" disabled={guardando || loading}
              className="flex-1 rounded-none bg-[var(--accent)] py-1.5 text-sm font-semibold text-black hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40 transition-colors">
              {guardando ? "Guardando…" : (isEditing ? "Guardar cambios" : "Agregar producto")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
