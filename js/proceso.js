/**
 * proceso.js — los cuatro dibujos de "Cómo trabajo".
 *
 * Es la MISMA pieza en cuatro estados: boceto, malla 3D, a medio imprimir y
 * terminada. Usa la forma y el filamento elegidos en la impresora de la portada.
 */

import { FORMAS, cortar } from "./formas.js";
import { crearCamara, dibujarCapa, ajustarLienzo, aRGB, trazar } from "./dibujo3d.js";
import { colorCSS } from "./filamento.js";

let forma = FORMAS[0];

/** Cada dibujante recibe (ctx, capas, camara, color). */
const DIBUJANTES = {
  boceto(ctx, capas, camara) {
    // Pocas líneas, punteadas, y una cota con la altura: la idea en papel.
    ctx.strokeStyle = colorCSS("tinta");
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 5]);
    for (const i of [0, Math.floor(capas.length / 2), capas.length - 1]) {
      contornos(ctx, capas[i], camara);
    }
    ctx.setLineDash([]);
    const [, abajo] = camara(0, 0, 0), [, arriba] = camara(0, 0, forma.alto);
    const x = camara(0, 0, 0)[0] - 58 * camara.escala;
    ctx.beginPath();
    ctx.moveTo(x, abajo); ctx.lineTo(x, arriba);
    for (const y of [abajo, arriba]) { ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); }
    ctx.stroke();
  },
  malla(ctx, capas, camara) {
    ctx.strokeStyle = colorCSS("tinta");
    ctx.lineWidth = 0.9;
    const salto = Math.max(1, Math.round(capas.length / 13));
    for (let i = 0; i < capas.length; i += salto) contornos(ctx, capas[i], camara);
    contornos(ctx, capas.at(-1), camara);
  },
  capas(ctx, capas, camara, color) {
    ctx.strokeStyle = colorCSS("tinta");
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.35;
    contornos(ctx, capas.at(-1), camara);      // lo que falta, apenas marcado
    ctx.globalAlpha = 1;
    solidas(ctx, capas.slice(0, Math.ceil(capas.length * 0.55)), camara, color);
  },
  terminada(ctx, capas, camara, color) {
    solidas(ctx, capas, camara, color);
  },
};

function contornos(ctx, capa, camara) {
  for (const isla of capa.islas) {
    ctx.beginPath();
    [isla.fuera, ...isla.huecos].forEach((c) => trazar(ctx, c, capa.z, camara));
    ctx.stroke();
  }
}
function solidas(ctx, capas, camara, color) {
  capas.forEach((capa, i) => dibujarCapa(ctx, capa, forma.capa, i, color, camara));
}

function dibujar(canvas, giroExtra = 0) {
  if (!canvas.clientWidth) return;
  const { ctx, ancho, alto } = ajustarLienzo(canvas);
  const escala = Math.min(ancho / 128, alto / 132);
  // Centramos según la altura de la pieza: el posavasos es casi plano.
  const base = alto / 2 + forma.alto * escala * 0.44;
  const camara = crearCamara(ancho / 2, base, escala, forma.giro + giroExtra);
  DIBUJANTES[canvas.dataset.modo](ctx, cortar(forma), camara, aRGB(colorCSS("acento")));
}

export function iniciarProceso() {
  const lienzos = [...document.querySelectorAll(".proceso__dibujo")];
  const todos = () => lienzos.forEach((c) => dibujar(c));

  document.addEventListener("forma", (event) => { forma = event.detail; todos(); });
  document.addEventListener("colores", todos);
  const observador = new ResizeObserver(todos);

  for (const canvas of lienzos) {
    observador.observe(canvas);
    // Al mover el mouse sobre un paso, su pieza gira acompañándolo.
    const paso = canvas.closest(".proceso__paso");
    paso.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const caja = paso.getBoundingClientRect();
      dibujar(canvas, -((event.clientX - caja.left) / caja.width - 0.5) * 3);
    });
    paso.addEventListener("pointerleave", () => dibujar(canvas));
  }
}
