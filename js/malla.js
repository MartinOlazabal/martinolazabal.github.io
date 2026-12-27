/**
 * malla.js — la malla de hexágonos de Contacto, inspirada en el posavasos articulado.
 *
 * Cada hexágono es un "resorte": quiere volver a su lugar, y el mouse (o el
 * dedo) lo empuja. En cada cuadro:
 *     velocidad += fuerza hacia su lugar + empujón
 *     velocidad *= rozamiento   (si no, oscilaría para siempre)
 *     posición  += velocidad
 */

import { ajustarLienzo, pocoMovimiento } from "./dibujo3d.js";
import { colorCSS } from "./filamento.js";

const RADIO = 25;
const ALCANCE = 120;

export function iniciarMalla() {
  const canvas = document.querySelector(".malla");
  let lienzo, hexagonos = [], cuadro = 0, visible = false;
  let puntero = null;

  function armar() {
    lienzo = ajustarLienzo(canvas);
    hexagonos = [];
    const dx = RADIO * 1.86, dy = RADIO * 1.61;
    for (let fila = 0; fila * dy < lienzo.alto + RADIO; fila++) {
      for (let col = 0; col * dx < lienzo.ancho + RADIO * 2; col++) {
        const x = col * dx + (fila % 2) * dx / 2, y = fila * dy + RADIO * 0.6;
        hexagonos.push({ ox: x, oy: y, x, y, vx: 0, vy: 0 });
      }
    }
    dibujar();
  }

  function dibujar() {
    const { ctx, ancho, alto } = lienzo;
    const encendido = colorCSS("chispa"), quieto = colorCSS("sobre-banda");
    ctx.clearRect(0, 0, ancho, alto);
    for (const h of hexagonos) {
      const corrido = Math.min(1, Math.hypot(h.x - h.ox, h.y - h.oy) / 16);
      const r = RADIO * (1 - corrido * 0.14);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i + 0.5) * Math.PI / 3 + corrido * 0.7;
        ctx.lineTo(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r);
      }
      ctx.closePath();
      // Quieto: apenas se marca. Cuanto más se corre, más se enciende.
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = quieto;
      ctx.fill();
      ctx.globalAlpha = corrido;
      ctx.fillStyle = encendido;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function mover() {
    cuadro = 0;
    let energia = 0;
    for (const h of hexagonos) {
      h.vx += (h.ox - h.x) * 0.06;
      h.vy += (h.oy - h.y) * 0.06;
      if (puntero) {
        const dx = h.x - puntero.x, dy = h.y - puntero.y, d = Math.hypot(dx, dy) || 1;
        if (d < ALCANCE) {
          const fuerza = (1 - d / ALCANCE) * 2.4;
          h.vx += (dx / d) * fuerza;
          h.vy += (dy / d) * fuerza;
        }
      }
      h.vx *= 0.86; h.vy *= 0.86;
      h.x += h.vx; h.y += h.vy;
      energia = Math.max(energia, Math.abs(h.vx), Math.abs(h.vy));
    }
    dibujar();
    if (visible && (puntero || energia > 0.02)) pedir();   // quietos: dejamos de gastar cuadros
  }
  const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(mover); };

  function ubicar(event) {
    if (pocoMovimiento.matches) return;
    const caja = canvas.getBoundingClientRect();
    puntero = { x: event.clientX - caja.left, y: event.clientY - caja.top };
    pedir();
  }
  canvas.addEventListener("pointermove", ubicar);
  canvas.addEventListener("pointerdown", (event) => {
    ubicar(event);
    if (!puntero) return;
    // Un toque manda una onda que empuja a todos, más fuerte cuanto más cerca.
    for (const h of hexagonos) {
      const dx = h.x - puntero.x, dy = h.y - puntero.y, d = Math.hypot(dx, dy) || 1;
      const golpe = 900 / (d + 45);
      h.vx += (dx / d) * golpe;
      h.vy += (dy / d) * golpe;
    }
  });
  for (const fin of ["pointerleave", "pointercancel"]) {
    canvas.addEventListener(fin, () => { puntero = null; });
  }

  document.addEventListener("colores", () => lienzo && dibujar());
  new ResizeObserver(armar).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) pedir(); }).observe(canvas);
}
