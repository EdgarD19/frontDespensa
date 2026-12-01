import { useState, useEffect } from "react";

import PageHeader from "../../components/ui/PageHeader";
import { Link } from "react-router-dom";
import {
  Plus, Pencil, Trash2, ChevronDown, Check, X, ToggleLeft, ToggleRight,
} from "lucide-react";
import ConfirmModal from "../../components/ui/ConfirmModal";
import { invalidarPaises } from "../../hooks/usePaises";
import {
  getPaisesABM, getCiudadesABM, crearPais, actualizarPais, toggleActivoPais,
  crearCiudad, actualizarCiudad, toggleActivoCiudad,
} from "../../api/paisesCiudadesApi";

const inputClass =
  "flex-1 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:outline-none focus:border-[var(--accent)]";

function esCodigoValido(codigo) {
  return /^[A-Z]{2}$/.test(String(codigo || "").trim().toUpperCase());
}

function SeccionPaises() {
  const [paises, setPaises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoCodigo, setNuevoCodigo] = useState("");

  const [editId, setEditId] = useState(null);
  const [editNombre, setEditNombre] = useState("");
  const [editCodigo, setEditCodigo] = useState("");
  const [confirmarPais, setConfirmarPais] = useState(null);
  const [cambiando, setCambiando] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setPaises(await getPaisesABM());
    } catch {
      setError("No se pudieron cargar los países.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async () => {
    setError("");
    const nombre = nuevoNombre.trim();
    if (!nombre) { setError("El nombre es obligatorio."); return; }
    if (!esCodigoValido(nuevoCodigo)) { setError("El código debe tener 2 letras (ej: PY)."); return; }
    try {
      await crearPais({ nombre, codigo: nuevoCodigo.trim().toUpperCase() });
      invalidarPaises(); // invalida el cache compartido de países (Clientes/Proveedores)
      setNuevoNombre("");
      setNuevoCodigo("");
      await load();
    } catch {
      setError("No se pudo crear el país (¿nombre o código duplicado?).");
    }
  };

  const handleEdit = async () => {
    if (editId == null) return;
    setError("");
    const nombre = editNombre.trim();
    if (!nombre) { setError("El nombre es obligatorio."); return; }
    if (!esCodigoValido(editCodigo)) { setError("El código debe tener 2 letras (ej: PY)."); return; }
    try {
      await actualizarPais(editId, { nombre, codigo: editCodigo.trim().toUpperCase() });
      invalidarPaises(); // invalida el cache compartido de países
      setEditId(null);
      await load();
    } catch {
      setError("No se pudo actualizar el país (¿nombre o código duplicado?).");
    }
  };

  const handleToggle = (p) => setConfirmarPais({ id: p.id, nombre: p.nombre, activar: p.activo === false });

  const confirmarCambioEstado = async () => {
    if (!confirmarPais) return;
    setCambiando(true);
    setError("");
    try {
      await toggleActivoPais(confirmarPais.id, !confirmarPais.activar);
      setConfirmarPais(null);
      await load();
    } catch {
      setError("No se pudo cambiar el estado del país.");
      setConfirmarPais(null);
    } finally {
      setCambiando(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <input value={nuevoNombre} onChange={(e) => setNuevoNombre(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          placeholder="Nombre del país..."
          className={inputClass} />
        <input value={nuevoCodigo} onChange={(e) => setNuevoCodigo(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          placeholder="Código (PY)"
          maxLength={2}
          className="w-28 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:outline-none focus:border-[var(--accent)]" />
        <button onClick={handleAdd} className="flex items-center gap-1 px-3 py-2 bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)] text-sm font-medium rounded-none transition-colors">
          <Plus className="w-4 h-4" /> Agregar
        </button>
      </div>

      {error && <div className="mb-3 px-3 py-2 bg-[var(--state-red-dim)] border border-red-500/30 text-[var(--state-red)] text-xs rounded-none">{error}</div>}

      {loading ? (
        <div className="text-[var(--text-3)] text-sm py-4 text-center">Cargando...</div>
      ) : paises.length === 0 ? (
        <div className="text-[var(--text-4)] text-sm py-4 text-center">Sin países</div>
      ) : (
        <div className="space-y-1">
          {paises.map((p) => (
            <div key={p.id} className="flex items-center gap-2 px-3 py-2 rounded-none hover:bg-[var(--bg-subtle)] group">
              {editId === p.id ? (
                <>
                  <input value={editNombre} onChange={(e) => setEditNombre(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEdit()}
                    className="flex-1 bg-[var(--bg-hover)] border border-[var(--border)] rounded-none px-2 py-1 text-sm text-[var(--text-1)] focus:outline-none" autoFocus />
                  <input value={editCodigo} onChange={(e) => setEditCodigo(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEdit()}
                    maxLength={2}
                    className="w-20 bg-[var(--bg-hover)] border border-[var(--border)] rounded-none px-2 py-1 text-sm text-[var(--text-1)] focus:outline-none" />
                  <button onClick={handleEdit} className="p-1 text-[var(--accent-text)] hover:text-[var(--accent-text)]"><Check className="w-4 h-4" /></button>
                  <button onClick={() => { setEditId(null); }} className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)]"><X className="w-4 h-4" /></button>
                </>
              ) : (
                <>
                  <span className="text-[var(--text-1)] text-sm flex-none">{p.codigo}</span>
                  <span className="flex-1 text-sm text-[var(--text-1)]">{p.nombre}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${p.activo === false ? "bg-[var(--state-red-dim)] text-[var(--state-red)]" : "bg-[var(--accent-dim)] text-[var(--accent-text)]"}`}>
                    {p.activo === false ? "Inactivo" : "Activo"}
                  </span>
                  <div className="flex gap-1 opacity-60 focus-within:opacity-100 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => { setEditId(p.id); setEditNombre(p.nombre); setEditCodigo(p.codigo ?? ""); }} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)]"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleToggle(p)} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)]">
                      {p.activo === false ? <ToggleLeft className="w-3.5 h-3.5" /> : <ToggleRight className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {confirmarPais && (
        <ConfirmModal
          abierto
          titulo={confirmarPais.activar ? "Activar país" : "Inactivar país"}
          mensaje={`¿${confirmarPais.activar ? "Activar" : "Inactivar"} "${confirmarPais.nombre}"?`}
          confirmarLabel={confirmarPais.activar ? "Activar" : "Inactivar"}
          confirmarClass={
            confirmarPais.activar
              ? "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]"
              : "bg-red-500 text-white hover:bg-red-400"
          }
          cargando={cambiando}
          onConfirmar={confirmarCambioEstado}
          onCerrar={() => setConfirmarPais(null)}
        />
      )}
    </div>
  );
}

function SeccionCiudades() {
  const [paises, setPaises] = useState([]);
  const [idPais, setIdPais] = useState("");
  const [ciudades, setCiudades] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoCodigoPostal, setNuevoCodigoPostal] = useState("");

  const [editId, setEditId] = useState(null);
  const [editNombre, setEditNombre] = useState("");
  const [editCodigoPostal, setEditCodigoPostal] = useState("");
  const [confirmarCiudad, setConfirmarCiudad] = useState(null);
  const [cambiando, setCambiando] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const p = await getPaisesABM();
        setPaises(p);
        if (p.length) {
          setIdPais(String(p[0].id));
        }
      } catch {
        setError("No se pudieron cargar los países.");
      }
    })();
  }, []);

  const loadCiudades = async (paisId) => {
    if (!paisId) { setCiudades([]); return; }
    setLoading(true);
    try {
      setCiudades(await getCiudadesABM(paisId));
    } catch {
      setError("No se pudieron cargar las ciudades.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (idPais) {
      setError("");
      loadCiudades(idPais);
      setEditId(null);
    }
  }, [idPais]);

  const handleAdd = async () => {
    setError("");
    const nombre = nuevoNombre.trim();
    if (!idPais) { setError("Seleccioná un país."); return; }
    if (!nombre) { setError("El nombre es obligatorio."); return; }
    try {
      await crearCiudad({
        idPais: Number(idPais),
        nombre,
        codigoPostal: nuevoCodigoPostal.trim() || null,
      });
      setNuevoNombre("");
      setNuevoCodigoPostal("");
      await loadCiudades(idPais);
    } catch {
      setError("No se pudo crear la ciudad.");
    }
  };

  const handleEdit = async () => {
    if (editId == null) return;
    setError("");
    const nombre = editNombre.trim();
    if (!nombre) { setError("El nombre es obligatorio."); return; }
    try {
      await actualizarCiudad(editId, {
        idPais: Number(idPais),
        nombre,
        codigoPostal: editCodigoPostal.trim() || null,
      });
      setEditId(null);
      await loadCiudades(idPais);
    } catch {
      setError("No se pudo actualizar la ciudad.");
    }
  };

  const handleToggle = (c) => setConfirmarCiudad({ id: c.id, nombre: c.nombre, activar: c.activo === false });

  const confirmarCambioEstado = async () => {
    if (!confirmarCiudad) return;
    setCambiando(true);
    setError("");
    try {
      await toggleActivoCiudad(confirmarCiudad.id, !confirmarCiudad.activar);
      setConfirmarCiudad(null);
      await loadCiudades(idPais);
    } catch {
      setError("No se pudo cambiar el estado de la ciudad.");
      setConfirmarCiudad(null);
    } finally {
      setCambiando(false);
    }
  };

  const selectClass =
    "bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] focus:outline-none focus:border-[var(--accent)] cursor-pointer";

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs text-[var(--text-3)]">País</span>
        <select value={idPais} onChange={(e) => setIdPais(e.target.value)} className={selectClass}>
          {paises.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2 mb-4">
        <input value={nuevoNombre} onChange={(e) => setNuevoNombre(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          placeholder="Nombre de la ciudad..."
          className={inputClass} />
        <input value={nuevoCodigoPostal} onChange={(e) => setNuevoCodigoPostal(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          placeholder="Código postal"
          className="w-32 bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-3 py-2 text-sm text-[var(--text-1)] placeholder:text-[var(--text-4)] focus:outline-none focus:border-[var(--accent)]" />
        <button onClick={handleAdd} className="flex items-center gap-1 px-3 py-2 bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)] text-sm font-medium rounded-none transition-colors">
          <Plus className="w-4 h-4" /> Agregar
        </button>
      </div>

      {error && <div className="mb-3 px-3 py-2 bg-[var(--state-red-dim)] border border-red-500/30 text-[var(--state-red)] text-xs rounded-none">{error}</div>}

      {loading ? (
        <div className="text-[var(--text-3)] text-sm py-4 text-center">Cargando...</div>
      ) : ciudades.length === 0 ? (
        <div className="text-[var(--text-4)] text-sm py-4 text-center">Sin ciudades para este país</div>
      ) : (
        <div className="space-y-1">
          {ciudades.map((c) => (
            <div key={c.id} className="flex items-center gap-2 px-3 py-2 rounded-none hover:bg-[var(--bg-subtle)] group">
              {editId === c.id ? (
                <>
                  <input value={editNombre} onChange={(e) => setEditNombre(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEdit()}
                    className="flex-1 bg-[var(--bg-hover)] border border-[var(--border)] rounded-none px-2 py-1 text-sm text-[var(--text-1)] focus:outline-none" autoFocus />
                  <input value={editCodigoPostal} onChange={(e) => setEditCodigoPostal(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleEdit()}
                    className="w-28 bg-[var(--bg-hover)] border border-[var(--border)] rounded-none px-2 py-1 text-sm text-[var(--text-1)] focus:outline-none" />
                  <button onClick={handleEdit} className="p-1 text-[var(--accent-text)] hover:text-[var(--accent-text)]"><Check className="w-4 h-4" /></button>
                  <button onClick={() => { setEditId(null); }} className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)]"><X className="w-4 h-4" /></button>
                </>
              ) : (
                <>
                  <span className="text-[var(--text-1)] text-sm flex-none">{c.codigoPostal || "—"}</span>
                  <span className="flex-1 text-sm text-[var(--text-1)]">{c.nombre}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${c.activo === false ? "bg-[var(--state-red-dim)] text-[var(--state-red)]" : "bg-[var(--accent-dim)] text-[var(--accent-text)]"}`}>
                    {c.activo === false ? "Inactivo" : "Activo"}
                  </span>
                  <div className="flex gap-1 opacity-60 focus-within:opacity-100 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => { setEditId(c.id); setEditNombre(c.nombre); setEditCodigoPostal(c.codigoPostal ?? ""); }} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)]"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleToggle(c)} className="p-1 text-[var(--text-3)] hover:text-[var(--accent-text)]">
                      {c.activo === false ? <ToggleLeft className="w-3.5 h-3.5" /> : <ToggleRight className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {confirmarCiudad && (
        <ConfirmModal
          abierto
          titulo={confirmarCiudad.activar ? "Activar ciudad" : "Inactivar ciudad"}
          mensaje={`¿${confirmarCiudad.activar ? "Activar" : "Inactivar"} "${confirmarCiudad.nombre}"?`}
          confirmarLabel={confirmarCiudad.activar ? "Activar" : "Inactivar"}
          confirmarClass={
            confirmarCiudad.activar
              ? "bg-[var(--accent)] text-black hover:bg-[var(--accent-hover)]"
              : "bg-red-500 text-white hover:bg-red-400"
          }
          cargando={cambiando}
          onConfirmar={confirmarCambioEstado}
          onCerrar={() => setConfirmarCiudad(null)}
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

export default function PaisesCiudadesABM() {
  return (
    <div className="max-w-4xl mx-auto py-8 px-4 space-y-6">
      <PageHeader
        backTo="/configuracion"
        title="Países y ciudades"
        subtitle="Agrega y actualiza los países y ciudades del sistema"
      />
      <div className="space-y-5">
        <AccordionSection titulo="Países" defaultOpen={true}>
          <SeccionPaises />
        </AccordionSection>
        <AccordionSection titulo="Ciudades">
          <SeccionCiudades />
        </AccordionSection>
      </div>
    </div>
  );
}
