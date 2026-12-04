import { Link } from "react-router-dom";
import { ClipboardList, Package, Search } from "lucide-react";
import { hubCardClass as cardClass, hubIconClass } from "../../components/ui/hubStyles";
import PageHeader from "../../components/ui/PageHeader";

const MODULOS = [
  {
    to: "/inventario/abm",
    label: "Productos",
    descripcion: "Agrega, busca o actualiza los productos con sus precios.",
    icon: Package,
  },
  {
    to: "/inventario/consulta",
    label: "Consulta de inventario",
    descripcion: "Ubica productos por nombre, categoría y estado de stock.",
    icon: Search,
  },
  {
    to: "/inventario/ajuste",
    label: "Ajuste de stock",
    descripcion: "Registra entradas, salidas y correcciones de stock.",
    icon: ClipboardList,
  },
];

export default function InventarioHub() {
  return (
    <div className="space-y-6">
      <PageHeader title="Inventario" subtitle="Selecciona una opción para continuar" />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {MODULOS.map((m) => {
          const { to, label, descripcion, icon: Icon } = m;
          return (
          <Link
            key={to}
            to={to}
            className={cardClass}
          >
            <div className={hubIconClass}>
              <Icon className="w-8 h-8" aria-hidden />
            </div>
            <div className="text-center space-y-1">
              <p className="text-base font-semibold text-[var(--text-1)] group-hover:text-[var(--text-1)] transition-colors leading-tight">
                {label}
              </p>
              {descripcion && (
                <p className="text-xs text-[var(--text-3)] leading-relaxed line-clamp-2">{descripcion}</p>
              )}
            </div>
          </Link>
          );
        })}
      </div>
    </div>
  );
}
