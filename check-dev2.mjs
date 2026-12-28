import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:5173/compras/devoluciones-intercambios/devoluciones", { waitUntil: "networkidle" });
await page.waitForTimeout(1800);
await page.click('button:has-text("Nueva devolución")').catch(() => {});
await page.waitForTimeout(1200);
// click en la primera fila clicable de la tabla del selector (paso 1)
const filas = page.locator("table tbody tr");
const n = await filas.count();
let seleccionada = false;
for (let i = 0; i < n && !seleccionada; i++) {
  const fila = filas.nth(i);
  const cls = (await fila.getAttribute("class")) || "";
  if (cls.includes("opacity-40") || cls.includes("pointer-events-none")) continue;
  await fila.click().catch(() => {});
  await page.waitForTimeout(1500);
  const paso2 = await page.evaluate(() =>
    [...document.querySelectorAll("th")].some((t) => t.textContent.trim() === "Comprado")
  );
  if (paso2) seleccionada = true;
}
const res = await page.evaluate(() => {
  const ths = [...document.querySelectorAll("th")].map((t) => t.textContent.trim());
  return { ths, tieneYaDev: ths.includes("Ya dev."), tieneComprado: ths.includes("Comprado") };
});
console.log(JSON.stringify(res, null, 1));
console.log("errors:", errors.length ? errors : "none");
await browser.close();
