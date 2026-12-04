import { useState } from "react";

import PageHeader from "../../components/ui/PageHeader";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { CategoriasProvider, SeccionCategorias, SeccionSubcategorias } from "../inventario/maestros/MaestrosABM";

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

export default function CategoriasABM() {
  return (
    <CategoriasProvider>
      <div className="max-w-4xl mx-auto py-8 px-4 space-y-6">
        <PageHeader
          backTo="/configuracion"
          title="Categorías y subcategorías"
          subtitle="Agrega y organiza las categorías y subcategorías de productos"
        />
        <div className="space-y-5">
          <AccordionSection titulo="Categorías" defaultOpen={true}>
            <SeccionCategorias />
          </AccordionSection>
          <AccordionSection titulo="Subcategorías">
            <SeccionSubcategorias />
          </AccordionSection>
        </div>
      </div>
    </CategoriasProvider>
  );
}