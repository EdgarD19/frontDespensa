import { useState, useEffect, useCallback, createContext, useContext } from "react";

import PageHeader from "../../../components/ui/PageHeader";
import {
  Plus, Pencil, Check, X, ChevronDown, ToggleLeft, ToggleRight,
} from "lucide-react";
import { apiErrorMessage } from "../../../api/errors";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import { getCategorias, getSubcategorias } from "../../../api/maestrosApi";
import {
  crearCategoria, actualizarCategoria, toggleActivoCategoria,
  crearSubcategoria, actualizarSubcategoria, toggleActivoSubcategoria,
} from "../../../api/maestrosABMApi";

const inputClass =
  "flex-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:outline-none focus:border-[var(--accent)]";

// Catálogo de categorías compartido entre las secciones de Categorías y Subcategorías,
// para que al crear/editar una categoría la sección de subcategorías la vea al instante.
const CategoriasContext = createContext(null);

export function CategoriasProvider({ children }) {
  const [cats, setCats] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setCargando(true);
    try {
      setCats(await getCategorias());
      setError("");
    } catch {
      setError("No se pudieron cargar las categorías.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <CategoriasContext.Provider value={{ cats, cargando, error, setError, load }}>
      {children}
    </CategoriasContext.Provider>
  );
}

function useCategoriasData() {
  const ctx = useContext(CategoriasContext);
  const [catsLocal, setCatsLocal] = useState([]);
  const [cargandoLocal, setCargandoLocal] = useState(true);
  const [errorLocal, setErrorLocal] = useState("");
  const loadLocal = useCallback(async () => {
    setCargandoLocal(true);
    try {
      setCatsLocal(await getCategorias());
      setErrorLocal("");
    } catch {
      setErrorLocal("No se pudieron cargar las categorías.");
    } finally {
      setCargandoLocal(false);
    }
  }, []);
  useEffect(() => { loadLocal(); }, [loadLocal]);

  if (ctx) return { cats: ctx.cats, cargando: ctx.cargando, error: ctx.error, setError: ctx.setError, load: ctx.load };
  return { cats: catsLocal, cargando: cargandoLocal, error: errorLocal, setError: setErrorLocal, load: loadLocal };
}

export function SeccionCategorias() {
  const { cats, cargando, error, setError, load } = useCategoriasData();

  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState("");
  const [confirmarCat, setConfirmarCat] = useState(null);
  const [cambiando, setCambiando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const handleAdd = async () => {
    if (guardando) return;
    setError("");
    const nombre = newName.trim();
    if (nombre.length < 2) {
      setError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    setGuardando(true);
    try {
      await crearCategoria(nombre);
      setNewName("");
      await load();
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo crear la categoría.");
    } finally {
      setGuardando(false);
    }
  };

  const handleEdit = async () => {
    if (editId == null || guardando) return;
    setError("");
    const nombre = editName.trim();
    if (nombre.length < 2) {
      setError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    setGuardando(true);
    try {
      await actualizarCategoria(editId, nombre);
      setEditId(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo actualizar la categoría.");
    } finally {
      setGuardando(false);
    }
  };

  const handleToggle = (c) => setConfirmarCat({ id: c.id, nombre: c.nombre, activar: c.activo === false });

  const confirmarCambioEstado = async () => {
    if (!confirmarCat) return;
    setCambiando(true);
    setError("");
    try {
      await toggleActivoCategoria(confirmarCat.id, !confirmarCat.activar);
      setConfirmarCat(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo cambiar el estado de la categoría.");
      setConfirmarCat(null);
    } finally {
      setCambiando(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <input value={newName} onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          placeholder="Nueva categoría..."
          disabled={guardando}
          className={inputClass} />
        <button onClick={handleAdd} disabled={guardando}
          className="flex items-center gap-1 px-3 py-2 bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)] text-sm font-medium rounded-none transition-colors disabled:opacity-40 disabled:pointer-events-none">
          <Plus className="w-4 h-4" /> Agregar
        </button>
      </div>

      {error && <div className="mb-3 px-3 py-2 bg-[var(--state-red-dim)] border border-red-500/30 text-[var(--state-red)] text-xs rounded-none">{error}</div>}

      {cargando ? (
        <div className="text-[var(--text-3)] text-sm py-4 text-center">Cargando...</div>
      ) : cats.length === 0 ? (
        <div className="text-[var(--text-4)] text-sm py-4 text-center">Sin categorías</div>
      ) : (
        <div className="space-y-1">
          {cats.map((c) => (
            <div key={c.id} className="flex items-center gap-2 px-3 py-2 rounded-none hover:bg-[var(--bg-subtle)] group">
              {editId === c.id ? (
                <>
                  <input value={editName} onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEdit()}
                    className="flex-1 bg-[var(--bg-hover)] border border-[var(--border)] rounded-none px-2 py-1 text-sm text-[var(--text-1)] focus:outline-none" autoFocus />
                  <button onClick={handleEdit} disabled={guardando} className="p-1 text-[var(--accent-text)] hover:text-[var(--accent-text)] disabled:opacity-40"><Check className="w-4 h-4" /></button>
                  <button onClick={() => { setEditId(null); }} disabled={guardando} className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)] disabled:opacity-40"><X className="w-4 h-4" /></button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm text-[var(--text-1)]">{c.nombre}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${c.activo === false ? "bg-[var(--state-red-dim)] text-[var(--state-red)]" : "bg-[var(--accent-dim)] text-[var(--accent-text)]"}`}>
                    {c.activo === false ? "Inactivo" : "Activo"}
                  </span>
                  <div className="flex gap-1 opacity-60 focus-within:opacity-100 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => { setEditId(c.id); setEditName(c.nombre); }} disabled={guardando} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)] disabled:opacity-40" aria-label={`Editar ${c.nombre}`}><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleToggle(c)} disabled={guardando} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)] disabled:opacity-40" aria-label={c.activo === false ? `Activar ${c.nombre}` : `Inactivar ${c.nombre}`}>
                      {c.activo === false ? <ToggleLeft className="w-3.5 h-3.5" /> : <ToggleRight className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {confirmarCat && (
        <ConfirmModal
          abierto
          titulo={confirmarCat.activar ? "Activar categoría" : "Inactivar categoría"}
          mensaje={`¿${confirmarCat.activar ? "Activar" : "Inactivar"} "${confirmarCat.nombre}"?`}
          confirmarLabel={confirmarCat.activar ? "Activar" : "Inactivar"}
          confirmarClass={
            confirmarCat.activar
              ? "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]"
              : "bg-red-500 text-white hover:bg-red-400"
          }
          cargando={cambiando}
          onConfirmar={confirmarCambioEstado}
          onCerrar={() => setConfirmarCat(null)}
        />
      )}
    </div>
  );
}

export function SeccionSubcategorias() {
  const { cats } = useCategoriasData();
  const [idCategoria, setIdCategoria] = useState("");
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState("");
  const [confirmarSub, setConfirmarSub] = useState(null);
  const [cambiando, setCambiando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (cats.length && !idCategoria) setIdCategoria(String(cats[0].id));
  }, [cats, idCategoria]);

  const loadSubs = async (catId) => {
    if (!catId) { setSubs([]); return; }
    setLoading(true);
    try {
      setSubs(await getSubcategorias(catId));
    } catch {
      setError("No se pudieron cargar las subcategorías.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (idCategoria) {
      setError("");
      loadSubs(idCategoria);
      setEditId(null);
    }
  }, [idCategoria]);

  const handleAdd = async () => {
    if (guardando) return;
    setError("");
    const nombre = newName.trim();
    if (!idCategoria) { setError("Seleccioná una categoría."); return; }
    if (nombre.length < 2) {
      setError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    setGuardando(true);
    try {
      await crearSubcategoria(Number(idCategoria), nombre);
      setNewName("");
      await loadSubs(idCategoria);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo crear la subcategoría.");
    } finally {
      setGuardando(false);
    }
  };

  const handleEdit = async () => {
    if (editId == null || guardando) return;
    setError("");
    const nombre = editName.trim();
    if (nombre.length < 2) {
      setError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    setGuardando(true);
    try {
      await actualizarSubcategoria(editId, nombre, Number(idCategoria));
      setEditId(null);
      await loadSubs(idCategoria);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo actualizar la subcategoría.");
    } finally {
      setGuardando(false);
    }
  };

  const handleToggle = (s) => setConfirmarSub({ id: s.id, nombre: s.nombre, activar: s.activo === false });

  const confirmarCambioEstado = async () => {
    if (!confirmarSub) return;
    setCambiando(true);
    setError("");
    try {
      await toggleActivoSubcategoria(confirmarSub.id, !confirmarSub.activar);
      setConfirmarSub(null);
      await loadSubs(idCategoria);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo cambiar el estado de la subcategoría.");
      setConfirmarSub(null);
    } finally {
      setCambiando(false);
    }
  };

  const selectClass =
    "bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] focus:outline-none focus:border-[var(--accent)] cursor-pointer";

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs text-[var(--text-3)]">Categoría</span>
        <select value={idCategoria} onChange={(e) => setIdCategoria(e.target.value)} className={selectClass}>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>{c.nombre}</option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <input value={newName} onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          placeholder="Nueva subcategoría..."
          disabled={guardando}
          className={inputClass} />
        <button onClick={handleAdd} disabled={guardando}
          className="flex items-center gap-1 px-3 py-2 bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)] text-sm font-medium rounded-none transition-colors disabled:opacity-40 disabled:pointer-events-none">
          <Plus className="w-4 h-4" /> Agregar
        </button>
      </div>

      {error && <div className="mb-3 px-3 py-2 bg-[var(--state-red-dim)] border border-red-500/30 text-[var(--state-red)] text-xs rounded-none">{error}</div>}

      {loading ? (
        <div className="text-[var(--text-3)] text-sm py-4 text-center">Cargando...</div>
      ) : subs.length === 0 ? (
        <div className="text-[var(--text-4)] text-sm py-4 text-center">Sin subcategorías para esta categoría</div>
      ) : (
        <div className="space-y-1">
          {subs.map((s) => (
            <div key={s.id} className="flex items-center gap-2 px-3 py-2 rounded-none hover:bg-[var(--bg-subtle)] group">
              {editId === s.id ? (
                <>
                  <input value={editName} onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEdit()}
                    className="flex-1 bg-[var(--bg-hover)] border border-[var(--border)] rounded-none px-2 py-1 text-sm text-[var(--text-1)] focus:outline-none" autoFocus />
                  <button onClick={handleEdit} disabled={guardando} className="p-1 text-[var(--accent-text)] hover:text-[var(--accent-text)] disabled:opacity-40"><Check className="w-4 h-4" /></button>
                  <button onClick={() => { setEditId(null); }} disabled={guardando} className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)] disabled:opacity-40"><X className="w-4 h-4" /></button>
                </>
              ) : (
                <>
                  <span className="flex-1 text-sm text-[var(--text-1)]">{s.nombre}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${s.activo === false ? "bg-[var(--state-red-dim)] text-[var(--state-red)]" : "bg-[var(--accent-dim)] text-[var(--accent-text)]"}`}>
                    {s.activo === false ? "Inactivo" : "Activo"}
                  </span>
                  <div className="flex gap-1 opacity-60 focus-within:opacity-100 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => { setEditId(s.id); setEditName(s.nombre); }} disabled={guardando} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)] disabled:opacity-40" aria-label={`Editar ${s.nombre}`}><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleToggle(s)} disabled={guardando} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)] disabled:opacity-40" aria-label={s.activo === false ? `Activar ${s.nombre}` : `Inactivar ${s.nombre}`}>
                      {s.activo === false ? <ToggleLeft className="w-3.5 h-3.5" /> : <ToggleRight className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {confirmarSub && (
        <ConfirmModal
          abierto
          titulo={confirmarSub.activar ? "Activar subcategoría" : "Inactivar subcategoría"}
          mensaje={`¿${confirmarSub.activar ? "Activar" : "Inactivar"} "${confirmarSub.nombre}"?`}
          confirmarLabel={confirmarSub.activar ? "Activar" : "Inactivar"}
          confirmarClass={
            confirmarSub.activar
              ? "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]"
              : "bg-red-500 text-white hover:bg-red-400"
          }
          cargando={cambiando}
          onConfirmar={confirmarCambioEstado}
          onCerrar={() => setConfirmarSub(null)}
        />
      )}
    </div>
  );
}

function AccordionSection({ titulo, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-[var(--border)] rounded-none overflow-hidden">
      <button onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-5 py-3.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] transition-colors text-left">
        <h3 className="text-[var(--text-1)] font-medium text-sm">{titulo}</h3>
        <ChevronDown className={`w-4 h-4 text-[var(--text-3)] transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && <div className="p-4">{children}</div>}
    </div>
  );
}

export default function MaestrosABM() {
  return (
    <CategoriasProvider>
      <div className="space-y-5">
        <PageHeader
            backTo="/inventario"
            title="Categorías y subcategorías"
            subtitle="Agrega y organiza las categorías y subcategorías de productos."
        />
        <AccordionSection titulo="Categorías" defaultOpen={true}>
          <SeccionCategorias />
        </AccordionSection>
        <AccordionSection titulo="Subcategorías">
          <SeccionSubcategorias />
        </AccordionSection>
      </div>
    </CategoriasProvider>
  );
}