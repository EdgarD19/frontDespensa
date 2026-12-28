import { useEffect, useRef, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { createCliente, getClientes } from "../../../api/clientesApi";
import { apiErrorMessage } from "../../../api/errors";

/**
 * Alta rápida de cliente desde el POS: solo los campos que la factura necesita
 * (nombre, apellido/razón social y documento). El resto de los datos se completa
 * después desde Clientes. Evita abandonar el POS a mitad de una venta: el
 * carrito y el pago cargado quedan intactos porque no hay navegación.
 */
const FIELD =
  "h-10 w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 text-sm text-[var(--text-1)] outline-none transition-colors placeholder:text-[var(--text-4)] focus:border-[var(--accent)]";
const LABEL =
  "text-[0.625rem] font-medium uppercase tracking-[0.12em] text-[var(--text-3)]";

const RADIO =
  "flex-1 rounded-none border px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50";

export default function ClienteRapidoModal({ abierto, prefill = "", onCerrar, onCreado }) {
  // El padre monta el modal solo cuando se abre: los initializers con props
  // cubren el reset por apertura (sin setState dentro de effects).
  const [tipo, setTipo] = useState("FISICA");
  const [nombre, setNombre] = useState(prefill.trim());
  const [apellido, setApellido] = useState("");
  const [docBase, setDocBase] = useState("");
  const [docDv, setDocDv] = useState("");
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [creando, setCreando] = useState(false);
  const nombreRef = useRef(null);
  const esJuridica = tipo === "JURIDICA";

  // Solo focus al montar (manipulación de DOM, sin setState).
  useEffect(() => {
    const t = setTimeout(() => nombreRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  if (!abierto) return null;

  const documento = docDv ? `${docBase}-${docDv}` : docBase;

  function validar() {
    const errs = {};
    if (!nombre.trim()) {
      errs.nombre = esJuridica ? "La razón social es obligatoria" : "El nombre es obligatorio";
    }
    if (!esJuridica && !apellido.trim()) errs.apellido = "El apellido es obligatorio";
    if (!docBase) {
      errs.docBase = "El número de documento es obligatorio";
    } else if (esJuridica && !/^80\d{6}$/.test(docBase)) {
      errs.docBase = "El RUC debe empezar con 80, tener 8 dígitos y 1 dígito verificador (80XXXXXX-X)";
    } else if (!esJuridica && !/^\d{6,8}$/.test(docBase)) {
      errs.docBase = "El documento debe tener de 6 a 8 dígitos";
    }
    // En la agenda el DV es obligatorio para RUC y opcional para CI.
    if (esJuridica && !docDv) {
      errs.docDv = "El dígito verificador es obligatorio para el RUC";
    }
    return errs;
  }

  function cambiarTipo(nuevo) {
    if (nuevo === tipo) return;
    setTipo(nuevo);
    setDocBase("");
    setDocDv("");
    setErrores({});
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errs = validar();
    if (Object.keys(errs).length > 0) {
      setErrores(errs);
      return;
    }
    setCreando(true);
    setError(null);
    try {
      // La capa de API (buildClientBody) completa los valores por defecto:
      // tipoDocumento CI/RUC, país/ciudad y apellido = razón social para JURIDICA.
      const payload = esJuridica
        ? { tipoCliente: "JURIDICA", razonSocial: nombre.trim(), ruc: documento, firstName: nombre.trim(), lastName: "" }
        : { tipoCliente: "FISICA", firstName: nombre.trim(), lastName: apellido.trim(), documentNumber: documento };
      await createCliente(payload);

      // El back responde 201 SIN cuerpo (no devuelve el cliente creado), así
      // que resolvemos el id consultando la agenda por documento (con fallback
      // por nombre). Sin id real la venta se registraría sin cliente.
      const doc = documento;
      let encontrado = null;
      for (const term of [doc, nombre.trim()]) {
        try {
          const r = await getClientes({ search: term, pageSize: 10 });
          const body = r?.data?.data ?? r?.data ?? {};
          const lista = Array.isArray(body.content) ? body.content : (Array.isArray(body) ? body : []);
          if (!lista.length) continue;
          encontrado =
            lista.find((c) => String(c.numeroDocumento ?? c.documentNumber ?? "").trim() === doc) ??
            (lista.length === 1 ? lista[0] : null);
          if (encontrado) break;
        } catch {
          /* siguiente término de búsqueda */
        }
      }
      if (!encontrado) {
        setCreando(false);
        setError(
          "El cliente quedó creado en la agenda, pero no se pudo asignar automáticamente a la venta. Buscalo en el selector de clientes."
        );
        return;
      }

      const creado = {
        idCliente: encontrado.idCliente ?? encontrado.id,
        firstName: encontrado.firstName ?? encontrado.nombre ?? nombre.trim(),
        lastName: encontrado.lastName ?? encontrado.apellido ?? (esJuridica ? nombre.trim() : apellido.trim()),
        tipoCliente: encontrado.tipoCliente ?? (esJuridica ? "JURIDICA" : "FISICA"),
        razonSocial: esJuridica ? (encontrado.razonSocial ?? nombre.trim()) : undefined,
        documentNumber: encontrado.documentNumber ?? encontrado.numeroDocumento ?? doc,
        tipoDocumento: encontrado.tipoDocumento ?? (esJuridica ? "RUC" : "CI"),
        numeroDocumento: encontrado.numeroDocumento ?? encontrado.documentNumber ?? doc,
        activo: encontrado.activo ?? true,
      };
      onCreado?.(creado);
    } catch (err) {
      setError(apiErrorMessage(err) || "No se pudo crear el cliente.");
      setCreando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={() => { if (!creando) onCerrar?.(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Escape" && !creando) onCerrar?.(); }}
        className="w-full max-w-md rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-[var(--shadow-panel)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[var(--accent-text)]" />
            <h2 className="text-sm font-semibold text-[var(--text-1)]">Nuevo cliente</h2>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={creando}
            className="rounded-none p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)] disabled:opacity-40"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="space-y-4 px-5 py-4">
            {/* Tipo de cliente */}
            <div>
              <span className={LABEL}>Tipo</span>
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => cambiarTipo("FISICA")}
                  className={`${RADIO} ${tipo === "FISICA" ? "border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent-text)]" : "border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text-1)]"}`}
                >
                  Persona física
                </button>
                <button
                  type="button"
                  onClick={() => cambiarTipo("JURIDICA")}
                  className={`${RADIO} ${tipo === "JURIDICA" ? "border-[var(--accent)] bg-[var(--accent-dim)] text-[var(--accent-text)]" : "border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text-1)]"}`}
                >
                  Persona jurídica
                </button>
              </div>
            </div>

            {/* Nombre / Razón social */}
            <div>
              <label className={LABEL} htmlFor="nuevo-cliente-nombre">
                {esJuridica ? "Razón social" : "Nombre"}
              </label>
              <input
                id="nuevo-cliente-nombre"
                ref={nombreRef}
                type="text"
                value={nombre}
                onChange={(e) => { setNombre(e.target.value); if (errores.nombre) setErrores((p) => ({ ...p, nombre: null })); }}
                className={`mt-1 ${FIELD}`}
                placeholder={esJuridica ? "Nombre de la empresa" : "Nombre"}
              />
              {errores.nombre && <p className="mt-1 text-xs text-[var(--state-red)]">{errores.nombre}</p>}
            </div>

            {/* Apellido (solo física) */}
            {!esJuridica && (
              <div>
                <label className={LABEL} htmlFor="nuevo-cliente-apellido">Apellido</label>
                <input
                  id="nuevo-cliente-apellido"
                  type="text"
                  value={apellido}
                  onChange={(e) => { setApellido(e.target.value); if (errores.apellido) setErrores((p) => ({ ...p, apellido: null })); }}
                  className={`mt-1 ${FIELD}`}
                  placeholder="Apellido"
                />
                {errores.apellido && <p className="mt-1 text-xs text-[var(--state-red)]">{errores.apellido}</p>}
              </div>
            )}

            {/* Documento: base + dígito verificador, igual que en Clientes */}
            <div>
              <span className={LABEL}>
                {esJuridica
                  ? <>RUC <span className="text-[var(--state-red)]">*</span></>
                  : <>C.I. / R.U.C. <span className="text-[var(--state-red)]">*</span></>}
              </span>
              <div className="mt-1 flex items-start gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={docBase}
                  onChange={(e) => {
                    // 8 dígitos: RUC 80XXXXXX y CI de hasta 8 dígitos.
                    setDocBase(e.target.value.replace(/\D/g, "").slice(0, 8));
                    if (errores.docBase) setErrores((p) => ({ ...p, docBase: null }));
                  }}
                  className={`${FIELD} flex-1`}
                  placeholder={esJuridica ? "80XXXXXX" : "1234567"}
                />
                <div className="w-20">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={docDv}
                    onChange={(e) => {
                      setDocDv(e.target.value.replace(/\D/g, "").slice(0, 1));
                      if (errores.docDv) setErrores((p) => ({ ...p, docDv: null }));
                    }}
                    className={FIELD}
                    placeholder="DV"
                    aria-label="Dígito verificador"
                  />
                </div>
              </div>
              {errores.docBase && <p className="mt-1 text-xs text-[var(--state-red)]">{errores.docBase}</p>}
              {errores.docDv && <p className="mt-1 text-xs text-[var(--state-red)]">{errores.docDv}</p>}
              <p className="mt-1 text-xs text-[var(--text-3)]">
                {esJuridica
                  ? "El RUC debe empezar con 80, tener 8 dígitos y 1 dígito verificador (80XXXXXX-X)."
                  : "El documento debe tener de 6 a 8 dígitos y opcionalmente 1 dígito verificador."}
              </p>
            </div>

            {error && (
              <div role="alert" className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-3 py-2 text-sm text-[var(--state-red)]">
                {error}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-3">
            <button
              type="button"
              onClick={onCerrar}
              disabled={creando}
              className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)] disabled:opacity-40"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creando}
              className="rounded-none bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40"
            >
              {creando ? "Guardando…" : "Crear y asignar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
