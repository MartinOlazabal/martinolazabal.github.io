/**
 * impresora.js — la impresora de la portada.
 *
 * Es una "cama móvil", como la mayoría de las FDM hogareñas:
 *   - el cabezal se mueve de costado (X) y sube con cada capa (Z);
 *   - la cama lleva la pieza hacia adelante y hacia atrás (Y).
 * El camino de la boquilla sale de recorrido.js. En cada cuadro le preguntamos
 * UNA vez cómo está todo (momentoActual) y con esa respuesta dibujamos la
 * boquilla, el plástico y la pieza: así van siempre sincronizados.
 *
 * Truco de rendimiento: las capas terminadas se guardan dibujadas en un canvas
 * aparte ("hechas"). En cada cuadro copiamos esa imagen, corrida según dónde
 * esté la cama, y solo dibujamos la capa nueva. Únicamente se redibuja todo
 * cuando la pieza gira o cambia de color.
 */

import { FORMAS, cortar } from "./formas.js";
import { momento } from "./recorrido.js";
import {
  crearCamara, dibujarCapa, dibujarParedes, dibujarCaja, veta, brilloTapa,
  ajustarLienzo, aRGB, tono, trazar, pocoMovimiento,
} from "./dibujo3d.js";
import { dibujarMesa, dibujarAccesorios, accesorioEn } from "./accesorios.js";
import { FILAMENTOS, elegirFilamento, filamentoActual, colorCSS, pintar } from "./filamento.js";

const TURBO = 6;                 // cuántas veces más rápido va (la velocidad normal está en recorrido.js)

// --- Medidas de la máquina ---
const CAMA = 50;                 // medio lado de la cama
const PARANTE = 64;              // distancia del centro a cada parante
const ALTO_MARCO = 126;
// El rollo cuelga por delante del travesaño, así el filamento baja libre hasta el cabezal.
const ROLLO = { y: -2, z: ALTO_MARCO + 27, tapa: 18, bobina: 14.8 };
const GUIA = { x: 21, y: -4, abajo: ALTO_MARCO + 3, arriba: ALTO_MARCO + 9 };

// --- Materiales. El marco sale del CSS porque cambia con el tema. ---
const NEGRO = aRGB("#3f444e");
const CHAPA = aRGB("#a9adb5");
const BRONCE = aRGB("#c9a04a");
const CALIENTE = [255, 214, 160];  // el plástico recién salido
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

/** ¿El segundo tramo arranca justo donde terminó el primero? */
const seguidos = (uno, otro) =>
  Boolean(uno && otro) && Math.hypot(uno.b[0] - otro.a[0], uno.b[1] - otro.a[1]) < 0.01;

/**
 * La capa a medio hacer: el plástico que ya salió, y nada más que ese.
 * Cada tramo es una tirita con espesor que termina donde está la boquilla.
 */
function dibujarPlastico(ctx, capa, indice, plastico, color) {
  const arriba = capa.z + forma.capa;
  // Primero todos los costados y después todas las tapas, para que ningún costado
  // quede encima de la tapa de al lado.
  plastico.forEach((t, i) => {
    const costado = (a, b) => dibujarParedes(ctx, [a, b], capa.z, arriba, color, veta(indice), camara, false);
    costado(t.derA, t.derB);
    costado(t.izqB, t.izqA);
    // Las puntas del cordón: solo donde empieza y donde termina, no entre tramo y tramo.
    if (!seguidos(plastico[i - 1], t)) costado(t.izqA, t.derA);
    if (!seguidos(t, plastico[i + 1])) costado(t.derB, t.izqB);
  });
  for (const t of plastico) {
    // Recién salido está caliente y claro; en un par de segundos toma su color.
    const calor = Math.exp(-t.edad * 2.2);
    const tibio = color.map((v, i) => v + (CALIENTE[i] - v) * calor * 0.75);
    ctx.fillStyle = ctx.strokeStyle = tono(tibio, brilloTapa(indice));
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    trazar(ctx, [t.derA, t.derB, t.izqB, t.izqA], arriba, camara);
    ctx.fill();
    ctx.stroke();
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
function dibujarCabezal(ctx, x, z, color, sale) {
  const e = camara.escala;
  const [px, py] = camara(x, 0, z);

  // Resplandor del plástico caliente: solo cuando está saliendo
  if (sale) {
    const brillo = ctx.createRadialGradient(px, py, 0, px, py, 6 * e);
    brillo.addColorStop(0, "rgb(255 205 140 / 0.7)");
    brillo.addColorStop(1, "rgb(255 205 140 / 0)");
    ctx.fillStyle = brillo;
    ctx.fillRect(px - 6 * e, py - 6 * e, 12 * e, 12 * e);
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

/** El travesaño de arriba, con el soporte del que cuelga el rollo. */
function dibujarTravesano(ctx) {
  const P = PARANTE;
  perfil(ctx, [-P - 4, -18, ALTO_MARCO], [P + 4, -10, ALTO_MARCO + 8]);
  dibujarCaja(ctx, [-3.5, -17, ALTO_MARCO + 8], [3.5, -12, ROLLO.z + 3], NEGRO, camara);
}

/** Un disco del rollo. `k` = -1 es la tapa del fondo y 1 la que nos queda más cerca. */
function disco(ctx, k, radio, relleno) {
  ctx.fillStyle = relleno;
  circuloParado(ctx, 0, ROLLO.y + k * 7 * (camara.c > 0 ? 1 : -1), ROLLO.z, radio);
  ctx.fill();
}

/** La tapa del fondo y el filamento enrollado. */
function dibujarBobina(ctx, color) {
  disco(ctx, -1, ROLLO.tapa, tono(NEGRO, 0.8));
  for (let i = -4; i <= 4; i++) disco(ctx, i / 5, ROLLO.bobina, tono(color, i % 2 ? 0.92 : 0.82));
}

/** La tapa de adelante. Va después del filamento, porque este sale de entre las dos tapas. */
function dibujarTapaRollo(ctx, color) {
  disco(ctx, 1, ROLLO.tapa, tono(NEGRO, 1.12));
  // Ventanas: por ahí se ve el filamento, y muestran que el rollo gira.
  const y = ROLLO.y + 7 * (camara.c > 0 ? 1 : -1);
  for (let i = 0; i < 5; i++) {
    const a = -vueltaRollo + (i * Math.PI * 2) / 5;   // gira como se desenrolla
    ctx.fillStyle = tono(color, 1);
    circuloParado(ctx, Math.cos(a) * ROLLO.tapa * 0.6, y, ROLLO.z + Math.sin(a) * ROLLO.tapa * 0.6, ROLLO.tapa * 0.2);
    ctx.fill();
  }
  disco(ctx, 1, ROLLO.tapa * 0.24, tono(CHAPA, 1));
}

/** Un pedazo de filamento: una curva entre dos puntos, tirante según c1 y c2. */
function dibujarHilo(ctx, color, desde, c1, c2, hasta) {
  const e = camara.escala;
  const pasada = (grosor, claridad) => {
    ctx.lineWidth = grosor * e;
    ctx.strokeStyle = tono(color, claridad);
    ctx.beginPath();
    ctx.moveTo(...camara(...desde));
    ctx.bezierCurveTo(...camara(...c1), ...camara(...c2), ...camara(...hasta));
    ctx.stroke();
  };
  // Un borde oscuro y el color encima, para que se vea redondo.
  pasada(2.3, 0.7);
  pasada(1.4, 1.12);
  // Brillitos que bajan a la misma velocidad que gira la bobina: se nota que el cabezal tira.
  ctx.save();
  ctx.setLineDash([3 * e, 8 * e]);
  ctx.lineDashOffset = -vueltaRollo * ROLLO.bobina * e;
  pasada(0.7, 1.5);
  ctx.restore();
}

/**
 * El filamento, del rollo al cabezal.
 *   1. Se despega de la bobina por la tangente, como un hilo de un carretel. Sale por
 *      la derecha, que es el lado donde se ve el filamento enrollado.
 *   2. Pasa por una guía fija en el travesaño, como en las impresoras de verdad: así
 *      sale siempre del mismo lugar, aunque el cabezal se vaya a la otra punta.
 *   3. De la guía baja con una curva suave y entra derechito al cabezal.
 */
function dibujarFilamento(ctx, x, z, color) {
  const { x: gx, y: gy, abajo, arriba } = GUIA;
  const llegada = [x, 0, z + 37];
  // Cuanto más cerca está el cabezal del travesaño, más tirante queda el filamento.
  const caida = abajo - llegada[2];
  const tira = Math.min(Math.hypot(x - gx, caida) * 0.42, Math.max(4, caida * 0.6));
  dibujarHilo(ctx, color, [gx, gy, abajo], [gx, gy, abajo - tira], [x, 0, llegada[2] + tira], llegada);

  dibujarCaja(ctx, [gx - 4, -10, abajo], [gx + 4, gy + 4, arriba], NEGRO, camara);
  dibujarCaja(ctx, [gx - 2, gy - 2, arriba], [gx + 2, gy + 2, arriba + 2], aRGB(PAPEL), camara);

  // El punto de la bobina desde donde una recta llega justo a la guía sin cortarla.
  const r = ROLLO.bobina;
  const entrada = [gx, gy, arriba + 2];
  const dz = entrada[2] - ROLLO.z;
  const a = Math.atan2(dz, gx) + Math.acos(r / Math.hypot(gx, dz));
  const salida = [Math.cos(a) * r, ROLLO.y, ROLLO.z + Math.sin(a) * r];
  const medio = salida.map((v, k) => (v + entrada[k]) / 2);
  dibujarHilo(ctx, color, salida, medio, medio, entrada);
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
  const ahora = momentoActual();
  if (ahora) dibujarPlastico(ctx, capas[listas], listas, ahora.plastico, color);
  ctx.restore();

  dibujarParante(ctx, cercano);
  // La punta de arriba de la máquina, de atrás hacia adelante. Si la miramos desde
  // atrás, el orden es exactamente el contrario.
  const partes = [
    () => dibujarTravesano(ctx),
    () => dibujarBobina(ctx, color),
    () => dibujarBarra(ctx, z),
    () => dibujarFilamento(ctx, x, z, color),
    () => dibujarCabezal(ctx, x, z, color, ahora?.sale && acomodo <= 0),
  ];
  if (camara.c < 0) {
    const [travesano, bobina, barraX, filamento, cabezal] = partes;
    partes.splice(0, 5, cabezal, bobina, filamento, barraX, travesano);
  }
  partes.forEach((pintarParte) => pintarParte());
  dibujarTapaRollo(ctx, color);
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

/** Cómo está la impresión en este instante: punta, plástico... (null si ya terminó). */
function momentoActual() {
  if (terminada()) return null;
  const indice = Math.floor(progreso);
  return momento(capas[indice], progreso - indice);
}

/** Adónde tiene que estar la boquilla ahora. */
function destino() {
  return momentoActual()?.punta ?? [-34, -30, Math.min(forma.alto + 14, 92)];
}

/** Acerca la boquilla a un punto: en cada cuadro recorre una parte de lo que falta. */
function acercar(meta, cuanto) {
  const k = Math.min(1, cuanto);
  punta = punta.map((v, i) => v + (meta[i] - v) * k);
}

/** Avanza la impresión `segundos`, pasando de capa todas las veces que haga falta. */
function imprimir(segundos) {
  while (segundos > 0 && !terminada()) {
    const indice = Math.floor(progreso);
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
function animar() {
  cuadro = 0;
  // Usamos siempre el mismo reloj (performance.now), igual que en seguir(): hay navegadores
  // que le pasan otra hora a requestAnimationFrame, y mezclar dos relojes rompe la cuenta.
  const ahora = performance.now();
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
    if (momentoActual()?.sale) vueltaRollo += dt * velocidad * 0.25;   // el rollo gira solo si sale plástico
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

function cargarForma(nueva) {
  forma = nueva;
  capas = cortar(forma);
  giro = forma.giro;
  // Con "reducir movimiento" la pieza aparece terminada, sin animación.
  progreso = pocoMovimiento.matches ? capas.length : 0;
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
  // La página siempre arranca con el codo, desde la primera capa.
  cargarForma(FORMAS.find((f) => f.id === "codo-esquinero"));
}
