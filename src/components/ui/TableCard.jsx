import { TABLE_SHELL } from "./styles";

/**
 * Contenedor estándar de tablas: mismo borde, fondo y ancho exterior en todas
 * las páginas, con scroll horizontal cuando la tabla no entra.
 */
export default function TableCard({ className = "", children, ...rest }) {
  return (
    <div className={`${TABLE_SHELL} ${className}`} {...rest}>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}
