
import PageHeader from "../../../../components/ui/PageHeader";
import usePaises from "../../../../hooks/usePaises";
import { Link } from "react-router-dom";
import { useState, useEffect, useCallback } from "react"
import { X, Ban } from "lucide-react";
import ClientesTabla from "./ClientesTabla"
import ClientesModal from "./ClientesModal"
import { getCiudades } from "../../../../api/maestrosApi"
import {
    getClientes,
    createCliente,
    updateCliente,
    toggleActivoCliente,
    getClienteId,
} from "../../../../api/clientesApi"
import { apiErrorMessage } from "../../../../api/errors"

const DEBOUNCE_MS = 400;

export default function ClientesABM() {
    const [clientes, setClientes] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [search, setSearch] = useState("");
    const [searchDebounced, setSearchDebounced] = useState("");
    const [page, setPage] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [totalItems, setTotalItems] = useState(0);
    const [modalAbierto, setModalAbierto] = useState(false);
    const [clienteEdit, setClienteEdit] = useState(null);
    const [guardando, setGuardando] = useState(false);
    const [toggleModal, setToggleModal] = useState(null);
    // Países compartidos con cache (hook); ciudades cargan por selección local.
    const { paises } = usePaises();
    const [ciudades, setCiudades] = useState([]);

    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchDebounced(search);
            setPage(0);
        }, DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [search]);

    const cargarClientes = useCallback(async () => {
        setLoading(true);
        setError(null);

        try {
            const res = await getClientes({
                search: searchDebounced,
                page,
                pageSize: 10,
                sortBy: "idCliente",
                sortDir: "ASC",
            });

            const body = res.data ?? {};
            setClientes(Array.isArray(body.content) ? body.content : []);
            setTotalPages(
                typeof body.totalPages === "number" ? body.totalPages : 0,
            );
            setTotalItems(
                typeof body.totalElements === "number" ? body.totalElements : 0,
            );
        } catch (err) {
            console.error("Error al cargar clientes:", err);
            const detalle = apiErrorMessage(err);
            setError(
                detalle && detalle !== "Error de red"
                    ? `No se pudieron cargar los clientes: ${detalle}`
                    : "No se pudieron cargar los clientes. Verificá la conexión y el servidor.",
            );
        } finally {
            setLoading(false);
        }
    }, [searchDebounced, page]);

    useEffect(() => {
        cargarClientes();
    }, [cargarClientes]);

    function handleNuevo() {
        setClienteEdit(null);
        setCiudades([]);
        setModalAbierto(true);
    }

    function handleSeleccionar(cliente) {
        setClienteEdit(cliente);
        if (cliente.idPais) handlePaisChange(cliente.idPais);
        setModalAbierto(true);
    }

    async function handlePaisChange(idPais) {
        if (!idPais) { setCiudades([]); return; }
        try {
            const c = await getCiudades(Number(idPais));
            setCiudades(c);
        } catch {
            setCiudades([]);
        }
    }

    function handleCerrarModal() {
        setModalAbierto(false);
        setClienteEdit(null);
    }

    async function handleGuardar(formData) {
        setGuardando(true);
        setError(null);

        const id = getClienteId(clienteEdit);

        try {
            if (id != null) {
                await updateCliente(id, formData);
            } else {
                await createCliente(formData);
            }
            handleCerrarModal();
            await cargarClientes();
        } catch (err) {
            console.error("Error al guardar cliente:", err);
            const detalle = apiErrorMessage(err);
            setError(
                detalle && detalle !== "Error de red"
                    ? `No se pudo guardar el cliente: ${detalle}`
                    : "No se pudo guardar el cliente. Revisá los datos e intentá de nuevo.",
            );
        } finally {
            setGuardando(false);
        }
    }

    async function handleToggleActivo(cliente) {
        const id = getClienteId(cliente);
        if (id == null) return;

        const esJuridica = cliente.tipoCliente === "JURIDICA" || cliente.tipoDocumento === "RUC";
        const nombre = (esJuridica
            ? (cliente.nombre ?? cliente.razonSocial ?? cliente.firstName)
            : cliente.razonSocial ||
              [cliente.nombre ?? cliente.firstName ?? cliente.name, cliente.apellido ?? cliente.lastName].filter(Boolean).join(" ").trim()
        ) || `cliente #${id}`;

        setToggleModal({ id, nombre, activo: cliente.activo !== false });
    }

    async function handleConfirmToggle() {
        if (!toggleModal) return;
        const { id } = toggleModal;

        setError(null);
        try {
            await toggleActivoCliente(id);
            await cargarClientes();
        } catch (err) {
            console.error("Error al cambiar estado:", err);
            setError("No se pudo cambiar el estado del cliente.");
        } finally {
            setToggleModal(null);
        }
    }

    return (
        <div className="space-y-6">
      <PageHeader backTo="/ventas" title="Agenda de clientes" />

            {error && (
                <div className="mb-4 px-4 bg-[var(--state-red-dim)] border border-red-500/30 text-[var(--state-red)] text-sm rounded-none py-3">
                    {error}
                </div>
            )}

            <ClientesTabla
                clientes={clientes}
                loading={loading}
                search={search}
                onSearch={setSearch}
                onSeleccionar={handleSeleccionar}
                onToggleActivo={handleToggleActivo}
                onNuevo={handleNuevo}
                paginacion={{ page, totalPages }}
                onPageChange={setPage}
                totalItems={totalItems}
                pageSize={10}
            />

            <ClientesModal
                abierto={modalAbierto}
                clienteEdit={clienteEdit}
                guardando={guardando}
                paises={paises}
                ciudades={ciudades}
                onGuardar={handleGuardar}
                onCerrar={handleCerrarModal}
                onPaisChange={handlePaisChange}
            />

            {/* Modal confirmar toggle activo/inactivo */}
            {toggleModal && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-[var(--bg-panel)] border border-[var(--border)] rounded-none w-full max-w-md overflow-hidden shadow-2xl">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
                            <div>
                                <h2 className="text-lg font-semibold text-[var(--text-1)]">
                                    {toggleModal.activo ? "Inactivar Cliente" : "Activar Cliente"}
                                </h2>
                                <p className="text-xs text-[var(--text-3)] mt-0.5">
                                    {toggleModal.nombre}
                                </p>
                            </div>
                            <button
                                onClick={() => setToggleModal(null)}
                                className="p-1 text-[var(--text-3)] hover:text-[var(--text-1)] transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <p className="text-sm text-[var(--text-2)]">
                                ¿{toggleModal.activo ? "Inactivar" : "Activar"} a <strong>{toggleModal.nombre}</strong>?
                            </p>
                            <div className="flex items-center justify-end gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setToggleModal(null)}
                                    className="rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2.5 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmToggle}
                                    className="rounded-none bg-red-500 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-400"
                                >
                                    <Ban className="w-4 h-4 inline mr-1 -mt-0.5" />
                                    {toggleModal.activo ? "Inactivar" : "Activar"}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
