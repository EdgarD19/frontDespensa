import React, { useState, useEffect, useCallback } from "react";
import { X, Plus, Pencil, Power, Check } from "lucide-react";
import {
  getTimbradosProveedor,
  crearTimbrado,
  actualizarTimbrado,
  toggleActivoTimbrado,
  apiErrorMessage,
} from "../../../api/facturasCompraApi";
import { getProveedorId } from "../../../api/proveedoresApi";
import { SkeletonLines } from "../../../components/ui/Skeleton";

const hoyAsuncion = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Asuncion", year: "numeric", month: "2-digit", day: "2-digit" });

const fmtFecha = (iso) => {
  if (!iso) return "-";
  const partes = String(iso).split("T")[0].split("-");
  const [y, m, d] = partes;
  if (partes.length !== 3 || !y || !m || !d) return String(iso);
  return `${d}/${m}/${y}`;
};

const S = {
  field:
    "w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-2.5 py-1.5 text-sm text-[var(--text-1)] " +
    "placeholder:text-[var(--text-4)] outline-none transition-colors duration-150 focus:border-[var(--accent)]",
  fieldMono:
    "w-full bg-[var(--bg-subtle)] border border-[var(--border)] rounded-none px-2.5 py-1.5 text-sm font-mono text-[var(--text-1)] " +
    "placeholder:text-[var(--text-4)] outline-none transition-colors duration-150 focus:border-[var(--accent)]",
  eyebrow: "text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]",
};

const estado = (t) => {
  if (!t.activo) return { label: "Inactivo", cls: "bg-[var(--bg-hover)] text-[var(--text-2)]" };
  if (t.esVigente) return { label: "Vigente", cls: "bg-[var(--accent)]/15 text-[var(--accent-text)]" };
  if (t.estaVencido) return { label: "Vencido", cls: "bg-red-500/15 text-[var(--state-red)]" };
  return { label: "Pendiente", cls: "bg-[var(--bg-hover)] text-[var(--text-2)]" };
};

export default function TimbradosModal({ proveedor, onClose, onCambio }) {
  const idProveedor = proveedor ? getProveedorId(proveedor) : null;

  const [timbrados, setTimbrados] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [editando, setEditando] = useState(null); // timbrado en edición | null para nuevo

  const [numero, setNumero] = useState("");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [activo, setActivo] = useState(true);

  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    if (idProveedor == null) return;
    setCargando(true);
    try {
      const res = await getTimbradosProveedor(idProveedor, { pageSize: 200 });
      setTimbrados(res?.content || []);
    } catch {
      setTimbrados([]);
    } finally {
      setCargando(false);
    }
  }, [idProveedor]);

  useEffect(() => { cargar(); }, [cargar]);

  const resetForm = () => {
    setEditando(null);
    setNumero("");
    setFechaInicio(hoyAsuncion());
    setFechaVencimiento("");
    setActivo(true);
    setError(null);
  };

  useEffect(() => {
    if (editando) {
      setNumero(editando.numeroTimbrado || "");
      setFechaInicio(editando.fechaInicio || "");
      setFechaVencimiento(editando.fechaVencimiento || "");
      setActivo(editando.activo !== false);
      setError(null);
    }
  }, [editando]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!numero.match(/^\d{8}$/)) {
      setError("El número de timbrado debe tener exactamente 8 dígitos.");
      return;
    }
    if (!fechaInicio) { setError("Indicá la fecha de inicio."); return; }
    if (fechaInicio > hoyAsuncion()) {
      setError("La fecha de inicio no puede ser futura.");
      return;
    }
    if (!fechaVencimiento) { setError("Indicá la fecha de vencimiento."); return; }
    if (fechaVencimiento < fechaInicio) {
      setError("La fecha de vencimiento no puede ser anterior a la de inicio.");
      return;
    }
    if (idProveedor == null) { setError("Seleccioná primero un proveedor."); return; }

    const payload = {
      idProveedor,
      numeroTimbrado: numero,
      fechaInicio,
      fechaVencimiento,
      activo,
    };

    setGuardando(true);
    setError(null);
    try {
      if (editando) {
        await actualizarTimbrado(editando.idTimbrado, payload);
      } else {
        await crearTimbrado(payload);
      }
      await cargar();
      onCambio();
      resetForm();
    } catch (err) {
      setError(apiErrorMessage(err) || "Error al guardar el timbrado");
    } finally {
      setGuardando(false);
    }
  };

  const handleToggle = async (t) => {
    try {
      await toggleActivoTimbrado(t.idTimbrado, t.activo === false);
      await cargar();
      onCambio();
    } catch (err) {
      setError(apiErrorMessage(err) || "Error al cambiar el estado del timbrado");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-2xl rounded-none border border-[var(--border)] bg-[var(--bg-panel)] p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-semibold text-[var(--text-1)]">Timbrados del proveedor</h3>
            <p className="text-sm text-[var(--text-3)]">{proveedor?.tipoPersona === "FISICA" ? [proveedor?.nombre, proveedor?.apellido].filter(Boolean).join(" ") : proveedor?.nombre || ""}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-none p-2 text-[var(--text-3)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)] transition-colors"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-2.5 text-sm text-[var(--state-red)] mb-4">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-[1fr_1.1fr] gap-5">
          {/* Lista */}
          <div>
            <p className="mb-2 text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]">Registrados</p>
            <div className="max-h-[38vh] overflow-y-auto space-y-2 pr-1">
              {cargando ? (
                <SkeletonLines rows={3} className="h-10 w-full" />
              ) : timbrados.length === 0 ? (
                <p className="text-sm italic text-[var(--text-3)]">
                  Este proveedor no tiene timbrados registrados.
                </p>
              ) : (
                timbrados.map((t) => {
                  const st = estado(t);
                  return (
                    <div
                      key={t.idTimbrado}
                      className="flex items-center justify-between gap-2 rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-semibold text-[var(--text-1)]">{t.numeroTimbrado}</p>
                        <p className="text-xs text-[var(--text-3)]">
                          {fmtFecha(t.fechaInicio)} → {fmtFecha(t.fechaVencimiento)}
                        </p>
                        <span className={`inline-block mt-1 rounded-full px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide ${st.cls}`}>
                          {st.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setEditando(t)}
                          className="rounded-none p-1.5 text-[var(--text-3)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-1)] transition-colors"
                          title="Editar"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => handleToggle(t)}
                          className={`rounded-none p-1.5 transition-colors ${t.activo ? "text-[var(--accent-text)]" : "text-[var(--text-3)]"} hover:bg-[var(--bg-subtle)]`}
                          title={t.activo ? "Desactivar" : "Activar"}
                        >
                          <Power size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center justify-between">
              <p className={S.eyebrow}>{editando ? "Editar timbrado" : "Nuevo timbrado"}</p>
              {!editando && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 text-xs text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
                >
                  <Plus size={13} /> Limpiar
                </button>
              )}
            </div>

            <div>
              <label className={S.eyebrow} htmlFor="numeroTimbrado">Número *</label>
              <input
                id="numeroTimbrado"
                value={numero}
                onChange={(e) => setNumero(e.target.value.replace(/\D/g, "").slice(0, 8))}
                placeholder="12345678"
                className={`${S.fieldMono} mt-1`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={S.eyebrow} htmlFor="fechaInicio">Inicio *</label>
                <input
                  id="fechaInicio"
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => setFechaInicio(e.target.value)}
                  className={`${S.field} mt-1`}
                />
              </div>
              <div>
                <label className={S.eyebrow} htmlFor="fechaVencimiento">Vencimiento *</label>
                <input
                  id="fechaVencimiento"
                  type="date"
                  value={fechaVencimiento}
                  onChange={(e) => setFechaVencimiento(e.target.value)}
                  className={`${S.field} mt-1`}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-[var(--text-1)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
              Timbrado activo
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={guardando}
                className="inline-flex flex-1 items-center justify-center gap-2 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-black text-sm font-semibold rounded-none transition-colors"
              >
                {guardando ? (
                  "Guardando..."
                ) : (
                  <>
                    {editando ? <Pencil size={15} /> : <Plus size={15} />}
                    {editando ? "Guardar cambios" : "Registrar timbrado"}
                  </>
                )}
              </button>
              {editando && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 bg-[var(--bg-subtle)] text-[var(--text-1)] border border-[var(--border)] text-sm font-medium rounded-none hover:bg-[var(--bg-hover)] transition-colors"
                >
                  Cancelar edición
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
          <p className="text-xs text-[var(--text-3)]">
            {timbrados.length} timbrado{timbrados.length === 1 ? "" : "s"} · {" "}
            {timbrados.filter((t) => t.esVigente).length} vigente(s)
          </p>
          <button
            onClick={onClose}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[var(--bg-subtle)] text-[var(--text-1)] border border-[var(--border)] text-sm font-medium rounded-none hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Check size={15} /> Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
