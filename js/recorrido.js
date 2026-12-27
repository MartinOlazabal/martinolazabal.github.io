/**
 * recorrido.js — el camino exacto de la boquilla, tramo por tramo.
 *
 * En una impresora real, esto es el "G-code": la lista de movimientos que arma
 * el slicer. Acá es UNA sola lista, y todo sale de ella: dónde está la boquilla,
 * cuánto plástico salió y cuánto creció la pieza. Por eso no se pueden desfasar.
 *
 * formas.js nos da los "cordones" de cada capa (por dónde pasa el plástico y con
 * qué ancho). Nosotros los ordenamos, sumamos los viajes entre cordón y cordón,
 * y calculamos en qué segundo empieza cada tramo.
 *
 * Este archivo no dibuja nada: solo hace cuentas.
 */

// Milímetros por segundo. Para imprimir más lento, bajá la primera.
export const VELOCIDAD = 52;
const VELOCIDAD_VIAJE = 130;     // al mudarse de un cordón a otro, sin tirar plástico
const PASO = 4;                  // los tramos largos se parten: así el plástico se enfría de a poco

const distancia = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mezclar = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/**
 * Los dos bordes de un cordón. En cada punto nos corremos medio ancho hacia cada
 * lado. En las esquinas hay que correrse un poco más, para que no quede un diente.
 */
function bordes({ puntos, ancho, cerrado }) {
  const n = puntos.length;
  const direccion = (i, j) => {
    const largo = distancia(puntos[i], puntos[j]) || 1;
    return [(puntos[j][0] - puntos[i][0]) / largo, (puntos[j][1] - puntos[i][1]) / largo];
  };
  return puntos.map((p, i) => {
    const llega = i > 0 ? direccion(i - 1, i) : cerrado ? direccion(n - 1, 0) : direccion(0, 1);
    const sale = i < n - 1 ? direccion(i, i + 1) : cerrado ? direccion(n - 1, 0) : direccion(n - 2, n - 1);
    // Perpendicular a la izquierda del promedio de las dos direcciones.
    const mx = -(llega[1] + sale[1]), my = llega[0] + sale[0];
    const m = Math.hypot(mx, my) || 1;
    const coseno = Math.max(0.35, (-llega[1] * mx + llega[0] * my) / m);
    const d = (p[2] ?? ancho) / 2 / coseno;    // un punto puede traer su propio ancho
    const dx = (mx / m) * d, dy = (my / m) * d;
    return { centro: [p[0], p[1]], izq: [p[0] + dx, p[1] + dy], der: [p[0] - dx, p[1] - dy] };
  });
}

/** Acomoda un cordón para que empiece lo más cerca posible de donde está la boquilla. */
function empezarCerca(cordon, desde) {
  const { puntos, cerrado } = cordon;
  if (!desde) return cordon;
  if (!cerrado) {
    const alReves = distancia(puntos.at(-1), desde) < distancia(puntos[0], desde);
    return alReves ? { ...cordon, puntos: [...puntos].reverse() } : cordon;
  }
  let mejor = 0;
  puntos.forEach((p, i) => { if (distancia(p, desde) < distancia(puntos[mejor], desde)) mejor = i; });
  return { ...cordon, puntos: [...puntos.slice(mejor), ...puntos.slice(0, mejor)] };
}

/** Le agrega a cada capa su lista de tramos y cuántos segundos lleva. */
export function planificar(capas, alturaCapa) {
  let boquilla = null;           // dónde quedó al terminar lo anterior
  for (const capa of capas) {
    const altura = capa.z + alturaCapa;
    capa.tramos = [];
    capa.segundos = 0;
    const agregar = (tramo, velocidad) => {
      const t = distancia(tramo.a, tramo.b) / velocidad;
      if (t === 0) return;
      capa.tramos.push({ ...tramo, t, desde: capa.segundos });
      capa.segundos += t;
    };

    // Si el último cordón nos queda más cerca que el primero, hacemos la capa al revés.
    let { cordones } = capa;
    const cercania = (c) => Math.min(...c.puntos.map((p) => distancia(p, boquilla)));
    if (boquilla && cercania(cordones.at(-1)) < cercania(cordones[0])) cordones = [...cordones].reverse();

    for (const original of cordones) {
      const cordon = empezarCerca(original, boquilla);
      const puntos = bordes(cordon);
      if (cordon.cerrado) puntos.push(puntos[0]);

      // El viaje hasta el comienzo. El primero de la capa, además, sube un escalón.
      if (boquilla) {
        const za = capa.tramos.length ? altura : capa.z;
        agregar({ viaje: true, a: boquilla, b: puntos[0].centro, za, zb: altura }, VELOCIDAD_VIAJE);
      }
      for (let i = 0; i < puntos.length - 1; i++) {
        const p = puntos[i], q = puntos[i + 1];
        const partes = Math.max(1, Math.ceil(distancia(p.centro, q.centro) / PASO));
        for (let j = 0; j < partes; j++) {
          const k1 = j / partes, k2 = (j + 1) / partes;
          agregar({
            viaje: false,
            a: mezclar(p.centro, q.centro, k1), b: mezclar(p.centro, q.centro, k2),
            izqA: mezclar(p.izq, q.izq, k1), izqB: mezclar(p.izq, q.izq, k2),
            derA: mezclar(p.der, q.der, k1), derB: mezclar(p.der, q.der, k2),
            za: altura, zb: altura,
          }, VELOCIDAD);
        }
      }
      boquilla = puntos.at(-1).centro;
    }
  }
  return capas;
}

/**
 * Todo lo que pasa en una capa en un momento dado (`avance` va de 0 a 1):
 *   punta     dónde está la boquilla [x, y, z]
 *   sale      si en este momento está saliendo plástico
 *   plastico  los tramos ya depositados; el último llega justo hasta la punta
 *             y `edad` dice hace cuántos segundos salió cada uno
 */
export function momento(capa, avance) {
  const ahora = avance * capa.segundos;
  const actual = capa.tramos.findLast((t) => t.desde <= ahora) ?? capa.tramos[0];
  const k = Math.min(1, (ahora - actual.desde) / actual.t);
  const [x, y] = mezclar(actual.a, actual.b, k);
  // Al viajar se levanta apenas, para no rozar lo impreso. Cuanto más lejos va, más alto.
  const salto = actual.viaje ? Math.sin(k * Math.PI) * Math.min(3, distancia(actual.a, actual.b) * 0.12) : 0;

  const plastico = [];
  for (const tramo of capa.tramos) {
    if (tramo.desde >= ahora) break;
    if (tramo.viaje) continue;
    const edad = Math.max(0, ahora - tramo.desde - tramo.t);
    plastico.push(tramo === actual
      ? { ...tramo, b: [x, y], izqB: mezclar(tramo.izqA, tramo.izqB, k), derB: mezclar(tramo.derA, tramo.derB, k), edad: 0 }
      : { ...tramo, edad });
  }
  return { punta: [x, y, actual.za + (actual.zb - actual.za) * k + salto], sale: !actual.viaje, plastico };
}
