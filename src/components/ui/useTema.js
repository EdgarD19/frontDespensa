import { useState } from "react";
import { flushSync } from "react-dom";

/** Clave nueva del tema. El script inline de index.html lee la misma. */
export const CLAVE_TEMA = "tema";

/* Clave del toggle anterior: se sigue escribiendo para no perder la preferencia. */
const CLAVE_TEMA_ANTERIOR = "despensa_tema";

/* Color de la barra del navegador en mobile, igual al lienzo de cada tema. */
const COLOR_BARRA = { oscuro: "#0b0f14", claro: "#f4f5f7" };

/*
 * El círculo recorre toda la pantalla: más corto que esto se lee como un
 * parpadeo, más largo frena al que solo quería cambiar. Curva simétrica porque
 * arranca y termina en reposo, sin gesto que le pase velocidad.
 */
const DURACION = 700;
const CURVA = "cubic-bezier(0.65, 0, 0.35, 1)";

const actual = () =>
  document.documentElement.dataset.theme === "light" ? "claro" : "oscuro";

function aplicar(tema) {
  const raiz = document.documentElement;
  const oscuro = tema === "oscuro";

  raiz.dataset.theme = oscuro ? "dark" : "light";
  raiz.classList.toggle("dark", oscuro);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", COLOR_BARRA[tema]);

  try {
    localStorage.setItem(CLAVE_TEMA, tema);
    localStorage.setItem(CLAVE_TEMA_ANTERIOR, oscuro ? "dark" : "light");
  } catch {
    // Sin storage (modo privado) el tema dura lo que la pestaña.
  }
}

export function useTema() {
  // El script inline de index.html deja data-theme listo antes de montar React.
  const [tema, setTema] = useState(actual);

  const alternar = (origen) => {
    const nuevo = actual() === "oscuro" ? "claro" : "oscuro";

    if (!document.startViewTransition) {
      aplicar(nuevo);
      setTema(nuevo);
      return;
    }

    // Dentro del callback el DOM ya tiene que estar en el tema nuevo: la
    // captura de "después" se toma al salir de acá.
    const transicion = document.startViewTransition(() => {
      aplicar(nuevo);
      flushSync(() => setTema(nuevo));
    });

    // Con menos movimiento queda el fundido del navegador (ver tema.css).
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const { x, y } = origen;
    // Hasta la esquina más lejana: si no, el círculo deja un rincón sin cubrir.
    const radio = Math.hypot(
      Math.max(x, innerWidth - x),
      Math.max(y, innerHeight - y),
    );

    void transicion.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${radio}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: DURACION,
            easing: CURVA,
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {
        // Si el navegador cancela la transición, el tema ya quedó aplicado.
      });
  };

  return [tema, alternar];
}
