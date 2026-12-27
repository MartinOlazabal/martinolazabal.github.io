/**
 * efectos.js — los detalles de movimiento que acompañan el scroll y el mouse.
 *
 *   1. La boquilla del encabezado deja una línea de filamento al bajar.
 *   2. Las fotos se "imprimen" de abajo hacia arriba cuando aparecen.
 *   3. Las tarjetas se inclinan siguiendo el mouse.
 *
 * Nada de esto hace falta para usar la página: si falla, se lee igual.
 */

import { pocoMovimiento } from "./dibujo3d.js";

/** 1. Cuánto de la página recorriste, de 0 a 1, en la variable --avance. */
function avanceDeLectura() {
  const linea = document.querySelector(".avance");
  let pedido = false;
  const medir = () => {
    pedido = false;
    const total = document.documentElement.scrollHeight - window.innerHeight;
    linea.style.setProperty("--avance", total > 0 ? Math.min(1, window.scrollY / total) : 0);
  };
  // El evento scroll se dispara muchísimas veces: medimos una sola vez por cuadro.
  const pedir = () => {
    if (!pedido) { pedido = true; requestAnimationFrame(medir); }
  };
  window.addEventListener("scroll", pedir, { passive: true });
  window.addEventListener("resize", pedir);
  medir();
}

/** 2. Marca cada tarjeta la primera vez que se ve; el CSS hace la animación. */
function imprimirFotos(galeria) {
  if (pocoMovimiento.matches) return;
  const observador = new IntersectionObserver((entradas) => {
    for (const { isIntersecting, target } of entradas) {
      if (!isIntersecting) continue;
      // decode() espera a que la foto esté lista: si no, se animaría un recuadro vacío.
      // finally: si la foto falla, igual destapamos la tarjeta.
      target.querySelector(".tarjeta__img").decode().catch(() => {}).finally(() => {
        target.classList.replace("tarjeta--por-imprimir", "tarjeta--imprimiendo");
      });
      observador.unobserve(target);
    }
  }, { threshold: 0.15 });

  for (const tarjeta of galeria.querySelectorAll(".tarjeta")) {
    tarjeta.classList.add("tarjeta--por-imprimir");
    observador.observe(tarjeta);
  }
  galeria.addEventListener("animationend", (event) => {
    if (event.animationName === "imprime") {
      event.target.closest(".tarjeta")?.classList.remove("tarjeta--imprimiendo");
    }
  });
}

/** 3. Inclinación: solo con mouse, en el celular no tiene sentido. */
function inclinarTarjetas(galeria) {
  galeria.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || pocoMovimiento.matches) return;
    const tarjeta = event.target.closest(".tarjeta");
    if (!tarjeta) return;
    const caja = tarjeta.getBoundingClientRect();
    const x = (event.clientX - caja.left) / caja.width - 0.5;
    const y = (event.clientY - caja.top) / caja.height - 0.5;
    tarjeta.style.setProperty("--giro-y", `${(x * 9).toFixed(2)}deg`);
    tarjeta.style.setProperty("--giro-x", `${(-y * 7).toFixed(2)}deg`);
  });
  // pointerout sí "burbujea" (pointerleave no), así que sirve para delegar.
  galeria.addEventListener("pointerout", (event) => {
    const tarjeta = event.target.closest(".tarjeta");
    if (!tarjeta || tarjeta.contains(event.relatedTarget)) return;
    tarjeta.style.removeProperty("--giro-x");
    tarjeta.style.removeProperty("--giro-y");
  });
}

export function iniciarEfectos() {
  const galeria = document.querySelector(".galeria");
  avanceDeLectura();
  imprimirFotos(galeria);
  inclinarTarjetas(galeria);
}
