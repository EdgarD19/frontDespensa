import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ClipboardList,
  ArrowLeftRight,
  Plus,
  ArrowLeft,
} from "lucide-react";
import { getTodosLosProductos } from "../../../api/productosApi";
import { apiErrorMessage } from "../../../api/errors";
import {
  crearAjuste,
  completarAjuste,
  desactivarAjuste,
  getAjustes,
} from "../../../api/ajustesApi";
import { getCategorias } from "../../../api/maestrosApi";
import { canGestionarAjustesInventario } from "../../../auth/inventoryAccess";
import {
  stockCantidad,
  unidadAdmiteDecimales,
  sanitizarConteo,
  parseConteo,
} from "./ajuste-inventario/utils";
import ListasConteo from "./ajuste-inventario/ListasConteo";
import NuevaListaModal from "./ajuste-inventario/NuevaListaModal";

// Deriva el estado de UI desde la terminología del backend:
// estado ∈ {BORRADOR, CONFIRMADO} + flag activo (desactivado -> inactivo).
function estadoAjuste(a) {
  if (a?.activo === false) return "DESACTIVADO";
  return a?.estado === "CONFIRMADO" ? "CONFIRMADO" : "BORRADOR";
}

function cargarSesionesBack() {
  // Activos y desactivados van en dos llamadas (el back acepta `?activo=false`):
  // así el filtro "Desactivadas" refleja lo guardado, no solo el estado local
  // de la sesión.
  return Promise.all([getAjustes(500, { activo: true }), getAjustes(500, { activo: false })])
    .then(([activos, inactivos]) => [...(activos || []), ...(inactivos || [])])
    .then((ajustes) =>
    (ajustes || [])
      .filter((a) => a?.idAjuste != null)
      .map((a) => {
        const estado = estadoAjuste(a);
        return {
          id: a.idAjuste,
          idAjuste: a.idAjuste,
          numeroInforme: a.numeroInforme || "",
          fechaHora: a.fechaCreacion || new Date().toISOString(),
          descripcion: a.observaciones || "",
          motivo: a.motivo || "",
          estado,
          items: (a.detalles || []).map((d) => ({
            idProducto: d.idProducto ?? d.id_producto ?? d.productoId,
            nombre: d.nombreProducto ?? d.nombre_producto ?? "",
            codigo: d.codigoBarras ?? d.codigo_barra ?? "",
            unidadMedida: d.unidadMedida ?? "",
            stockSistema: d.stockRegistrado != null ? Number(d.stockRegistrado) : 0,
            stockFisico: d.stockFisico != null ? String(d.stockFisico) : "",
          })),
        };
      })
  );
}

export default function AjusteInventario() {
  const puedeRegistrar = canGestionarAjustesInventario();

  const [productos, setProductos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);

  const [sesiones, setSesiones] = useState([]);
  const [aplicandoId, setAplicandoId] = useState(null);
  const [desactivandoId, setDesactivandoId] = useState(null);
  const [generando, setGenerando] = useState(false);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [filtroMotivo, setFiltroMotivo] = useState("");

  const rangoFechasInvalido = Boolean(
    fechaDesde && fechaHasta && fechaDesde > fechaHasta
  );

  const sesionesVisibles = rangoFechasInvalido ? [] : sesiones.filter((s) => {
    if (filtroEstado === "BORRADOR" && s.estado !== "BORRADOR") return false;
    if (filtroEstado === "CONFIRMADO" && s.estado !== "CONFIRMADO") return false;
    if (filtroEstado === "DESACTIVADO" && s.estado !== "DESACTIVADO") return false;
    if (filtroMotivo && (s.motivo || "") !== filtroMotivo) return false;
    const fecha = new Date(s.fechaHora);
    if (fechaDesde) {
      const ini = new Date(`${fechaDesde}T00:00:00`);
      if (fecha < ini) return false;
    }
    if (fechaHasta) {
      const fin = new Date(`${fechaHasta}T23:59:59`);
      if (fecha > fin) return false;
    }
    return true;
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setError(null);
        setLoading(true);
        // Productos y categorías son necesarios para armar la lista; las
        // sesiones se cargan aparte para no ocultar el error de ajustes ni
        // dejar la pantalla vacía si solo falla ese endpoint.
        const [prodRes, catsRes, sesRes] = await Promise.allSettled([
          getTodosLosProductos({ sortBy: "nombre", sortDir: "ASC" }),
          getCategorias(),
          cargarSesionesBack(),
        ]);
        if (cancelled) return;

        if (prodRes.status === "fulfilled") {
          setProductos(prodRes.value || []);
        } else {
          setProductos([]);
          setError(
            apiErrorMessage(prodRes.reason) || "Error al cargar productos"
          );
        }
        if (catsRes.status === "fulfilled") {
          setCategorias(catsRes.value || []);
        }
        if (sesRes.status === "fulfilled") {
          setSesiones(sesRes.value || []);
        } else if (prodRes.status === "fulfilled") {
          setError(
            apiErrorMessage(sesRes.reason) ||
              "No se pudieron cargar las listas de conteo."
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(apiErrorMessage(err) || "Error al cargar productos");
          setProductos([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function generarSesion({ productos: seleccion, descripcion, motivo }) {
    setError(null);
    setAviso(null);
    setGenerando(true);
    try {
      const ajuste = await crearAjuste({
        idProductos: seleccion.map((p) => p.id),
        motivo,
        observaciones: descripcion,
      });
      const id = ajuste?.idAjuste;
      if (id == null) {
        throw new Error("El backend no devolvió un idAjuste.");
      }
      const sesion = {
        id,
        idAjuste: id,
        numeroInforme: ajuste?.numeroInforme || "",
        fechaHora: ajuste?.fechaCreacion || new Date().toISOString(),
        descripcion,
        motivo: (motivo || "").trim(),
        estado: "BORRADOR",
        items: seleccion.map((p) => ({
          idProducto: p.id,
          nombre: p.nombre || `Producto #${p.id}`,
          codigo: p.codigoBarras || p.codigoBarra || "",
          unidadMedida: p.unidadMedida || "",
          stockSistema: stockCantidad(p),
          stockFisico: "",
        })),
      };
      setSesiones((prev) => [sesion, ...prev]);
      setAviso(`Lista #${id} generada.`);
      return true;
    } catch (err) {
      setError(
        apiErrorMessage(err) ||
          "No se pudo generar la lista. Verificá la conexión con el backend e intentá de nuevo."
      );
      return false;
    } finally {
      setGenerando(false);
    }
  }

  function cambiarFisico(idSesion, idProducto, valor) {
    setSesiones((prev) =>
      prev.map((s) =>
        s.id !== idSesion
          ? s
          : {
              ...s,
              items: s.items.map((it) =>
                it.idProducto === idProducto
                  ? { ...it, stockFisico: sanitizarConteo(it.unidadMedida, valor) }
                  : it
              ),
            }
      )
    );
  }

  async function aplicarSesion(id) {
    setError(null);
    setAviso(null);
    const sesion = sesiones.find((s) => s.id === id);
    if (!sesion || sesion.estado !== "BORRADOR") return;

    const pendientes = sesion.items.map((it) => {
      const raw = String(it.stockFisico ?? "").trim();
      return { item: it, raw, fisico: parseConteo(raw) };
    });
    const vacio = pendientes.find((p) => p.raw === "");
    if (vacio) {
      setError(`Cargá el conteo físico de "${vacio.item.nombre}".`);
      return;
    }
    const invalido = pendientes.find((p) => {
      if (!Number.isFinite(p.fisico) || p.fisico < 0) return true;
      return !unidadAdmiteDecimales(p.item.unidadMedida) && !Number.isInteger(p.fisico);
    });
    if (invalido) {
      setError(
        `Indicá un conteo físico válido (${
          unidadAdmiteDecimales(invalido.item.unidadMedida)
            ? "decimal ≥ 0"
            : "entero ≥ 0"
        }) para "${invalido.item.nombre}".`
      );
      return;
    }

    setAplicandoId(id);

    try {
      let idAjuste = sesion.idAjuste ?? null;
      if (idAjuste == null) {
        const ajuste = await crearAjuste({
          idProductos: sesion.items.map((it) => it.idProducto),
          motivo: sesion.motivo,
          observaciones: sesion.descripcion,
        });
        idAjuste = ajuste?.idAjuste;
        if (idAjuste == null) {
          throw new Error("El backend no devolvió un idAjuste.");
        }
      }

      const resultado = await completarAjuste(idAjuste, {
        motivo: sesion.motivo,
        observaciones: sesion.descripcion,
        detalles: sesion.items.map((it) => ({
          idProducto: it.idProducto,
          stockFisico: parseConteo(it.stockFisico),
        })),
      });

      setSesiones((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                estado: "CONFIRMADO",
                idAjuste,
                numeroInforme: resultado?.numeroInforme || "",
              }
            : s
        )
      );

      try {
        const re = await getTodosLosProductos({ sortBy: "nombre", sortDir: "ASC" });
        setProductos(re || []);
      } catch {
        /* el ajuste ya se aplicó; el stock se refresca al recargar */
      }

      setAplicandoId(null);
      setAviso(
        `Lista #${sesion.id} aplicada. El stock se actualizó al conteo físico.`
      );
    } catch (err) {
      setAplicandoId(null);
      setError(
        apiErrorMessage(err) ||
          "No se pudo aplicar el ajuste. Verificá la conexión con el backend y reintentá."
      );
    }
  }

  async function desactivarSesion(id) {
    setError(null);
    setAviso(null);
    const sesion = sesiones.find((s) => s.id === id);
    if (!sesion || sesion.estado !== "BORRADOR") return;
    setDesactivandoId(id);
    try {
      if (sesion.idAjuste != null) {
        await desactivarAjuste(sesion.idAjuste);
      }
      setSesiones((prev) =>
        prev.map((s) =>
          s.id === id ? { ...s, estado: "DESACTIVADO" } : s
        )
      );
      setDesactivandoId(null);
      setAviso(`Lista #${sesion.id} desactivada.`);
    } catch (err) {
      setDesactivandoId(null);
      setError(
        apiErrorMessage(err) ||
          "No se pudo desactivar la lista. Verificá la conexión con el backend e intentá de nuevo."
      );
    }
  }

  if (!puedeRegistrar) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 text-center space-y-3">
        <ClipboardList className="w-10 h-10 text-[var(--text-3)] mx-auto" aria-hidden />
        <h1 className="text-lg font-semibold text-[var(--text-1)]">
          Ajuste de Stock
        </h1>
        <p className="text-sm text-[var(--text-3)]">
          No tenés permisos para acceder a los movimientos de stock. Solo
          usuarios con rol{" "}
          <span className="text-[var(--text-2)]">ADMIN</span> o{" "}
          <span className="text-[var(--text-2)]">ENCARGADO_INVENTARIO</span> pueden
          utilizar este módulo.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto pb-10">
      <div className="rounded-none border border-[var(--border)] bg-[var(--bg-panel)] overflow-hidden">
        <header className="px-5 sm:px-6 pt-5 pb-4 flex items-center gap-3 flex-wrap">
          <Link to="/inventario" className="p-2 rounded-none hover:bg-[var(--bg-hover)] text-[var(--text-3)] transition-colors" aria-label="Volver">
            <ArrowLeft size={18} />
          </Link>
          <div className="flex-1 min-w-0 flex items-center justify-between flex-wrap gap-3">
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-1)] tracking-tight flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-[var(--accent-text)]" />
              Ajuste de Stock
            </h1>
          <button
            type="button"
            onClick={() => setModalAbierto(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-none bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-sm font-semibold px-4 py-2.5 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden />
            Nueva lista
          </button>
          </div>
        </header>

        <div className="px-5 sm:px-6 pb-5 space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-none border border-red-500/30 bg-[var(--state-red-dim)] px-4 py-3 text-sm text-[var(--state-red)]"
            >
              {error}
            </div>
          ) : null}

          {rangoFechasInvalido ? (
            <div
              role="alert"
              className="rounded-none border border-amber-500/30 bg-[var(--state-amber-dim)] px-4 py-3 text-sm text-[var(--state-amber)]"
            >
              La fecha "Desde" no puede ser posterior a la fecha "Hasta".
            </div>
          ) : null}

          {aviso ? (
            <div
              role="status"
              className="rounded-none border border-amber-500/30 bg-[var(--state-amber-dim)] px-4 py-3 text-sm text-[var(--state-amber)]"
            >
              {aviso}
            </div>
          ) : null}

          <ListasConteo
            sesiones={sesionesVisibles}
            total={sesiones.length}
            aplicandoId={aplicandoId}
            desactivandoId={desactivandoId}
            filtroEstado={filtroEstado}
            onFiltroEstadoChange={setFiltroEstado}
            fechaDesde={fechaDesde}
            onFechaDesdeChange={setFechaDesde}
            fechaHasta={fechaHasta}
            onFechaHastaChange={setFechaHasta}
            filtroMotivo={filtroMotivo}
            onFiltroMotivoChange={setFiltroMotivo}
            onChangeFisico={cambiarFisico}
            onAplicar={aplicarSesion}
            onDesactivar={desactivarSesion}
            error={error}
            rangoFechasInvalido={rangoFechasInvalido}
          />
        </div>
      </div>

      <NuevaListaModal
        abierto={modalAbierto}
        productos={productos}
        categorias={categorias}
        disabled={loading || generando}
        onGenerar={async (datos) => {
          const ok = await generarSesion(datos);
          if (ok) setModalAbierto(false);
          return ok;
        }}
        onCerrar={() => setModalAbierto(false)}
      />
    </div>
  );
}