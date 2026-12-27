/**
 * dibujo3d.js — un dibujante 3D chiquito sobre <canvas>, sin librerías.
 *
 * Dos ideas alcanzan para todo:
 *   1. PROYECTAR: pasar un punto (x, y, z) a un punto de la pantalla.
 *   2. El "algoritmo del pintor": dibujar primero lo de atrás y encima lo de
 *      adelante. Como miramos desde arriba y la pieza está hecha de capas,
 *      alcanza con dibujarlas de abajo hacia arriba.
 */

const INCLINACION = 0.5;                       // cuánto miramos desde arriba (radianes)
const SENO = Math.sin(INCLINACION);
const COSENO = Math.cos(INCLINACION);

/** Crea una cámara: una función que convierte (x, y, z) en [px, py]. */
export function crearCamara(cx, cy, escala, giro) {
  const c = Math.cos(giro), s = Math.sin(giro);
  const proyectar = (x, y, z) => [
    cx + (x * c - y * s) * escala,
    cy + (x * s + y * c) * escala * SENO - z * escala * COSENO,
  ];
  return Object.assign(proyectar, { c, s, escala });
}

/** "#e2461d" -> [226, 70, 29] */
export function aRGB(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/** Aclara (k > 1) u oscurece (k < 1) un color. */
export function tono([r, g, b], k) {
  const canal = (v) => Math.round(k <= 1 ? v * k : v + (255 - v) * (k - 1));
  return `rgb(${canal(r)} ${canal(g)} ${canal(b)})`;
}

export function trazar(ctx, puntos, z, camara, cerrar = true) {
  puntos.forEach(([x, y], i) => {
    const [px, py] = camara(x, y, z);
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  });
  if (cerrar) ctx.closePath();
}

/** Dibuja una capa sólida: las paredes que miran hacia nosotros y la tapa. */
export function dibujarCapa(ctx, capa, alturaCapa, indice, color, camara) {
  const { z, islas } = capa;
  const arriba = z + alturaCapa;
  const veta = indice % 2 ? 0.9 : 1;           // capas alternadas: se nota la "veta" del FDM

  for (const isla of islas) {
    for (const contorno of [...isla.huecos, isla.fuera]) {
      for (let i = 0; i < contorno.length; i++) {
        const [x1, y1] = contorno[i];
        const [x2, y2] = contorno[(i + 1) % contorno.length];
        const largo = Math.hypot(x2 - x1, y2 - y1) || 1;
        // La normal es la dirección hacia la que mira la pared, ya girada con la cámara.
        const nx = (y2 - y1) / largo, ny = -(x2 - x1) / largo;
        const haciaDerecha = nx * camara.c - ny * camara.s;
        const haciaNosotros = nx * camara.s + ny * camara.c;
        if (haciaNosotros <= 0) continue;      // mira para el otro lado: no se ve

        const luz = 0.62 - haciaDerecha * 0.3 + haciaNosotros * 0.14;
        const a = camara(x1, y1, z), b = camara(x2, y2, z);
        const c = camara(x2, y2, arriba), d = camara(x1, y1, arriba);
        ctx.fillStyle = ctx.strokeStyle = tono(color, luz * veta);
        ctx.lineWidth = 0.7;                   // el borde tapa la rendija entre paredes vecinas
        ctx.beginPath();
        ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.lineTo(...d);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  ctx.fillStyle = tono(color, 1.16);
  for (const isla of islas) {
    ctx.beginPath();
    trazar(ctx, isla.fuera, arriba, camara);
    isla.huecos.forEach((h) => trazar(ctx, h, arriba, camara));
    ctx.fill("evenodd");
  }
}

/** Ajusta el tamaño interno del canvas al de la pantalla (con nitidez en pantallas retina). */
export function ajustarLienzo(canvas) {
  const densidad = Math.min(window.devicePixelRatio || 1, 2);
  const ancho = canvas.clientWidth, alto = canvas.clientHeight;
  canvas.width = Math.round(ancho * densidad);
  canvas.height = Math.round(alto * densidad);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(densidad, 0, 0, densidad, 0, 0);
  ctx.lineJoin = ctx.lineCap = "round";
  return { ctx, ancho, alto, densidad };
}

/** ¿La persona pidió menos movimiento en su sistema? */
export const pocoMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)");
