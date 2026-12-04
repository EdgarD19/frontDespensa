import { Link } from "react-router-dom";
import { Tags, Globe, FileText, Building2 } from "lucide-react";
import { hubCardClass as cardClass, hubIconClass } from "../../components/ui/hubStyles";
import PageHeader from "../../components/ui/PageHeader";

const MODULOS = [
  {
    to: "/configuracion/categorias",
    label: "Categorías y subcategorías",
    descripcion: "Agrega y organiza las categorías y subcategorías de productos.",
    icon: Tags,
  },
  {
    to: "/configuracion/paises",
    label: "Países y ciudades",
    descripcion: "Agrega y actualiza los países y ciudades del sistema.",
    icon: Globe,
  },
  {
    to: "/configuracion/comprobantes",
    label: "Comprobantes (DNIT)",
    descripcion: "Registra el timbrado DNIT y la numeración de las facturas.",
    icon: FileText,
  },
  {
    to: "/configuracion/empresa",
    label: "Datos de la empresa",
    descripcion: "Razón social, RUC y datos que aparecen en el ticket de venta.",
    icon: Building2,
  },
];

export default function ConfiguracionHub() {
  return (
    <div className="space-y-6">
      <PageHeader title="Configuración" subtitle="Selecciona una opción para continuar" />

      <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
        {MODULOS.map((m) => {
          const { to, label, descripcion, icon: Icon } = m;
          return (
            <Link key={label} to={to} className={cardClass}>
              <div className="flex flex-col items-center justify-center gap-3">
                <div className={hubIconClass}>
                  <Icon className="w-8 h-8" aria-hidden />
                </div>
                <div className="text-center space-y-1">
                  <p className="text-base font-semibold text-[var(--text-1)] leading-tight">{label}</p>
                  <p className="text-xs text-[var(--text-3)] leading-relaxed line-clamp-2">{descripcion}</p>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
