import { useState, useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Package,
  ShoppingCart,
  Wallet,
  PanelLeftClose,
  PanelLeftOpen,
  Store,
  TrendingUp,
  Settings,
  Sun,
  Moon,
} from "lucide-react";

const links = [
  { to: "/ventas", label: "Ventas", icon: ShoppingCart },
  { to: "/inventario", label: "Inventario", icon: Package },
  { to: "/compras", label: "Compras", icon: TrendingUp },
  { to: "/caja", label: "Caja", icon: Wallet },
  { to: "/configuracion", label: "Configuración", icon: Settings },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();

  // Tema claro/oscuro: activa [data-theme] en <html> y queda recordado.
  // El modo light aún está a medias (falta barrer los textos white/xx de las
  // páginas), pero los tokens de fondo/borde/campo ya conmutan.
  const [tema, setTema] = useState(() => {
    try { return localStorage.getItem("despensa_tema") || "dark"; } catch { return "dark"; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = tema;
    try { localStorage.setItem("despensa_tema", tema); } catch { /* sin persistencia */ }
  }, [tema]);

  return (
    <aside
      style={{ width: collapsed ? "92px" : "220px" }}
      className="sticky top-0 h-screen overflow-hidden flex-shrink-0 flex flex-col bg-white/[0.03] text-white/50 border-r border-white/10 transition-all duration-300 ease-in-out"
    >
      {/* Logo */}
      <div className="h-16 flex items-center border-b border-white/10 flex-shrink-0 px-4 overflow-hidden">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-none bg-[var(--accent)]/10 border border-[var(--accent)]/20 flex items-center justify-center flex-shrink-0">
            <Store className="w-5 h-5 text-[var(--accent)]" />
          </div>
          {!collapsed && (
            <div className="overflow-hidden min-w-0">
              <p className="text-sm font-semibold text-white whitespace-nowrap leading-tight">
                Despensa
              </p>
              <p className="text-[10px] text-white/30 whitespace-nowrap leading-tight">
                Panel de control
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Nav: siempre visible, sin scroll */}
      <nav className="flex flex-col gap-2 p-3 flex-1">
        {!collapsed && (
          <p className="text-[10px] font-semibold text-white/30 uppercase tracking-widest px-3 mb-1">
            Menu
          </p>
        )}
        {links.map((link) => {
          const Icon = link.icon;
          const isActiveInventario =
            link.to === "/inventario" && location.pathname.startsWith("/inventario");
          const isActiveConfiguracion =
            link.to === "/configuracion" && location.pathname.startsWith("/configuracion");
          return (
            <NavLink
              key={link.to}
              to={link.to}
              title={collapsed ? link.label : undefined}
              className={({ isActive }) => {
                const active = isActive || isActiveInventario || isActiveConfiguracion;
                return [
                  "relative flex items-center rounded-none transition-all duration-200 overflow-hidden group",
                  // Colapsado: iconos grandes y MÁS SEPARADOS (más padding vertical)
                  collapsed
                    ? "justify-center px-0 py-4"
                    : "gap-3.5 px-3 py-3",
                  active
                    ? "bg-[var(--accent)]/10 text-[var(--accent)]"
                    : "text-white/40 hover:bg-[#15151a] hover:text-[#b0b0c0]",
                ].join(" ");
              }}
            >
              {() => (
                <>
                  <Icon className={collapsed ? "w-6 h-6 flex-shrink-0" : "w-5 h-5 flex-shrink-0"} />
                  {!collapsed && (
                    <span className="text-[15px] font-medium whitespace-nowrap">{link.label}</span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Pie: modo claro/oscuro + collapse */}
      <div className="p-3 border-t border-white/10 flex-shrink-0 flex items-stretch gap-2">
        <button
          onClick={() => setTema(tema === "dark" ? "light" : "dark")}
          title={tema === "dark" ? "Modo claro" : "Modo oscuro"}
          aria-label={tema === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          className="w-14 flex items-center justify-center rounded-none text-white/50 hover:bg-[#15151a] hover:text-white transition-all duration-200 overflow-hidden py-3"
        >
          {tema === "dark" ? <Sun className="w-5 h-5 flex-shrink-0" /> : <Moon className="w-5 h-5 flex-shrink-0" />}
        </button>
        <button
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Expandir" : "Colapsar"}
          aria-label={collapsed ? "Expandir menú" : "Colapsar menú"}
          className={[
            "flex-1 flex items-center rounded-none text-white/50 hover:bg-[#15151a] hover:text-white transition-all duration-200 overflow-hidden",
            collapsed ? "justify-center px-0 py-4" : "gap-3.5 px-3 py-3",
          ].join(" ")}
        >
          {collapsed
            ? <PanelLeftOpen className="w-6 h-6 flex-shrink-0" />
            : (
              <>
                <PanelLeftClose className="w-5 h-5 flex-shrink-0" />
                <span className="text-[15px] font-medium whitespace-nowrap">Colapsar</span>
              </>
            )}
        </button>
      </div>
    </aside>
  );
}
