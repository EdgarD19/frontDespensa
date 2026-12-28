import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let guardado = null;
await page.route("**/api/proveedores", async (route) => {
  const method = route.request().method();
  if (method === "POST" || method === "PUT") {
    guardado = route.request().postDataJSON();
    await route.fulfill({ status: method === "POST" ? 201 : 200, contentType: "application/json", body: JSON.stringify({ data: { idProveedor: 999, ...guardado, activo: true }, mensaje: "ok" }) });
    return;
  }
  await route.continue();
});

async function abrirYllenar(nombre, apellido, doc, dv, contactoNombre, cel) {
  await page.click('button:has-text("Nuevo proveedor")').catch(() => {});
  await page.waitForTimeout(700);
  await page.selectOption("select >> nth=0", { label: "Paraguay" });
  await page.waitForTimeout(900); // ciudades cargan async
  await page.selectOption("select[name='idCiudad']", { index: 1 });
  await page.fill('input[placeholder="Nombre"]', nombre);
  await page.fill('input[placeholder="Apellido"]', apellido);
  await page.fill('input[placeholder="1234567"]', doc);
  await page.fill('input[placeholder="DV"]', dv);
  if (contactoNombre) await page.fill('input[placeholder="Persona de contacto"]', contactoNombre);
  await page.fill('input[placeholder="961000000"]', cel);
  await page.click('button:has-text("Agregar proveedor")');
  await page.waitForTimeout(900);
}

await page.goto("http://localhost:5173/compras/proveedores", { waitUntil: "networkidle" });
await page.waitForTimeout(1800);

await abrirYllenar("Test Proveedor", "QA", "4567890", "3", null, "981123456");
console.log("CASO 1 (sin nombre contacto):", JSON.stringify(guardado?.personaContacto));

await abrirYllenar("Test Dos", "QB", "4567891", "4", "Juan Perez", "981654321");
console.log("CASO 2 (con nombre contacto):", JSON.stringify(guardado?.personaContacto));

console.log("pageerrors:", errors.length ? errors : "none");
await browser.close();
