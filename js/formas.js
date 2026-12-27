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
 */

const VUELTA = Math.PI * 2;

/** Un círculo (o casi: `radio` puede ser una función del ángulo). */
function circulo(cx, cy, radio, lados = 44) {
  return Array.from({ length: lados }, (_, i) => {
    const a = (i / lados) * VUELTA;
    const r = typeof radio === "function" ? radio(a) : radio;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

const alReves = (puntos) => [...puntos].reverse();
const rectangulo = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

// --- Tarro con rosca: un cilindro y, arriba, un cuello con una hélice ---
function corteTarro(z) {
  const cuello = z > 54;
  const radio = cuello
    ? (a) => 23 + 2.2 * Math.max(0, Math.cos(a - (z / 7) * VUELTA))
    : 29 - (z < 2 ? 1.2 : 0);
  return [{ fuera: circulo(0, 0, radio), huecos: z > 3 ? [alReves(circulo(0, 0, 19.5))] : [] }];
}

// --- Codo de tres vías: dos caños acostados y uno parado ---
function corteCodo(z) {
  const R = 14, r = 9.5, c = -20, fin = 42;
  const islas = [];
  const dz = Math.abs(z - R);
  if (dz < R) {
    // Cortar un cilindro acostado da un rectángulo: angosto abajo, ancho al medio.
    const w = Math.sqrt(R * R - dz * dz);
    const wi = dz < r ? Math.sqrt(r * r - dz * dz) : 0;   // el agujero del caño
    const perfil = wi
      ? [[c, -w], [fin, -w], [fin, -wi], [4, -wi], [4, wi], [fin, wi], [fin, w], [c, w]]
      : rectangulo(c, -w, fin, w);
    islas.push({ fuera: perfil.map(([x, y]) => [x, y + c]), huecos: [] });
    // El otro caño es el mismo, con x e y cambiadas (y dado vuelta para no perder el sentido).
    islas.push({ fuera: alReves(perfil).map(([x, y]) => [y + c, x]), huecos: [] });
  }
  // Por debajo del eje, el caño parado termina en una esfera.
  const radio = z < R ? Math.sqrt(R * R - dz * dz) : R;
  islas.push({ fuera: circulo(c, c, radio, 32), huecos: z > 32 ? [alReves(circulo(c, c, r, 32))] : [] });
  return islas;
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

// --- Pantalla de lámpara: un cono cortado y hueco ---
function cortePantalla(z) {
  const radio = 43 - z * 0.2;
  return [{ fuera: circulo(0, 0, radio, 56), huecos: [alReves(circulo(0, 0, radio - 2.6, 56))] }];
}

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

/**
 * `id` coincide con el de data/modelos.json: así cada forma linkea a su pieza real.
 * `pared` es el espesor que la boquilla va rellenando a medida que recorre el contorno.
 */
export const FORMAS = [
  { id: "codo-esquinero",       corto: "Codo",         filamento: "rojo",     alto: 80, capa: 1.7, giro: 0.58, pared: 15, corte: corteCodo },
  { id: "tarro-rosca",          corto: "Tarro",        filamento: "azul",     alto: 76, capa: 1.7, giro: 0.4,  pared: 30, corte: corteTarro },
  { id: "porta-credenciales",   corto: "Credencial",   filamento: "amarillo", alto: 90, capa: 1.8, giro: 0.5,  pared: 6, corte: cortePorta },
  { id: "posavasos-articulado", corto: "Posavasos",    filamento: "verde",    alto: 8,  capa: 0.8, giro: 0.3,  pared: 11, corte: cortePosavasos },
  { id: "pantalla-lampara",     corto: "Pantalla",     filamento: "menta",    alto: 48, capa: 1.6, giro: 0.4,  pared: 4, corte: cortePantalla },
];

/** Corta una forma entera. Guarda el resultado para no repetir la cuenta. */
export function cortar(forma) {
  if (!forma.capas) {
    const cantidad = Math.round(forma.alto / forma.capa);
    forma.capas = Array.from({ length: cantidad }, (_, i) => ({
      z: i * forma.capa,
      islas: forma.corte((i + 0.5) * forma.capa),
    }));
  }
  return forma.capas;
}
