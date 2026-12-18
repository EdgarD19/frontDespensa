import { Sun, Moon } from "lucide-react";
import { useTema } from "./useTema";

/*
 * Botón de tema del sidebar. El círculo de la transición nace del centro del
 * botón (también con teclado), no del punto exacto del clic.
 */
export function BotonTema({ collapsed = false }) {
  const [tema, alternar] = useTema();
  const etiqueta =
    tema === "claro"
      ? "Pasar a tema oscuro"
      : tema === "oscuro"
        ? "Pasar a tema claro"
        : "Cambiar tema";

  const Icono = tema === "oscuro" ? Sun : Moon;

  return (
    <button
      type="button"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        alternar({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
      aria-label={etiqueta}
      title={etiqueta}
      className={[
        "flex items-center rounded-none text-[var(--text-3)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)] transition-colors duration-200 overflow-hidden active:scale-95",
        collapsed ? "justify-center px-0 py-2.5" : "gap-3.5 px-3 py-2.5",
      ].join(" ")}
    >
      <Icono className="w-5 h-5 flex-shrink-0" />
      {!collapsed && (
        <span className="text-[15px] font-medium whitespace-nowrap">{etiqueta}</span>
      )}
    </button>
  );
}
