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

/**
 * Dibuja las paredes de un contorno entre dos alturas. Solo las que miran hacia
 * nosotros: las otras quedarían tapadas igual.
 * `puntos` puede ser un contorno entero o (con cerrar = false) un tramo a medio imprimir.
 */
export function dibujarParedes(ctx, puntos, z, arriba, color, brillo, camara, cerrar = true) {
  const cantidad = cerrar ? puntos.length : puntos.length - 1;
  for (let i = 0; i < cantidad; i++) {
    const [x1, y1] = puntos[i];
    const [x2, y2] = puntos[(i + 1) % puntos.length];
    const largo = Math.hypot(x2 - x1, y2 - y1);
    if (!largo) continue;
    // La normal es la dirección hacia la que mira la pared, ya girada con la cámara.
    const nx = (y2 - y1) / largo, ny = -(x2 - x1) / largo;
    const haciaDerecha = nx * camara.c - ny * camara.s;
    const haciaNosotros = nx * camara.s + ny * camara.c;
    if (haciaNosotros <= 0) continue;

    const luz = 0.62 - haciaDerecha * 0.3 + haciaNosotros * 0.14;
    ctx.fillStyle = ctx.strokeStyle = tono(color, luz * brillo);
    ctx.lineWidth = 0.7;                       // el borde tapa la rendija entre paredes vecinas
    ctx.beginPath();
    ctx.moveTo(...camara(x1, y1, z));
    ctx.lineTo(...camara(x2, y2, z));
    ctx.lineTo(...camara(x2, y2, arriba));
    ctx.lineTo(...camara(x1, y1, arriba));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/** Capas alternadas, un poco más oscuras: así se nota la "veta" del FDM. */
export const veta = (indice) => (indice % 2 ? 0.9 : 1);

/** El brillo de la cara de arriba. También alterna: así se distingue la capa nueva de la anterior. */
export const brilloTapa = (indice) => (indice % 2 ? 1.08 : 1.2);

/** Deja trazada la tapa de una isla, lista para rellenar con "evenodd" (que respeta los huecos). */
function trazarTapa(ctx, isla, z, camara) {
  ctx.beginPath();
  trazar(ctx, isla.fuera, z, camara);
  isla.huecos.forEach((h) => trazar(ctx, h, z, camara));
}

/** Dibuja una capa terminada: paredes y tapa. */
export function dibujarCapa(ctx, capa, alturaCapa, indice, color, camara) {
  const { z, islas } = capa;
  const arriba = z + alturaCapa;
  for (const isla of islas) {
    for (const contorno of [...isla.huecos, isla.fuera]) {
      dibujarParedes(ctx, contorno, z, arriba, color, veta(indice), camara);
    }
  }
  ctx.fillStyle = tono(color, brilloTapa(indice));
  for (const isla of islas) {
    trazarTapa(ctx, isla, arriba, camara);
    ctx.fill("evenodd");
  }
}

/** Una caja sólida entre dos esquinas opuestas: con esto está hecha casi toda la impresora. */
export function dibujarCaja(ctx, [x1, y1, z1], [x2, y2, z2], color, camara) {
  const base = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  dibujarParedes(ctx, base, z1, z2, color, 1, camara);
  ctx.fillStyle = tono(color, 1.14);
  ctx.beginPath();
  trazar(ctx, base, z2, camara);
  ctx.fill();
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
