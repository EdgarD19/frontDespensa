/**
 * El backend no tiene campo propio para el celular del contacto: viaja embebido
 * en `personaContacto`. Formatos soportados:
 *   "Nombre · cel +5959XXXXXXXX"  (nombre + celular)
 *   "cel +5959XXXXXXXX"           (solo celular, sin nombre)
 *   "Nombre"                      (contacto sin celular)
 */

/** Separa `personaContacto` en { nombre, celular }. */
export function parseContacto(personaContacto) {
  const s = String(personaContacto ?? "").trim();
  // El "·" y el nombre son opcionales: "cel +5959..." (sin nombre) también matchea.
  const m = /^(?:(.*?)\s*·\s*)?cel\s*(\+5959\d{8})$/.exec(s);
  if (m) return { nombre: (m[1] ?? "").trim(), celular: m[2] };
  return { nombre: s, celular: "" };
}

/** Une nombre + celular en el texto que persiste el backend. */
export function armarContacto(nombre, celular) {
  return [String(nombre ?? "").trim(), celular ? `cel ${celular}` : ""]
    .filter(Boolean)
    .join(" · ");
}
