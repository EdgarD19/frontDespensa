import { Outlet, useMatches } from "react-router-dom";
import { Suspense } from "react";
import Sidebar from "./Sidebar";
import CargandoPantalla from "../ui/CargandoPantalla";

export default function MainLayout() {
  // Las pantallas operativas (POS) declaran `handle={{ fullWidth: true }}`
  // en su ruta. Así el layout decide el contenedor, no la página.
  const fullWidth = useMatches().some((match) => match.handle?.fullWidth);

  return (
    <div className="flex min-h-screen bg-[var(--bg-main)]">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        {/* El límite de Suspense está AQUÍ (dentro del layout): el sidebar
            permanece montado mientras baja el chunk de la pantalla destino. */}
        <main className="flex-1 overflow-auto">
          <div
            className={
              fullWidth
                ? "h-full w-full"
                : "mx-auto w-full max-w-7xl px-8 py-8"
            }
          >
            <Suspense fallback={<CargandoPantalla />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
