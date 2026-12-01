/**
 * Clases canónicas del proyecto (token único de diseño).
 * Importar y reutilizar; NO hardcodear variantes locales.
 *
 * Regla de modo light: los colores van por variables CSS (--border, --bg-field,
 * --bg-panel, --text-1…) definidas en index.css. El tema claro solo redefine
 * esas variables; ninguna clase de acá hardcodea un color.
 */

/** Fila entera del thead: fondo tenue + texto tenue + uppercase espaciado. */
export const THEAD_ROW =
  "text-left text-xs uppercase tracking-wider text-[var(--text-3)] bg-[var(--bg-subtle)] border-b border-[var(--border)]";

/** <th> base (agregar w-/px- al uso). */
export const THEAD_TH = "px-4 py-3 font-medium";

/** Panel contenedor estándar de tablas. */
export const TABLE_SHELL = "overflow-hidden rounded-none border border-[var(--border)] bg-[var(--bg-panel)]";

/** Card contenedora estándar del proyecto. */
export const CARD =
  "rounded-none border border-[var(--border)] bg-[var(--bg-field)]";

/** Panel de modal estándar (interior del overlay). */
export const MODAL_SHELL =
  "rounded-none border border-[var(--border)] bg-[var(--bg-panel)] shadow-[var(--shadow-panel)]";

/** Etiqueta de campo / overline. */
export const LABEL = "text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--text-3)]";

/** Input estándar de formulario (h-11, borde hairline, fondo sutil). */
export const INPUT =
  "h-11 w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 text-sm text-[var(--text-1)] outline-none placeholder:text-[var(--text-4)] transition-colors focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50";

/** Input compacto para barras de filtros y selects de una fila. */
export const INPUT_COMPACTO =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-2.5 py-1.5 text-sm text-[var(--text-1)] outline-none placeholder:text-[var(--text-4)] transition-colors focus:border-[var(--accent)]";

/** Textarea estándar (usa INPUT con resize). */
export const TEXTAREA =
  "w-full rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-3 py-2.5 text-sm text-[var(--text-1)] outline-none placeholder:text-[var(--text-4)] transition-colors focus:border-[var(--accent)]";

/** Botones */
export const BTN_PRIMARIO =
  "flex items-center gap-2 rounded-none bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40";

export const BTN_SECUNDARIO =
  "rounded-none border border-[var(--border)] bg-[var(--bg-field)] px-4 py-2.5 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]";

export const BTN_PELIGROSO =
  "rounded-none bg-red-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-400 disabled:opacity-40";

/** Chip / badge neutro de estado (color por clase extra según uso). */
export const BADGE = "text-xs px-2 py-0.5 rounded-full whitespace-nowrap";
