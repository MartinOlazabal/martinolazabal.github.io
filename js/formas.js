/**
 * formas.js — versiones simplificadas de piezas reales, cortadas en capas.
 *
 * Es lo mismo que hace un "slicer" (Cura, PrusaSlicer): en vez de guardar el
 * objeto entero, para cada altura `z` decimos qué contorno hay que dibujar.
 *
 * Cada forma tiene una función corte(z) que devuelve una lista de "islas":
 *     { fuera: [[x, y], ...], huecos: [ [[x, y], ...] ] }
 * Los contornos de afuera giran en sentido antihorario y los huecos al revés.
 * Ese detalle le permite a dibujo3d.js saber hacia dónde mira cada pared.
 *
 * Y una función relleno(z) que dice POR DÓNDE pasa la boquilla para llenar ese
 * corte: una lista de "cordones" de plástico.
 *     { puntos: [[x, y], ...], ancho, cerrado }
 * recorrido.js los convierte en movimientos.
 */

import { planificar } from "./recorrido.js";

const VUELTA = Math.PI * 2;

/** Un círculo (o casi: `radio` puede ser una función del ángulo). */
function circulo(cx, cy, radio, lados = 44) {
  return Array.from({ length: lados }, (_, i) => {
    const a = (i / lados) * VUELTA;
    const r = typeof radio === "function" ? radio(a) : radio;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

const CORDON = 4.2;            // ancho ideal de un cordón; cada forma lo ajusta para que entren justos

/** En cuántas partes iguales, de más o menos un cordón, se divide un espesor. */
const partes = (espesor) => Math.max(1, Math.round(espesor / CORDON));

/** Llena un círculo, un aro o un polígono regular con vueltas concéntricas, de afuera hacia adentro. */
function vueltas(cx, cy, afuera, adentro = 0, lados = 44, fase = 0) {
  const angulos = Array.from({ length: lados }, (_, i) => fase + (i / lados) * VUELTA);
  const radios = angulos.map((a) => (typeof afuera === "function" ? afuera(a) : afuera));
  // En un polígono de pocos lados, el centro de un lado está más cerca que la punta.
  const chato = Math.cos(Math.PI / lados);
  const n = partes((Math.max(...radios) - adentro) * chato);
  return Array.from({ length: n }, (_, k) => ({
    cerrado: true,
    puntos: angulos.map((a, i) => {
      const espesor = radios[i] - adentro;
      const r = adentro + espesor * (1 - (k + 0.5) / n);
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, (espesor * chato) / n];
    }),
  }));
}

const alReves = (puntos) => [...puntos].reverse();
const rectangulo = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

// --- Tarro con rosca: un cilindro y, arriba, un cuello con una hélice ---
const radioTarro = (z) => (z > 54
  ? (a) => 23 + 2.2 * Math.max(0, Math.cos(a - (z / 7) * VUELTA))
  : 29 - (z < 2 ? 1.2 : 0));
function corteTarro(z) {
  return [{ fuera: circulo(0, 0, radioTarro(z)), huecos: z > 3 ? [alReves(circulo(0, 0, 19.5))] : [] }];
}
const rellenoTarro = (z) => vueltas(0, 0, radioTarro(z), z > 3 ? 19.5 : 0);

// --- Codo de tres vías: dos caños acostados y uno parado ---
const CODO = { R: 14, r: 9.5, c: -20, fin: 42, tope: 4 };   // radios, centro, punta y fondo del agujero

/** Medidas del corte: cortar un cilindro acostado da un rectángulo, angosto abajo y ancho al medio. */
function medidasCodo(z) {
  const { R, r } = CODO;
  const dz = Math.abs(z - R);
  return {
    w: dz < R ? Math.sqrt(R * R - dz * dz) : 0,    // medio ancho del caño
    wi: dz < r ? Math.sqrt(r * r - dz * dz) : 0,   // medio ancho del agujero
    // Por debajo del eje, el caño parado termina en una esfera.
    radio: z < R ? Math.sqrt(R * R - dz * dz) : R,
    hueco: z > 32 ? r : 0,
  };
}
function corteCodo(z) {
  const { c, fin, tope } = CODO;
  const { w, wi, radio, hueco } = medidasCodo(z);
  const islas = [];
  if (w) {
    const perfil = wi
      ? [[c, -w], [fin, -w], [fin, -wi], [tope, -wi], [tope, wi], [fin, wi], [fin, w], [c, w]]
      : rectangulo(c, -w, fin, w);
    islas.push({ fuera: perfil.map(([x, y]) => [x, y + c]), huecos: [] });
    // El otro caño es el mismo, con x e y cambiadas (y dado vuelta para no perder el sentido).
    islas.push({ fuera: alReves(perfil).map(([x, y]) => [y + c, x]), huecos: [] });
  }
  islas.push({ fuera: circulo(c, c, radio, 32), huecos: hueco ? [alReves(circulo(c, c, hueco, 32))] : [] });
  return islas;
}
function rellenoCodo(z) {
  const { c, fin, tope } = CODO;
  const { w, wi, radio, hueco } = medidasCodo(z);
  const cordones = vueltas(c, c, radio, hueco, 32);
  if (!w) return cordones;

  // Los caños acostados se llenan con pasadas a lo largo, una al lado de la otra.
  // Las que caen sobre el agujero llegan solo hasta el fondo de este.
  const pasadas = [];
  const agregar = (desde, hasta, final) => {
    const n = partes(hasta - desde), ancho = (hasta - desde) / n;
    for (let i = 0; i < n; i++) pasadas.push({ s: desde + (i + 0.5) * ancho, ancho, final });
  };
  if (wi) {
    agregar(-w, -wi, fin);
    agregar(-wi, wi, tope);
    agregar(wi, w, fin);
  } else {
    agregar(-w, w, fin);
  }
  // Arrancan donde termina el círculo del centro (o el otro caño, para no pasar dos veces).
  const borde = (s) => c + Math.sqrt(Math.max(0, radio ** 2 - s ** 2)) - 1;
  for (const { s, ancho, final } of pasadas) {
    if (final - borde(s) > 1) cordones.push({ puntos: [[borde(s), c + s], [final, c + s]], ancho });
  }
  for (const { s, ancho, final } of [...pasadas].reverse()) {
    const inicio = s > 0 ? Math.max(borde(s), c + w - 1) : borde(s);
    if (final - inicio > 1) cordones.push({ puntos: [[c + s, inicio], [c + s, final]], ancho });
  }
  return cordones;
}

// --- Porta credenciales: una placa parada con agujeros hexagonales ---
const AGUJEROS = [];
for (let fila = 0; fila < 6; fila++) {
  const corrida = fila % 2;
  for (let i = 0; i < 4 - corrida; i++) {
    AGUJEROS.push([(i - (3 - corrida) / 2) * 12.6, 14 + fila * 11]);
  }
}
function cortePorta(z) {
  const alto = 90, esquina = 5;
  const borde = Math.min(z, alto - z);
  const recorte = borde < esquina ? esquina - Math.sqrt(esquina ** 2 - (esquina - borde) ** 2) : 0;
  const mitad = 28 - recorte;

  // Los agujeros que toca esta altura, como intervalos [desde, hasta] en x.
  const cortes = AGUJEROS
    .map(([x, hz]) => [x, 5.4 - Math.abs(z - hz)])
    .filter(([, resto]) => resto > 0)
    .map(([x, resto]) => [x, Math.min(4.7, resto * 1.73)])
    .map(([x, w]) => [x - w, x + w]);
  if (z > 80 && z < 84.5) cortes.push([-9, 9]);   // la ranura de la cinta

  // Lo que queda entre agujero y agujero es material.
  const islas = [];
  let desde = -mitad;
  for (const [a, b] of [...cortes, [mitad, mitad]]) {
    if (a - desde > 0.2) islas.push({ fuera: rectangulo(desde, -5, a, 5), huecos: [] });
    desde = b;
  }
  return islas;
}

/** Cada pedacito se llena con vueltas rectangulares, igual que un marco dentro de otro. */
function rellenoPorta(z) {
  return cortePorta(z).flatMap(({ fuera }) => {
    const [x1, y1] = fuera[0], [x2, y2] = fuera[2];
    const mitad = Math.min(x2 - x1, y2 - y1) / 2;
    const n = partes(mitad), ancho = mitad / n;
    return Array.from({ length: n }, (_, k) => {
      const d = (k + 0.5) * ancho;
      return { puntos: rectangulo(x1 + d, y1 + d, x2 - d, y2 - d), ancho, cerrado: true };
    });
  });
}

// --- Pantalla de lámpara: un cono cortado y hueco ---
function cortePantalla(z) {
  const radio = 43 - z * 0.2;
  return [{ fuera: circulo(0, 0, radio, 56), huecos: [alReves(circulo(0, 0, radio - 2.6, 56))] }];
}

const rellenoPantalla = (z) => vueltas(0, 0, 43 - z * 0.2, 43 - z * 0.2 - 2.6, 56);

// --- Posavasos: hexágonos sueltos, unidos por eslabones ---
const HEXAGONOS = [];
for (let q = -2; q <= 2; q++) {
  for (let r = Math.max(-2, -q - 2); r <= Math.min(2, -q + 2); r++) {
    HEXAGONOS.push([(q + r / 2) * 19, r * 16.5]);
  }
}
const ESLABONES = HEXAGONOS.flatMap(([x, y]) =>
  [[19, 0], [9.5, 16.5], [-9.5, 16.5]]
    .filter(([dx, dy]) => HEXAGONOS.some(([a, b]) => Math.hypot(a - x - dx, b - y - dy) < 1))
    .map(([dx, dy]) => [x + dx / 2, y + dy / 2]));
function cortePosavasos(z) {
  const hexagono = ([cx, cy]) => Array.from({ length: 6 }, (_, i) => {
    const a = (i + 0.5) * VUELTA / 6;
    return [cx + Math.cos(a) * 9.6, cy + Math.sin(a) * 9.6];
  });
  const islas = HEXAGONOS.map((h) => ({ fuera: hexagono(h), huecos: [] }));
  if (z > 2 && z < 6) {
    islas.unshift(...ESLABONES.map(([x, y]) => ({ fuera: circulo(x, y, 2.6, 8), huecos: [] })));
  }
  return islas;
}

function rellenoPosavasos(z) {
  // De a filas y en zigzag, para que la boquilla no cruce toda la cama entre hexágono y hexágono.
  const filas = [...new Set(HEXAGONOS.map(([, y]) => y))].sort((a, b) => a - b);
  const orden = filas.flatMap((fila, i) => HEXAGONOS
    .filter(([, y]) => y === fila)
    .sort(([a], [b]) => (i % 2 ? b - a : a - b)));
  const cordones = orden.flatMap(([x, y]) => vueltas(x, y, 9.6, 0, 6, VUELTA / 12));
  if (z > 2 && z < 6) cordones.unshift(...ESLABONES.flatMap(([x, y]) => vueltas(x, y, 2.6, 0, 8)));
  return cordones;
}

/**
 * `id` coincide con el de data/modelos.json: así cada forma linkea a su pieza real.
 */
export const FORMAS = [
  { id: "codo-esquinero",       corto: "Codo",         filamento: "rojo",     alto: 80, capa: 1.7, giro: 0.58, corte: corteCodo, relleno: rellenoCodo },
  { id: "tarro-rosca",          corto: "Tarro",        filamento: "azul",     alto: 76, capa: 1.7, giro: 0.4,  corte: corteTarro, relleno: rellenoTarro },
  { id: "porta-credenciales",   corto: "Credencial",   filamento: "amarillo", alto: 90, capa: 1.8, giro: 0.5,  corte: cortePorta, relleno: rellenoPorta },
  { id: "posavasos-articulado", corto: "Posavasos",    filamento: "verde",    alto: 8,  capa: 0.8, giro: 0.3,  corte: cortePosavasos, relleno: rellenoPosavasos },
  { id: "pantalla-lampara",     corto: "Pantalla",     filamento: "menta",    alto: 48, capa: 1.6, giro: 0.4,  corte: cortePantalla, relleno: rellenoPantalla },
];

/** Corta una forma entera. Guarda el resultado para no repetir la cuenta. */
export function cortar(forma) {
  if (!forma.capas) {
    const cantidad = Math.round(forma.alto / forma.capa);
    forma.capas = Array.from({ length: cantidad }, (_, i) => ({
      z: i * forma.capa,
      islas: forma.corte((i + 0.5) * forma.capa),
      cordones: forma.relleno((i + 0.5) * forma.capa),
    }));
    planificar(forma.capas, forma.capa);
  }
  return forma.capas;
}
