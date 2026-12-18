import { Link } from "react-router-dom";
import { RotateCcw, ArrowLeftRight, Ban } from "lucide-react";
import { hubCardClass as cardClass, hubIconClass } from "../../../components/ui/hubStyles";
import PageHeader from "../../../components/ui/PageHeader";

const SUB_MODULOS = [
  {
    to: "/compras/devoluciones-intercambios/devoluciones",
    label: "Devolución",
    icon: RotateCcw,
  },
  {
    to: "/compras/devoluciones-intercambios/intercambios",
    label: "Intercambio",
    icon: ArrowLeftRight,
  },
  {
    to: "/compras/devoluciones-intercambios/anulaciones",
    label: "Anulación",
    icon: Ban,
  },
];

export default function DevolucionesIntercambiosHub() {
  return (
    <div className="space-y-6">
      <PageHeader
        backTo="/compras"
        title="Devoluciones e Intercambios"
        subtitle="Registrar devoluciones, intercambios y anulaciones de compras"
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {SUB_MODULOS.map((m) => (
          <Link key={m.label} to={m.to} className={cardClass}>
            <div className="flex flex-col items-center justify-center gap-3">
              <div className={hubIconClass}>
                <m.icon className="w-8 h-8" aria-hidden />
              </div>
              <p className="text-base font-semibold text-[var(--text-1)] leading-tight">{m.label}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
