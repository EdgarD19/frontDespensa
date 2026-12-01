// Verificación del modo light: recorre las pantallas del sistema con el tema
// claro activado, toma capturas y corre axe (regla color-contrast) en cada una.
//
// Uso:
//   node scripts/verificar-light.mjs                 (screenshots + informe)
//   node scripts/verificar-light.mjs --dark          (misma corrida en oscuro)
//
// Salidas: /Users/temp/Desktop/light-screens/*.png y un resumen en consola.

import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";

const MODO = process.argv.includes("--dark") ? "dark" : "light";
const BASE = "http://localhost:5173";
const SALIDA = path.join("/Users/temp/Desktop", `light-screens-${MODO}`);
fs.mkdirSync(SALIDA, { recursive: true });

const PAGINAS = [
  ["hub-ventas", "/ventas"],
  ["pos", "/ventas/registro"],
  ["historial-ventas", "/ventas/consultas/historial"],
  ["dashboard-ventas", "/ventas/dashboard"],
  ["clientes", "/ventas/clientes"],
  ["intercambios", "/ventas/devoluciones/intercambios"],
  ["anulaciones", "/ventas/devoluciones/anulaciones"],
  ["hub-inventario", "/inventario"],
  ["abm-productos", "/inventario/abm"],
  ["consulta-inventario", "/inventario/consulta"],
  ["ajuste-inventario", "/inventario/ajuste"],
  ["maestros", "/inventario/maestros"],
  ["hub-compras", "/compras"],
  ["factura-compra", "/compras/factura"],
  ["pedidos", "/compras/pedidos"],
  ["proveedores", "/compras/proveedores"],
  ["facturas-compra", "/compras/consultas/facturas"],
  ["reportes-compras", "/compras/consultas/reportes"],
  ["devoluciones-proveedor", "/compras/devoluciones-intercambios/devoluciones"],
  ["hub-caja", "/caja"],
  ["caja-apertura", "/caja/apertura-cierre"],
  ["caja-movimientos", "/caja/ingresos-egresos"],
  ["caja-dashboard", "/caja/dashboard"],
  ["hub-configuracion", "/configuracion"],
  ["categorias", "/configuracion/categorias"],
  ["paises", "/configuracion/paises"],
  ["comprobantes", "/configuracion/comprobantes"],
  ["empresa", "/configuracion/empresa"],
];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

// Tema ANTES de que la app cargue (el sidebar lee localStorage al montar).
await context.addInitScript((tema) => {
  try { localStorage.setItem("despensa_tema", tema); } catch { /* sin storage */ }
}, MODO);

const resumen = [];
const page = await context.newPage();

for (const [nombre, ruta] of PAGINAS) {
  try {
    await page.goto(BASE + ruta, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(700); // chunk lazy + render

    await page.screenshot({ path: path.join(SALIDA, `${nombre}.png`), fullPage: false });

    const axe = await new AxeBuilder({ page }).options({ runOnly: ["color-contrast"] }).analyze();
    const serios = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    resumen.push({ pagina: nombre, violaciones: serios.length, total: axe.violations.length });
    console.log(
      `${nombre.padEnd(22)} contrast-serias: ${String(serios.length).padStart(3)}  (total ${axe.violations.length})`
    );
  } catch (e) {
    resumen.push({ pagina: nombre, error: e?.message || String(e) });
    console.log(`${nombre.padEnd(22)} ERROR: ${e?.message || e}`);
  }
}

await browser.close();

fs.writeFileSync(
  path.join(SALIDA, `resumen-${MODO}.json`),
  JSON.stringify(resumen, null, 2)
);
console.log(`\nCapturas e informe en: ${SALIDA}`);
