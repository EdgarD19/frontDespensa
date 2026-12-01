import { useState } from "react";
import { THEAD_ROW } from "../../../../components/ui/styles";
import { Check, Search, Trash2, Barcode, X } from "lucide-react";
import { stockCantidad } from "./utils";
import { fmtCantidad } from "../../../../utils/cantidad";
import { getProductoByCodigo } from "../../../../api/productosApi";

function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export default function AjusteStock({ productos, categorias, disabled, onGenerar }) {
  const [categoria, setCategoria] = useState("");
  const [seleccion, setSeleccion] = useState([]);
  const [search, setSearch] = useState("");
  const [motivo, setMotivo] = useState("");
  const [motivoError, setMotivoError] = useState(false);
  const [codigoNoEncontrado, setCodigoNoEncontrado] = useState("");
  const [generando, setGenerando] = useState(false);

  const idsSeleccion = new Set(seleccion.map((p) => p.id));
  const bloqueado = disabled || generando;

  const q = normalizar(search);
  const base = q
    ? productos.filter((p) =>
        normalizar(p.nombre).includes(q) ||
        String(p.codigoBarras ?? "").includes(q) ||
        normalizar(p.unitAbbreviation || p.unidadMedida).includes(q)
      )
    : productos;
  const visibles = base
    .filter((p) => (categoria ? Number(p.idCategoria) === Number(categoria) : true))
    .filter((p) => !idsSeleccion.has(p.id))
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es"));

  function toggleProducto(p) {
    setSeleccion((prev) =>
      prev.some((x) => x.id === p.id)
        ? prev.filter((x) => x.id !== p.id)
        : [...prev, p]
    );
  }

  // El escaneo siempre agrega: si el producto ya estaba seleccionado, se conserva.
  function agregarProducto(p) {
    setSeleccion((prev) => (prev.some((x) => x.id === p.id) ? prev : [...prev, p]));
  }

  async function buscarPorCodigo(codigo) {
    const c = String(codigo ?? "").trim();
    if (!c) return;
    let prod = null;
    try {
      prod = await getProductoByCodigo(c);
    } catch {
      prod = null;
    }
    if (prod) {
      agregarProducto(prod);
      setSearch("");
      setCodigoNoEncontrado("");
      return;
    }
    setCodigoNoEncontrado(c);
    setTimeout(() => setCodigoNoEncontrado(""), 2500);
  }

  function seleccionarTodos() {
    setSeleccion((prev) => {
      const ids = new Set(prev.map((x) => x.id));
      const faltantes = visibles.filter((c) => !ids.has(c.id));
      return [...prev, ...faltantes];
    });
  }

  function limpiar() {
    setSeleccion([]);
    setCategoria("");
    setSearch("");
    setMotivo("");
    setMotivoError(false);
  }

  async function generar() {
    if (seleccion.length === 0 || generando) return;
    if (!motivo) {
      setMotivoError(true);
      return;
    }
    const cat = categorias.find((c) => Number(c.id) === Number(categoria));
    setGenerando(true);
    let ok = false;
    try {
      ok = await onGenerar({
        productos: seleccion,
        descripcion: cat?.nombre || (categoria ? String(categoria) : "Manual"),
        motivo,
      });
    } finally {
      setGenerando(false);
    }
    // Si el backend falló, conservamos la selección para reintentar.
    if (ok) limpiar();
  }

  return (
    <div className="flex flex-col gap-5 h-full min-h-0">
      <div className="flex gap-5 flex-1 min-h-0">
        {/* Columna izquierda: buscar producto + lista de resultados */}
        <section className="w-[40%] min-w-0 flex flex-col gap-3 min-h-0">
          <label className="block space-y-1.5 shrink-0">
            <span className="text-xs font-medium text-[var(--text-2)]">
              Buscar producto para agregar
            </span>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-3)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    buscarPorCodigo(search);
                  }
                }}
                disabled={bloqueado}
                placeholder="Escanear código de barras o buscar por nombre…"
                className="w-full rounded-none border border-[var(--border)] bg-[var(--bg-panel)] pl-10 pr-12 py-2.5 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]/20 outline-none disabled:opacity-50"
              />
              {search && !bloqueado ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  disabled={bloqueado}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors disabled:opacity-50"
                  title="Limpiar búsqueda"
                  aria-label="Limpiar búsqueda"
                >
                  <X size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => buscarPorCodigo(search)}
                  disabled={bloqueado}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors disabled:opacity-50"
                  title="Buscar por código de barras"
                >
                  <Barcode size={16} />
                </button>
              )}
            </div>
          </label>

          {codigoNoEncontrado ? (
            <p className="shrink-0 text-xs text-[var(--state-red)]">
              No se encontró el código "{codigoNoEncontrado}".
            </p>
          ) : null}

          <div className="flex-1 min-h-0 flex flex-col rounded-none border border-[var(--border)] bg-[var(--bg-field)] overflow-hidden">
            <div className="px-3 py-2 border-b border-[var(--border)] flex items-center gap-2 shrink-0">
              <h3 className="text-sm font-semibold text-[var(--text-1)]">Productos</h3>
              <span className="ml-auto text-xs text-[var(--text-3)] tabular-nums">
                {visibles.length} disponible{visibles.length !== 1 ? "s" : ""}
              </span>
              {categoria && visibles.length > 0 ? (
                <button
                  type="button"
                  onClick={seleccionarTodos}
                  disabled={bloqueado}
                  className="text-xs font-medium text-[var(--accent-text)] hover:text-[var(--accent-text)] disabled:opacity-40 transition-colors"
                >
                  Seleccionar todos
                </button>
              ) : null}
            </div>
            <ul className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--border)]">
              {visibles.length === 0 ? (
                <li className="px-4 py-3 text-sm text-[var(--text-3)]">
                  {q
                    ? "Sin resultados para esa búsqueda."
                    : categoria
                      ? "No hay productos en esta categoría."
                      : "Sin productos disponibles."}
                </li>
              ) : (
                visibles.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => toggleProducto(p)}
                      disabled={bloqueado}
                      className="w-full text-left px-3 py-2.5 flex items-center gap-2 hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-60"
                    >
                      <span className="flex-1 min-w-0 font-medium text-[var(--text-1)] text-sm truncate">
                        {p.nombre}
                      </span>
                      {p.unitAbbreviation || p.unidadMedida ? (
                        <span className="text-xs text-[var(--text-3)] whitespace-nowrap">
                          {p.unitAbbreviation || p.unidadMedida}
                        </span>
                      ) : null}
                      <span className="text-xs font-semibold text-[var(--accent-text)] tabular-nums whitespace-nowrap">
                        {fmtCantidad(stockCantidad(p))}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </section>

        {/* Columna derecha: motivo, categoría y seleccionados */}
        <section className="flex-1 min-w-0 flex flex-col gap-4 min-h-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 shrink-0">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-2)]">
              Filtrar por categoría
            </span>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              disabled={bloqueado}
              className="w-full rounded-none border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2.5 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]/25 outline-none disabled:opacity-50"
            >
              <option value="">Todas las categorías</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-2)]">Motivo</span>
            <select
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setMotivoError(false);
              }}
              disabled={bloqueado}
              className="w-full rounded-none border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2.5 text-sm text-[var(--text-1)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]/20 outline-none disabled:opacity-50"
            >
              <option value="">Seleccionar motivo…</option>
              <option value="ROBO">Robo</option>
              <option value="MERMA">Merma</option>
              <option value="REGALO">Regalo</option>
              <option value="ERROR">Error</option>
              <option value="AJUSTE">Ajuste</option>
              <option value="OTROS">Otros</option>
            </select>
            {motivoError && (
              <span className="mt-1 block text-xs text-[var(--state-red)]">
                Seleccioná un motivo para la lista.
              </span>
            )}
          </label>
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            <label className="block text-xs font-medium text-[var(--text-2)] mb-1.5 uppercase tracking-wider">
              Productos seleccionados
            </label>
            {seleccion.length > 0 ? (
              <div className="flex-1 min-h-0 overflow-hidden rounded-none border border-[var(--border)] bg-[var(--bg-panel)]">
                <div className="h-full max-h-full overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className={THEAD_ROW + " sticky top-0"}>
                        <th className="px-4 py-3 font-medium">Producto</th>
                        <th className="w-16 px-4 py-3 text-center font-medium">U.M.</th>
                        <th className="w-24 px-4 py-3 text-right font-medium">Stock</th>
                        <th className="w-10 px-4 py-3"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {seleccion.map((p) => (
                        <tr
                          key={p.id}
                          className="border-b border-[var(--border)] last:border-0 transition hover:bg-[var(--bg-hover)]"
                        >
                          <td className="px-4 py-3 text-[var(--text-1)]">
                            {p.nombre || `Producto #${p.id}`}
                          </td>
                          <td className="px-4 py-3 text-center text-[var(--text-3)]">
                            {p.unitAbbreviation || p.unidadMedida || "—"}
                          </td>
                          <td className="px-4 py-3 text-right text-[var(--accent-text)] font-semibold tabular-nums">
                            {Number.isFinite(Number(p.stockActual))
                              ? fmtCantidad(stockCantidad(p))
                              : "—"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => toggleProducto(p)}
                              disabled={bloqueado}
                              className="p-1 text-[var(--text-3)] hover:text-[var(--state-red)] transition-colors disabled:opacity-50"
                              title="Quitar"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="flex-1 rounded-none border border-dashed border-[var(--border)] px-4 py-6 text-center text-sm text-[var(--text-3)]">
                Todavía no agregaste productos a esta lista.
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1 shrink-0">
        <span className="text-sm text-[var(--text-3)]">
          {seleccion.length > 0
            ? `${seleccion.length} producto${seleccion.length !== 1 ? "s" : ""}`
            : "Ningún producto seleccionado"}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={bloqueado || seleccion.length === 0}
            onClick={limpiar}
            className="rounded-none border border-[var(--border)] bg-[var(--bg-panel)] px-4 py-2.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)] disabled:opacity-40 transition-colors"
          >
            Limpiar
          </button>
          <button
            type="button"
            onClick={generar}
            disabled={bloqueado || seleccion.length === 0}
            className="inline-flex items-center gap-2 rounded-none bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-sm font-semibold px-6 py-2.5 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <Check className="w-4 h-4" aria-hidden />
            {generando ? "Generando…" : "Generar"}
          </button>
        </div>
      </div>
    </div>
  );
}