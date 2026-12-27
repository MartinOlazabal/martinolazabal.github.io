/**
 * impresora.js — la impresora de la portada.
 *
 * Es una "cama móvil", como la mayoría de las FDM hogareñas:
 *   - el cabezal se mueve de costado (X) y sube con cada capa (Z);
 *   - la cama lleva la pieza hacia adelante y hacia atrás (Y).
 * La boquilla recorre los contornos de formas.js a velocidad constante y el
 * plástico aparece detrás de ella.
 *
 * Truco de rendimiento: las capas terminadas se guardan dibujadas en un canvas
 * aparte ("hechas"). En cada cuadro copiamos esa imagen, corrida según dónde
 * esté la cama, y solo dibujamos la capa nueva. Únicamente se redibuja todo
 * cuando la pieza gira o cambia de color.
 */

import { FORMAS, cortar } from "./formas.js";
import {
  crearCamara, dibujarCapa, dibujarParedes, dibujarCaja, trazarTapa, veta,
  ajustarLienzo, aRGB, tono, trazar, pocoMovimiento,
} from "./dibujo3d.js";
import { dibujarMesa, dibujarAccesorios, accesorioEn } from "./accesorios.js";
import { FILAMENTOS, elegirFilamento, filamentoActual, colorCSS, pintar } from "./filamento.js";

// --- Velocidades, en milímetros por segundo (para imprimir más lento, bajá la primera) ---
const VELOCIDAD = 48;
const VELOCIDAD_VIAJE = 120;     // cuando se muda de un contorno a otro sin tirar plástico
const TURBO = 6;

// --- Medidas de la máquina ---
const CAMA = 50;                 // medio lado de la cama
const PARANTE = 64;              // distancia del centro a cada parante
const ALTO_MARCO = 126;

// --- Materiales. El marco sale del CSS porque cambia con el tema. ---
const NEGRO = aRGB("#3f444e");
const CHAPA = aRGB("#a9adb5");
const BRONCE = aRGB("#c9a04a");
const TINTA = "#2b2e35";
const PAPEL = "#f3f0e9";
let marco = NEGRO;

const zona = document.querySelector(".impresora");
const canvas = zona.querySelector("canvas");
const estado = zona.querySelector("[data-impresora='estado']");
const barra = zona.querySelector("[data-impresora='barra']");
const botonPausa = zona.querySelector("[data-impresora='pausa']");
const botonVelocidad = zona.querySelector("[data-impresora='velocidad']");
const zonaFormas = zona.querySelector("[data-impresora='formas']");
const zonaColores = zona.querySelector("[data-impresora='colores']");
const cartel = zona.querySelector("[data-impresora='cartel']");
const linkReal = zona.querySelector("[data-impresora='real']");

const hechas = document.createElement("canvas");   // las capas ya impresas
const detras = document.createElement("canvas");   // la mesa y los accesorios del fondo
const delante = document.createElement("canvas");  // los accesorios de adelante

let forma = FORMAS[0];
let capas = cortar(forma);
let progreso = 0;            // en capas: 12.5 = doce capas y la mitad de la siguiente
let punta = [0, 0, 60];      // dónde está la boquilla, medida sobre la pieza
let aspas = 0;               // ángulo del ventilador
let vueltaRollo = 0;         // ángulo del rollo
let acomodo = 0;             // segundos que le quedan para llegar al punto de partida
let dibujadas = 0;           // cuántas hay ya en `hechas`
let copiasListas = false;    // false = giró o cambió de color: hay que redibujar las copias
let giro = forma.giro;
let vueltaFinal = 0;         // cuánto le falta girar para lucirse al terminar
let pausada = false;
let velocidad = 1;
let lienzo, camara;
let visible = true;
let cuadro = 0;              // id del requestAnimationFrame pendiente (0 = quieta)
let ultimo = 0;
let hilitos = [];            // el "papel picado" de filamento

const terminada = () => progreso >= capas.length;

// ===========================================================================
// Dibujo
// ===========================================================================

function medir() {
  lienzo = ajustarLienzo(canvas);
  for (const copia of [hechas, detras, delante]) {
    copia.width = canvas.width;
    copia.height = canvas.height;
  }
  copiasListas = false;
}

function actualizarCamara() {
  const { ancho, alto } = lienzo;
  const escala = Math.min(ancho / 236, alto / 251);
  camara = crearCamara(ancho / 2, alto - 87 * escala, escala, giro);
}

function linea(ctx, a, b, grosor, color) {
  ctx.lineWidth = grosor * camara.escala;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.stroke();
}

/** Un círculo parado, de frente a la máquina: el rollo y el ventilador. */
function circuloParado(ctx, cx, y, cz, radio) {
  ctx.beginPath();
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    ctx.lineTo(...camara(cx + Math.cos(a) * radio, y, cz + Math.sin(a) * radio));
  }
  ctx.closePath();
}

/** Un perfil de aluminio: una caja con su ranura al medio. */
function perfil(ctx, desde, hasta) {
  dibujarCaja(ctx, desde, hasta, marco, camara);
  const medio = desde.map((v, i) => (v + hasta[i]) / 2);
  const eje = [0, 1, 2].reduce((m, i) => (hasta[i] - desde[i] > hasta[m] - desde[m] ? i : m), 0);
  // La ranura va en la cara que da al frente (o en la de arriba, si el perfil corre en Y).
  const a = [...medio], b = [...medio];
  a[eje] = desde[eje];
  b[eje] = hasta[eje];
  if (eje === 1) a[2] = b[2] = hasta[2];
  else a[1] = b[1] = camara.c > 0 ? hasta[1] : desde[1];
  linea(ctx, camara(...a), camara(...b), 1.1, tono(marco, 0.45));
}

/** La base: sombra, perfiles, patas y la pantalla. Todo lo que queda debajo de la cama. */
function dibujarBase(ctx) {
  ctx.fillStyle = "rgb(0 0 0 / 0.16)";
  ctx.beginPath();
  trazar(ctx, [[-76, -76], [100, -76], [112, 76], [-70, 82]], -27, camara);
  ctx.fill();

  const P = PARANTE;
  const piezas = [
    { en: [0, -66], dibujar: () => perfil(ctx, [-P, -70, -24], [P, -62, -16]) },
    { en: [-P, 0], dibujar: () => perfil(ctx, [-P - 4, -70, -24], [-P + 4, 70, -16]) },
    { en: [P, 0], dibujar: () => perfil(ctx, [P - 4, -70, -24], [P + 4, 70, -16]) },
    { en: [0, 0], dibujar: () => perfil(ctx, [-7, -70, -22], [7, 70, -13]) },
    { en: [0, 66], dibujar: () => perfil(ctx, [-P, 62, -24], [P, 70, -16]) },
    { en: [P + 20, 64], dibujar: () => dibujarPantalla(ctx) },
  ];
  ordenar(piezas).forEach((pieza) => pieza.dibujar());
}

/** El algoritmo del pintor otra vez: primero lo que está más lejos. */
function ordenar(piezas) {
  const profundidad = ({ en: [x, y] }) => x * camara.s + y * camara.c;
  return piezas.sort((a, b) => profundidad(a) - profundidad(b));
}

/** La pantallita: porcentaje y una cara que se pone contenta al terminar. */
function dibujarPantalla(ctx) {
  const x1 = PARANTE + 6, x2 = PARANTE + 40, y = 66, z1 = -25, z2 = 1;
  dibujarCaja(ctx, [x1, y - 7, z1], [x2, y, z2], NEGRO, camara);
  if (camara.c <= 0) return;                   // está de espaldas

  // transform() inclina el dibujo para que quede pegado a la cara de la caja.
  const [ox, oy] = camara(x1, y, z2), [dx, dy] = camara(x2, y, z2), [bx, by] = camara(x1, y, z1);
  const ancho = x2 - x1, alto = z2 - z1;
  ctx.save();
  ctx.transform((dx - ox) / ancho, (dy - oy) / ancho, (bx - ox) / alto, (by - oy) / alto, ox, oy);
  ctx.fillStyle = "#1c2a33";
  ctx.fillRect(3, 3, ancho - 6, alto - 6);
  ctx.fillStyle = ctx.strokeStyle = "#a9dce0";
  ctx.lineWidth = 1.3;
  for (const ojo of [ancho / 2 - 4.5, ancho / 2 + 4.5]) {
    ctx.beginPath();
    if (terminada()) { ctx.arc(ojo, 9.5, 2, Math.PI, 0); ctx.stroke(); }
    else { ctx.arc(ojo, 8.5, 1.4, 0, 7); ctx.fill(); }
  }
  ctx.font = "600 8px Figtree, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${Math.floor((progreso / capas.length) * 100)}%`, ancho / 2, 20.5);
  ctx.restore();
}

/** Un parante con su varilla roscada, que gira al subir el cabezal. */
function dibujarParante(ctx, lado) {
  const x = lado * PARANTE;
  // Si al girar queda justo delante de la pieza, se vuelve transparente.
  const tapa = x * camara.s > 0 && Math.abs(x * camara.c) < 38;
  ctx.globalAlpha = tapa ? 0.3 : 1;
  perfil(ctx, [x - 4, -18, -16], [x + 4, -10, ALTO_MARCO]);
  const vx = x - lado * 8;
  const abajo = camara(vx, -12, -14), arriba = camara(vx, -12, ALTO_MARCO - 4);
  linea(ctx, abajo, arriba, 2.2, tono(CHAPA, 0.95));
  ctx.setLineDash([1.2 * camara.escala, 1.6 * camara.escala]);
  ctx.lineDashOffset = -punta[2] * 2 * camara.escala;
  linea(ctx, abajo, arriba, 2.2, tono(CHAPA, 0.55));
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** La cama: carro, tornillos y la placa de impresión. Ya viene corrida con translate(). */
function dibujarCama(ctx) {
  const C = CAMA;
  dibujarCaja(ctx, [-22, -30, -13], [22, 30, -10], NEGRO, camara);
  for (const [x, y] of [[-C + 6, -C + 6], [C - 6, -C + 6], [-C + 6, C - 6], [C - 6, C - 6]]) {
    linea(ctx, camara(x, y, -11), camara(x, y, -5), 3, tono(BRONCE, 0.9));
  }
  dibujarCaja(ctx, [-C, -C, -5], [C, C, -2], CHAPA, camara);
  dibujarCaja(ctx, [-C + 1, -C + 1, -2], [C - 1, C - 1, -0.4], NEGRO, camara);
  ctx.globalAlpha = 0.13;
  for (let i = -40; i <= 40; i += 10) {
    linea(ctx, camara(i, -C + 1, -0.4), camara(i, C - 1, -0.4), 0.5, PAPEL);
    linea(ctx, camara(-C + 1, i, -0.4), camara(C - 1, i, -0.4), 0.5, PAPEL);
  }
  ctx.globalAlpha = 1;
}

/**
 * El camino de la boquilla en una capa: una lista de tramos rectos.
 * Entre isla e isla hay un "viaje": se mueve sin tirar plástico.
 * `t` es cuántos segundos tarda cada tramo; `desde`, en qué segundo empieza.
 */
function caminoDe(capa) {
  if (capa.camino) return capa.camino;
  capa.camino = [];
  capa.segundos = 0;
  const agregar = (a, b, isla, viaje) => {
    const t = Math.hypot(b[0] - a[0], b[1] - a[1]) / (viaje ? VELOCIDAD_VIAJE : VELOCIDAD);
    capa.camino.push({ a, b, isla, viaje, t, desde: capa.segundos });
    capa.segundos += t;
  };
  let anterior = null;
  for (const isla of capa.islas) {
    if (anterior) agregar(anterior, isla.fuera[0], isla, true);
    isla.fuera.forEach((p, i) => agregar(p, isla.fuera[(i + 1) % isla.fuera.length], isla, false));
    anterior = isla.fuera[0];
  }
  return capa.camino;
}

/** Dónde está la boquilla cuando pasó `avance` (0 a 1) de una capa. */
function puntaEn(capa, avance) {
  const camino = caminoDe(capa);
  const ahora = avance * capa.segundos;
  const tramo = camino.findLast((t) => t.desde <= ahora) ?? camino[0];
  const k = tramo.t ? Math.min(1, (ahora - tramo.desde) / tramo.t) : 1;
  const salto = tramo.viaje ? Math.sin(k * Math.PI) * 2.5 : 0;   // se levanta un poquito al viajar
  return [
    tramo.a[0] + (tramo.b[0] - tramo.a[0]) * k,
    tramo.a[1] + (tramo.b[1] - tramo.a[1]) * k,
    capa.z + forma.capa + salto,
  ];
}

/** La capa a medio hacer: el plástico llega justo hasta la boquilla. */
function dibujarCapaEnCurso(ctx, capa, indice, avance, color) {
  const ahora = avance * capa.segundos;
  const arriba = capa.z + forma.capa;
  const [px, py] = puntaEn(capa, avance);

  for (const isla of capa.islas) {
    const recorridos = caminoDe(capa).filter((t) => t.isla === isla && !t.viaje && t.desde < ahora);
    if (!recorridos.length) break;             // a esta isla todavía no llegó
    const ultimo = recorridos.at(-1);
    const llego = ahora >= ultimo.desde + ultimo.t;
    const puntos = [...recorridos.map((t) => t.a), llego ? ultimo.b : [px, py]];

    dibujarParedes(ctx, puntos, capa.z, arriba, color, veta(indice), camara, false);
    // El relleno: un trazo bien ancho, recortado con la forma de la isla.
    ctx.save();
    trazarTapa(ctx, isla, arriba, camara);
    ctx.clip("evenodd");
    ctx.lineWidth = forma.pared * 2 * camara.escala;
    ctx.lineCap = "butt";
    ctx.strokeStyle = tono(color, 1.24);       // recién salido: un poco más claro
    ctx.beginPath();
    trazar(ctx, puntos, arriba, camara, false);
    ctx.stroke();
    ctx.restore();
  }
}

/** La barra X con su correa. Sube junto con el cabezal. */
function dibujarBarra(ctx, z) {
  const P = PARANTE;
  dibujarCaja(ctx, [-P - 6, -20, z + 13], [-P + 9, -7, z + 29], NEGRO, camara);
  dibujarCaja(ctx, [P - 9, -20, z + 13], [P + 6, -7, z + 29], NEGRO, camara);
  perfil(ctx, [-P + 6, -16, z + 17], [P - 6, -9, z + 25]);
}

/** El cabezal: boquilla de bronce, bloque calefactor, disipador y ventilador. */
function dibujarCabezal(ctx, x, z, color) {
  const e = camara.escala;
  const [px, py] = camara(x, 0, z);

  // Resplandor del plástico caliente
  if (!terminada()) {
    const brillo = ctx.createRadialGradient(px, py, 0, px, py, 9 * e);
    brillo.addColorStop(0, "rgb(255 190 120 / 0.75)");
    brillo.addColorStop(1, "rgb(255 190 120 / 0)");
    ctx.fillStyle = brillo;
    ctx.fillRect(px - 9 * e, py - 9 * e, 18 * e, 18 * e);
  }

  ctx.fillStyle = tono(BRONCE, 1);
  ctx.beginPath();
  ctx.moveTo(px - 0.9 * e, py);
  ctx.lineTo(px + 0.9 * e, py);
  ctx.lineTo(px + 3.4 * e, py - 7.5 * e);
  ctx.lineTo(px - 3.4 * e, py - 7.5 * e);
  ctx.closePath();
  ctx.fill();

  dibujarCaja(ctx, [x - 6, -4, z + 8], [x + 6, 3, z + 13], CHAPA, camara);
  linea(ctx, camara(x, 0, z + 13), camara(x, 0, z + 17), 4, tono(CHAPA, 0.7));
  // Disipador: aletas finitas apiladas
  for (let i = 0; i < 6; i++) {
    dibujarCaja(ctx, [x - 9, -8, z + 16 + i * 3], [x + 9, 5, z + 17.6 + i * 3], i % 2 ? NEGRO : CHAPA, camara);
  }
  dibujarCaja(ctx, [x - 10, 5, z + 16], [x + 10, 9, z + 34], NEGRO, camara);
  dibujarCaja(ctx, [x - 4, -4, z + 34], [x + 4, 4, z + 37], aRGB(PAPEL), camara);

  if (camara.c > 0) {                          // el ventilador está en la cara de adelante
    const zc = z + 25;
    ctx.fillStyle = tono(NEGRO, 0.45);
    circuloParado(ctx, x, 9, zc, 8);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = aspas + (i * Math.PI * 2) / 5;
      linea(ctx, camara(x, 9, zc), camara(x + Math.cos(a) * 6.6, 9, zc + Math.sin(a) * 6.6), 2.4, tono(CHAPA, 0.8));
    }
    ctx.fillStyle = tono(color, 1);
    circuloParado(ctx, x, 9, zc, 2.6);
    ctx.fill();
  }
}

/** El travesaño de arriba y el rollo, que se desenrolla al imprimir. */
function dibujarRollo(ctx, color) {
  const P = PARANTE, cz = ALTO_MARCO + 27, R = 18;
  perfil(ctx, [-P - 4, -18, ALTO_MARCO], [P + 4, -10, ALTO_MARCO + 8]);
  dibujarCaja(ctx, [-3, -16, ALTO_MARCO + 8], [3, -12, cz], NEGRO, camara);

  const frente = camara.c > 0 ? 1 : -1;
  const y = (k) => -14 + k * 7 * frente;       // k = -1: tapa de atrás; k = 1: tapa de adelante
  const disco = (k, radio, relleno) => {
    ctx.fillStyle = relleno;
    circuloParado(ctx, 0, y(k), cz, radio);
    ctx.fill();
  };
  disco(-1, R, tono(NEGRO, 0.8));
  for (let k = -0.8; k <= 0.8; k += 0.2) disco(k, R * 0.82, tono(color, 0.82 + (Math.round(k * 5) % 2 ? 0.1 : 0)));
  disco(1, R, tono(NEGRO, 1.12));
  // Ventanas de la tapa: por ahí se ve el filamento, y muestran que el rollo gira.
  for (let i = 0; i < 5; i++) {
    const a = -vueltaRollo + (i * Math.PI * 2) / 5;
    ctx.fillStyle = tono(color, 1);
    circuloParado(ctx, Math.cos(a) * R * 0.62, y(1), cz + Math.sin(a) * R * 0.62, R * 0.23);
    ctx.fill();
  }
  disco(1, R * 0.24, tono(CHAPA, 1));
}

/** El filamento, del rollo al cabezal. */
function dibujarFilamento(ctx, x, z, color) {
  const e = camara.escala;
  const [ax, ay] = camara(-15, -14, ALTO_MARCO + 27);
  const [bx, by] = camara(x, 0, z + 37);
  ctx.lineWidth = 1.7 * e;
  ctx.strokeStyle = tono(color, 1);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.bezierCurveTo(ax - 14 * e, ay + 34 * e, bx, by - 30 * e, bx, by);
  ctx.stroke();
}

function dibujar() {
  if (!lienzo || !lienzo.ancho) return;
  const { ctx, ancho, alto, densidad } = lienzo;
  const color = aRGB(colorCSS("acento"));
  marco = aRGB(colorCSS("marco"));
  actualizarCamara();

  // 1. Poner al día el canvas de capas terminadas.
  const listas = Math.min(Math.floor(progreso), capas.length);
  const ctxHechas = hechas.getContext("2d");
  if (!copiasListas || dibujadas > listas) {
    copiasListas = true;
    for (const copia of [hechas, detras, delante]) {
      const c = copia.getContext("2d");
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, copia.width, copia.height);
      c.setTransform(densidad, 0, 0, densidad, 0, 0);
      c.lineCap = "round";
    }
    // Los accesorios no se mueven solos: se dibujan una vez y después se copian.
    dibujarMesa(detras.getContext("2d"), camara);
    dibujarAccesorios(detras.getContext("2d"), camara, color, false);
    dibujarAccesorios(delante.getContext("2d"), camara, color, true);
    dibujadas = 0;
  }
  for (; dibujadas < listas; dibujadas++) {
    dibujarCapa(ctxHechas, capas[dibujadas], forma.capa, dibujadas, color, camara);
  }

  // 2. Armar la escena, de atrás hacia adelante.
  const [x, y, z] = punta;
  const cercano = camara.s > 0 ? 1 : -1;       // qué parante quedó más cerca nuestro
  ctx.clearRect(0, 0, ancho, alto);
  ctx.drawImage(detras, 0, 0, ancho, alto);
  dibujarBase(ctx);
  dibujarParante(ctx, -cercano);

  // La boquilla no se mueve en Y: es la cama la que lleva la pieza hasta ella.
  const centro = camara(0, 0, 0), corrida = camara(0, -y, 0);
  ctx.save();
  ctx.translate(corrida[0] - centro[0], corrida[1] - centro[1]);
  dibujarCama(ctx);
  ctx.drawImage(hechas, 0, 0, ancho, alto);
  if (!terminada()) dibujarCapaEnCurso(ctx, capas[listas], listas, progreso - listas, color);
  ctx.restore();

  dibujarParante(ctx, cercano);
  dibujarRollo(ctx, color);
  const cabezal = [() => dibujarBarra(ctx, z), () => dibujarFilamento(ctx, x, z, color), () => dibujarCabezal(ctx, x, z, color)];
  if (camara.c < 0) cabezal.reverse();         // vista de atrás: la barra tapa al cabezal
  cabezal.forEach((pintarParte) => pintarParte());
  ctx.drawImage(delante, 0, 0, ancho, alto);

  // 3. Los hilitos del festejo.
  for (const h of hilitos) {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.a);
    ctx.strokeStyle = h.color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, h.arco);
    ctx.stroke();
    ctx.restore();
  }
}

// ===========================================================================
// Movimiento
// ===========================================================================

function festejar() {
  const colores = [...zonaColores.children].map((rollo) => colorCSS("acento", rollo));
  hilitos = Array.from({ length: 46 }, (_, i) => ({
    x: lienzo.ancho / 2, y: lienzo.alto * 0.45,
    vx: (Math.random() - 0.5) * 560, vy: -140 - Math.random() * 380,
    a: Math.random() * 6, va: (Math.random() - 0.5) * 12,
    arco: 2 + Math.random() * 3, color: colores[i % colores.length],
  }));
  vueltaFinal = Math.PI * 2;
}

/** Adónde tiene que estar la boquilla ahora. */
function destino() {
  if (terminada()) return [-34, -30, Math.min(forma.alto + 14, 92)];
  const indice = Math.floor(progreso);
  return puntaEn(capas[indice], progreso - indice);
}

/** Acerca la boquilla a un punto: en cada cuadro recorre una parte de lo que falta. */
function acercar(meta, cuanto) {
  const k = Math.min(1, cuanto);
  punta = punta.map((v, i) => v + (meta[i] - v) * k);
}

/** Avanza la impresión `segundos`, pasando de capa todas las veces que haga falta. */
function imprimir(segundos) {
  vueltaRollo += segundos * 0.25;
  while (segundos > 0 && !terminada()) {
    const indice = Math.floor(progreso);
    caminoDe(capas[indice]);
    const { segundos: total } = capas[indice];
    const falta = (1 - (progreso - indice)) * total;
    if (segundos < falta) {
      progreso += segundos / total;
      return;
    }
    segundos -= falta;
    progreso = indice + 1;
  }
  if (terminada()) festejar();
}

/** Un cuadro de animación. Se vuelve a pedir solo mientras haya algo para mover. */
function animar(ahora) {
  cuadro = 0;
  // Tiempo desde el cuadro anterior, con tope: si la pestaña estuvo dormida no pega un salto.
  const dt = Math.min((ahora - ultimo) / 1000, 0.05);
  ultimo = ahora;

  if (acomodo > 0) {
    // Antes de arrancar, el cabezal baja suavemente hasta el punto de partida.
    acomodo -= dt;
    acercar(destino(), dt * 5);
  } else if (terminada()) {
    acercar(destino(), dt * 2.5);              // sube y la cama acerca la pieza
  } else if (!pausada) {
    imprimir(dt * velocidad);
    punta = destino();
    escribirEstado();
  }
  if (!pausada && !terminada()) aspas -= dt * 14;
  if (vueltaFinal > 0) {
    const paso = Math.min(vueltaFinal, dt * 1.6);
    vueltaFinal -= paso;
    giro += paso;
    copiasListas = false;
  }
  hilitos = hilitos.filter((h) => h.y < lienzo.alto + 20);
  for (const h of hilitos) {
    h.vy += 700 * dt;
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.a += h.va * dt;
  }
  dibujar();
  seguir();
}

function seguir() {
  const hayMovimiento = acomodo > 0 || (!pausada && !terminada()) || vueltaFinal > 0 || hilitos.length > 0;
  if (visible && hayMovimiento && !cuadro) {
    if (!ultimo || performance.now() - ultimo > 200) ultimo = performance.now();
    cuadro = requestAnimationFrame(animar);
  }
}

/** Repinta una vez aunque esté quieta (después de girar o cambiar el color). */
function repintar() {
  copiasListas = false;
  if (!cuadro) dibujar();
}

// ===========================================================================
// Controles
// ===========================================================================

let ultimoTexto = "";
function escribirEstado() {
  const capa = Math.min(Math.floor(progreso) + 1, capas.length);
  const texto = terminada() ? "¡Pieza lista!" : `Capa ${capa} / ${capas.length}`;
  barra.style.transform = `scaleX(${progreso / capas.length})`;
  if (texto === ultimoTexto) return;
  ultimoTexto = texto;
  estado.textContent = texto;
  botonPausa.textContent = terminada() ? "Repetir" : pausada ? "Seguir" : "Pausar";
}

function actualizarBotones() {
  ultimoTexto = "";
  escribirEstado();
  const color = filamentoActual();
  zonaFormas.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === forma.id)));
  zonaColores.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === color)));
}

function cargarForma(nueva, desde = 0) {
  forma = nueva;
  capas = cortar(forma);
  giro = forma.giro;
  // Con "reducir movimiento" la pieza aparece terminada, sin animación.
  progreso = pocoMovimiento.matches ? capas.length : desde * capas.length;
  copiasListas = false;
  vueltaFinal = 0;
  hilitos = [];
  pausada = false;
  acomodo = pocoMovimiento.matches ? 0 : 1;
  if (pocoMovimiento.matches) punta = destino();
  linkReal.href = `#/pieza/${forma.id}`;
  actualizarBotones();
  document.dispatchEvent(new CustomEvent("forma", { detail: forma }));
  repintar();
  seguir();
}

function crearBotones() {
  zonaFormas.replaceChildren(...FORMAS.map((f) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "filtro";
    b.dataset.id = f.id;
    b.textContent = f.corto;
    b.addEventListener("click", () => {
      elegirFilamento(f.filamento);            // cada pieza viene con el color de la foto
      cargarForma(f);
    });
    return b;
  }));

  zonaColores.replaceChildren(...Object.entries(FILAMENTOS).map(([id, nombre]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rollo";
    b.dataset.id = id;
    pintar(b, id);                              // cada botón muestra su propio color
    b.setAttribute("aria-label", `Filamento ${nombre.toLowerCase()}`);
    b.title = nombre;
    b.addEventListener("click", () => elegirFilamento(id));
    return b;
  }));
}

/** Muestra el nombre del accesorio que está debajo del mouse (o del dedo). */
function mostrarCartel(event) {
  const caja = canvas.getBoundingClientRect();
  const hallado = accesorioEn(event.clientX - caja.left, event.clientY - caja.top, camara);
  cartel.hidden = !hallado;
  if (!hallado) return;
  const { nombre, uso } = hallado.accesorio;
  cartel.querySelector("strong").textContent = nombre;
  cartel.querySelector("span").textContent = uso;
  // Lo ponemos arriba del objeto, sin que se salga del dibujo.
  const mitad = cartel.offsetWidth / 2 + 8;
  const x = Math.max(mitad, Math.min(lienzo.ancho - mitad, hallado.x));
  const y = Math.max(cartel.offsetHeight + 8, hallado.y - 22 * camara.escala);
  cartel.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
}

function escucharGiro() {
  let anterior = null;
  canvas.addEventListener("pointerdown", (event) => {
    anterior = event.clientX;
    vueltaFinal = 0;
    canvas.setPointerCapture(event.pointerId); // seguimos el arrastre aunque salga del dibujo
    mostrarCartel(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (anterior === null) return mostrarCartel(event);
    if (event.clientX === anterior) return;
    cartel.hidden = true;
    giro -= (event.clientX - anterior) * 0.011;
    anterior = event.clientX;
    repintar();
  });
  for (const fin of ["pointerup", "pointercancel"]) {
    canvas.addEventListener(fin, () => { anterior = null; });
  }
  canvas.addEventListener("pointerleave", () => { cartel.hidden = true; });
  canvas.addEventListener("keydown", (event) => {
    const sentido = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
    if (!sentido) return;
    event.preventDefault();
    giro += sentido * 0.2;
    repintar();
  });
}

export function iniciarImpresora() {
  crearBotones();
  escucharGiro();

  botonPausa.addEventListener("click", () => {
    if (terminada()) return cargarForma(forma);
    pausada = !pausada;
    actualizarBotones();
    seguir();
  });
  botonVelocidad.addEventListener("click", () => {
    velocidad = velocidad === 1 ? TURBO : 1;
    botonVelocidad.setAttribute("aria-pressed", String(velocidad > 1));
  });
  document.addEventListener("colores", () => { actualizarBotones(); repintar(); });

  // ResizeObserver avisa cuando cambia el tamaño del canvas; IntersectionObserver,
  // cuando entra o sale de la pantalla. Si no se ve, no gastamos batería.
  new ResizeObserver(() => { medir(); repintar(); }).observe(canvas);
  new IntersectionObserver(([entrada]) => {
    visible = entrada.isIntersecting;
    seguir();
  }).observe(canvas);

  medir();
  // Arranca con la pieza empezada, para que haya algo que ver desde el primer segundo.
  const inicial = FORMAS.find((f) => f.filamento === filamentoActual()) ?? FORMAS[0];
  cargarForma(inicial, 0.45);
}
