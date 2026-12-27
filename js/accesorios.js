/**
 * accesorios.js — lo que siempre hay en la mesa, al lado de una impresora 3D.
 *
 * Cada accesorio tiene un lugar en la mesa (`en`), un nombre, para qué sirve y
 * una función que lo dibuja con tres piezas básicas: cajas, cilindros y placas
 * (una silueta con espesor). Para sumar uno nuevo, agregalo a ACCESORIOS.
 */

import { dibujarCaja, dibujarParedes, aRGB, tono, trazar } from "./dibujo3d.js";

const MESA = -27;                // altura de la mesa: la impresora se apoya en z = -27
const NEGRO = aRGB("#454a55");
const CHAPA = aRGB("#b4b8c0");
const BLANCO = aRGB("#ece8df");
const MADERA = aRGB("#b98f63");
const CELESTE = aRGB("#7f9fc4");
const ARENA = aRGB("#d9b877");
const VERDE = aRGB("#7fa98f");

// ===========================================================================
// Piezas básicas
// ===========================================================================

const ronda = (cx, cy, r, lados = 24) => Array.from({ length: lados }, (_, i) => {
  const a = (i / lados) * Math.PI * 2;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});

/** Una silueta (puntos en sentido antihorario) con espesor. */
function placa(m, puntos, z, alto, color) {
  dibujarParedes(m.ctx, puntos, z, z + alto, color, 1, m.camara);
  m.ctx.fillStyle = tono(color, 1.14);
  m.ctx.beginPath();
  trazar(m.ctx, puntos, z + alto, m.camara);
  m.ctx.fill();
}
const cilindro = (m, x, y, r, z, alto, color) => placa(m, ronda(x, y, r), z, alto, color);
const caja = (m, a, b, color) => dibujarCaja(m.ctx, a, b, color, m.camara);

function sombra(m, puntos) {
  m.ctx.fillStyle = "rgb(0 0 0 / 0.14)";
  m.ctx.beginPath();
  trazar(m.ctx, puntos.map(([x, y]) => [x + 4, y + 3]), MESA, m.camara);
  m.ctx.fill();
}

function varilla(m, desde, hasta, grosor, color) {
  m.ctx.lineWidth = grosor * m.camara.escala;
  m.ctx.strokeStyle = color;
  m.ctx.beginPath();
  m.ctx.moveTo(...m.camara(...desde));
  m.ctx.lineTo(...m.camara(...hasta));
  m.ctx.stroke();
}

/** Un rollo acostado: tapa, filamento, tapa y el agujero del medio. */
function rollo(m, x, y, z, color) {
  cilindro(m, x, y, 20, z, 2, NEGRO);
  cilindro(m, x, y, 16.5, z + 2, 9, color);
  cilindro(m, x, y, 20, z + 11, 2, NEGRO);
  m.ctx.fillStyle = tono(NEGRO, 0.5);
  m.ctx.beginPath();
  trazar(m.ctx, ronda(x, y, 5.5), z + 13, m.camara);
  m.ctx.fill();
}

// ===========================================================================
// Los accesorios
// ===========================================================================

export const ACCESORIOS = [
  {
    nombre: "Rollos de repuesto", uso: "para no quedarse sin filamento", en: [48, -108], alto: 26,
    dibujar(m, [x, y]) {
      sombra(m, ronda(x, y, 21));
      rollo(m, x, y, MESA, CELESTE);
      rollo(m, x + 2, y - 1, MESA + 13, ARENA);
    },
  },
  {
    nombre: "Vaso de herramientas", uso: "pinza, destornillador y pincel", en: [-112, -36], alto: 40,
    dibujar(m, [x, y]) {
      sombra(m, ronda(x, y, 11));
      const boca = MESA + 24;
      // Primero lo que asoma, después el vaso, que lo tapa de la boca para abajo.
      varilla(m, [x - 3, y - 2, boca - 6], [x - 8, y - 5, boca + 24], 1.6, tono(CHAPA, 0.9));
      varilla(m, [x - 1, y - 3, boca - 6], [x - 8, y - 5, boca + 24], 1.6, tono(CHAPA, 0.7));
      varilla(m, [x + 1, y - 2, boca - 6], [x + 3, y - 5, boca + 12], 2, tono(CHAPA, 0.8));
      varilla(m, [x + 3, y - 5, boca + 12], [x + 5, y - 7, boca + 27], 5, tono(m.color, 1));
      varilla(m, [x + 5, y + 1, boca - 6], [x + 13, y + 1, boca + 14], 2.4, tono(MADERA, 1));
      varilla(m, [x + 13, y + 1, boca + 14], [x + 15.5, y + 1, boca + 21], 4.4, tono(BLANCO, 0.85));
      cilindro(m, x, y, 10, MESA, 24, VERDE);
      m.ctx.fillStyle = tono(VERDE, 0.5);
      m.ctx.beginPath();
      trazar(m.ctx, ronda(x, y, 8.4), boca, m.camara);
      m.ctx.fill();
      // Las varillas vuelven a pasar por encima del borde de atrás.
      varilla(m, [x - 2, y - 1, boca], [x - 5, y - 3.4, boca + 11], 1.6, tono(CHAPA, 0.9));
      varilla(m, [x + 1, y - 1, boca], [x + 3, y - 5, boca + 12], 2, tono(CHAPA, 0.8));
      varilla(m, [x + 5, y + 1, boca], [x + 13, y + 1, boca + 14], 2.4, tono(MADERA, 1));
    },
  },
  {
    nombre: "Cubo de calibración", uso: "una prueba clásica para ajustar la impresora", en: [-114, 14], alto: 20,
    dibujar(m, [x, y]) {
      const r = 10;
      sombra(m, [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]]);
      for (let i = 0; i < 10; i++) {             // en capas, como todo lo impreso
        caja(m, [x - r, y - r, MESA + i * 2], [x + r, y + r, MESA + (i + 1) * 2], m.color.map((c) => c * (i % 2 ? 0.92 : 1)));
      }
      const z = MESA + 10, tinta = tono(m.color, 0.35);
      if (m.camara.c > 0) {                      // la X va en la cara de adelante
        varilla(m, [x - 4, y + r, z - 5], [x + 4, y + r, z + 5], 1.8, tinta);
        varilla(m, [x + 4, y + r, z - 5], [x - 4, y + r, z + 5], 1.8, tinta);
      }
      if (m.camara.s > 0) {                      // y la Y, en la del costado
        varilla(m, [x + r, y, z - 5], [x + r, y, z], 1.8, tinta);
        varilla(m, [x + r, y, z], [x + r, y - 4, z + 5], 1.8, tinta);
        varilla(m, [x + r, y, z], [x + r, y + 4, z + 5], 1.8, tinta);
      }
    },
  },
  {
    nombre: "Alicate de corte", uso: "para sacar soportes y cortar filamento", en: [-103, 58], alto: 3,
    dibujar(m, [x, y]) {
      const mango = (l) => [[x - 2 * l, y + 2], [x - 8 * l, y + 14], [x - 8 * l, y + 32], [x - 12 * l, y + 32], [x - 12.5 * l, y + 13], [x - 5 * l, y - 2]];
      const cabeza = [[x - 5, y + 2], [x - 6, y - 5], [x - 1, y - 15], [x + 1, y - 15], [x + 6, y - 5], [x + 5, y + 2]];
      const antihorario = (p) => (area(p) > 0 ? p : [...p].reverse());
      [mango(1), mango(-1), cabeza].forEach((p) => sombra(m, p));
      placa(m, antihorario(mango(1)), MESA, 3.5, m.color);
      placa(m, antihorario(mango(-1)), MESA, 3.5, m.color);
      placa(m, antihorario(cabeza), MESA, 4, CHAPA);
      varilla(m, [x, y - 14, MESA + 4], [x, y - 3, MESA + 4], 0.9, tono(CHAPA, 0.45));
      m.ctx.fillStyle = tono(NEGRO, 1);
      m.ctx.beginPath();
      trazar(m.ctx, ronda(x, y - 1, 2.2, 12), MESA + 4, m.camara);
      m.ctx.fill();
    },
  },
  {
    nombre: "Calibre digital", uso: "para medir antes de diseñar", en: [-42, 100], alto: 4,
    dibujar(m, [x, y]) {
      const z = MESA;
      sombra(m, [[x - 38, y - 3], [x + 38, y - 3], [x + 38, y + 3], [x - 24, y + 16], [x - 38, y + 16]]);
      const mordaza = (d, l) => [[x + d, y - 9], [x + d + 5 * l, y - 3], [x + d + 7 * l, y + 3], [x + d + 1.5 * l, y + 17], [x + d, y + 17]];
      const fija = mordaza(-27, -1).reverse(), movil = mordaza(-20, 1);
      placa(m, fija, z, 2.5, CHAPA);
      caja(m, [x - 32, y - 3, z], [x + 38, y + 3, z + 2.5], CHAPA);
      placa(m, movil, z, 2.5, CHAPA);
      for (let i = 0; i < 11; i++) {             // las marcas de la regla
        varilla(m, [x + 7 + i * 2.8, y + 2.6, z + 2.5], [x + 7 + i * 2.8, y + (i % 5 ? 0.8 : -1), z + 2.5], 0.5, tono(NEGRO, 1));
      }
      caja(m, [x - 19, y - 6, z], [x + 4, y + 6, z + 5], NEGRO);
      m.ctx.fillStyle = "#cfe0d2";
      m.ctx.beginPath();
      trazar(m.ctx, [[x - 16, y - 3.5], [x - 2, y - 3.5], [x - 2, y + 2.5], [x - 16, y + 2.5]], z + 5, m.camara);
      m.ctx.fill();
    },
  },
  {
    nombre: "Espátula", uso: "para despegar la pieza de la cama", en: [34, 100], alto: 3,
    dibujar(m, [x, y]) {
      const hoja = [[x - 26, y - 9], [x - 4, y - 4], [x - 4, y + 4], [x - 26, y + 9]];
      sombra(m, hoja);
      sombra(m, [[x - 4, y - 3], [x + 26, y - 3], [x + 26, y + 3], [x - 4, y + 3]]);
      placa(m, hoja, MESA, 1, CHAPA);
      placa(m, [[x - 5, y - 3], [x + 22, y - 4], [x + 26, y], [x + 22, y + 4], [x - 5, y + 3]], MESA, 4.5, MADERA);
    },
  },
  {
    nombre: "Alcohol isopropílico", uso: "para limpiar la cama", en: [116, -22], alto: 44,
    dibujar(m, [x, y]) {
      sombra(m, ronda(x, y, 10));
      cilindro(m, x, y, 9, MESA, 8, BLANCO);
      cilindro(m, x, y, 9.2, MESA + 8, 13, CELESTE);
      cilindro(m, x, y, 9, MESA + 21, 5, BLANCO);
      cilindro(m, x, y, 6, MESA + 26, 3, BLANCO);
      cilindro(m, x, y, 3.6, MESA + 29, 5, NEGRO);
      caja(m, [x - 9, y - 2.4, MESA + 34], [x + 5, y + 2.4, MESA + 39], NEGRO);   // el gatillo
      varilla(m, [x - 5, y, MESA + 34], [x - 8, y, MESA + 28], 2, tono(NEGRO, 0.8));
    },
  },
  {
    nombre: "Pegamento en barra", uso: "para que la primera capa se agarre", en: [112, -62], alto: 24,
    dibujar(m, [x, y]) {
      sombra(m, ronda(x, y, 6));
      cilindro(m, x, y, 5.5, MESA, 4, m.color);
      cilindro(m, x, y, 5, MESA + 4, 11, BLANCO);
      cilindro(m, x, y, 5.5, MESA + 15, 8, m.color);
    },
  },
];

/** El área con signo de un polígono: positiva si gira en sentido antihorario. */
function area(p) {
  return p.reduce((suma, [x, y], i) => {
    const [x2, y2] = p[(i + 1) % p.length];
    return suma + x * y2 - x2 * y;
  }, 0);
}

const profundidad = ({ en: [x, y] }, camara) => x * camara.s + y * camara.c;

/** La mesa de trabajo, debajo de todo. */
export function dibujarMesa(ctx, camara) {
  const M = 146;
  ctx.fillStyle = "rgb(0 0 0 / 0.07)";
  ctx.beginPath();
  trazar(ctx, [[-M, -M], [M, -M], [M, M], [-M, M]], MESA, camara);
  ctx.fill();
}

/** Dibuja los que quedaron detrás de la impresora (o los de adelante, con `delante`). */
export function dibujarAccesorios(ctx, camara, color, delante) {
  ACCESORIOS
    .filter((a) => (profundidad(a, camara) > 0) === delante)
    .sort((a, b) => profundidad(a, camara) - profundidad(b, camara))
    .forEach((a) => a.dibujar({ ctx, camara, color }, a.en));
}

/** Qué accesorio hay en un punto de la pantalla (o undefined). */
export function accesorioEn(px, py, camara) {
  const cerca = ACCESORIOS.map((accesorio) => {
    const [x, y] = camara(...accesorio.en, MESA + accesorio.alto / 2);
    return { accesorio, x, y, distancia: Math.hypot(px - x, py - y) };
  }).sort((a, b) => a.distancia - b.distancia)[0];
  return cerca.distancia < 24 * camara.escala ? cerca : undefined;
}
