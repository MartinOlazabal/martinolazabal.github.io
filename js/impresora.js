/**
 * impresora.js — la impresora de la portada.
 *
 * Imprime de verdad (en chiquito): recorre las capas de formas.js y mueve la
 * boquilla por el contorno de cada una. Se puede girar, pausar, acelerar, y
 * cambiar de pieza y de filamento.
 *
 * Truco de rendimiento: las capas terminadas se guardan dibujadas en un canvas
 * aparte ("hechas"). En cada cuadro copiamos esa imagen y solo dibujamos la
 * capa nueva. Únicamente se redibuja todo cuando la pieza gira o cambia de color.
 */

import { FORMAS, cortar } from "./formas.js";
import { crearCamara, dibujarCapa, ajustarLienzo, aRGB, tono, trazar, pocoMovimiento } from "./dibujo3d.js";
import { FILAMENTOS, elegirFilamento, filamentoActual, colorCSS, pintar } from "./filamento.js";

const SEGUNDOS_POR_PIEZA = 20;
const MARCO = 60;            // medio lado de la cama
const ALTO_MARCO = 122;
// El cabezal, el rollo y la cama son iguales en los dos temas; el marco cambia
// (oscuro sobre fondo claro y al revés) para que siempre se distinga.
const TINTA = "#2b2e35";
const PAPEL = "#f3f0e9";
let colorMarco = TINTA;

const zona = document.querySelector(".impresora");
const canvas = zona.querySelector("canvas");
const estado = zona.querySelector("[data-impresora='estado']");
const barra = zona.querySelector("[data-impresora='barra']");
const botonPausa = zona.querySelector("[data-impresora='pausa']");
const botonVelocidad = zona.querySelector("[data-impresora='velocidad']");
const zonaFormas = zona.querySelector("[data-impresora='formas']");
const zonaColores = zona.querySelector("[data-impresora='colores']");
const linkReal = zona.querySelector("[data-impresora='real']");

const hechas = document.createElement("canvas");   // las capas ya impresas

let forma = FORMAS[0];
let capas = cortar(forma);
let progreso = 0;            // en capas: 12.5 = doce capas y la mitad de la siguiente
let dibujadas = 0;           // cuántas hay ya en `hechas`
let giro = forma.giro;
let vueltaFinal = 0;         // cuánto le falta girar para lucirse al terminar
let pausada = false;
let velocidad = 1;
let lienzo, camara;
let visible = true;
let cuadro = 0;              // id del requestAnimationFrame pendiente (0 = quieta)
let ultimo = 0;
let hilitos = [];            // el "papel picado" de filamento
let mirada = [0, 0];         // hacia dónde miran los ojos del cabezal

const terminada = () => progreso >= capas.length;

// ===========================================================================
// Dibujo
// ===========================================================================

function medir() {
  lienzo = ajustarLienzo(canvas);
  hechas.width = canvas.width;
  hechas.height = canvas.height;
  dibujadas = 0;
}

function actualizarCamara() {
  const { ancho, alto } = lienzo;
  const escala = Math.min(ancho / 186, alto / 206);
  camara = crearCamara(ancho / 2, alto - 47 * escala, escala, giro);
}

function linea(ctx, a, b, grosor, color) {
  ctx.lineWidth = grosor;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.stroke();
}

/** Las cuatro columnas del marco, separadas en las de atrás y las de adelante. */
function columnas() {
  const esquinas = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * MARCO, y * MARCO]);
  const profundidad = ([x, y]) => x * camara.s + y * camara.c;
  const orden = [...esquinas].sort((a, b) => profundidad(a) - profundidad(b));
  return { atras: orden.slice(0, 3), adelante: orden[3] };
}

/** Une una esquina de arriba con sus dos vecinas. */
function travesanos(ctx, desde, hasta) {
  for (const [x, y] of hasta) {
    linea(ctx, camara(...desde, ALTO_MARCO), camara(x, y, ALTO_MARCO), 4 * camara.escala, colorMarco);
  }
}

function dibujarCama(ctx) {
  const e = camara.escala;
  const M = MARCO + 4;
  const cama = [[-M, -M], [M, -M], [M, M], [-M, M]];
  // Dos placas, una más abajo que la otra: le dan espesor.
  for (const [z, color] of [[-7, TINTA], [-1, "#3d414b"]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    trazar(ctx, cama, z, camara);
    ctx.fill();
  }
  ctx.globalAlpha = 0.22;
  for (let i = -MARCO; i <= MARCO; i += 12) {
    linea(ctx, camara(i, -MARCO, -1), camara(i, MARCO, -1), 1, PAPEL);
    linea(ctx, camara(-MARCO, i, -1), camara(MARCO, i, -1), 1, PAPEL);
  }
  ctx.globalAlpha = 1;
  // Marco de atrás: tres columnas y los dos travesaños que las unen.
  const { atras } = columnas();
  atras.forEach(([x, y]) => linea(ctx, camara(x, y, 0), camara(x, y, ALTO_MARCO), 4 * e, colorMarco));
  travesanos(ctx, atras[0], atras.slice(1));
}

/** Todos los contornos de una capa, uno atrás del otro: el camino de la boquilla. */
function caminoDe(capa) {
  if (!capa.camino) {
    let total = 0;
    capa.camino = [];
    for (const isla of capa.islas) {
      for (const contorno of [isla.fuera, ...isla.huecos]) {
        contorno.forEach((punto, i) => {
          const proximo = contorno[(i + 1) % contorno.length];
          const largo = Math.hypot(proximo[0] - punto[0], proximo[1] - punto[1]);
          capa.camino.push({ punto, proximo, desde: total, largo });
          total += largo;
        });
      }
    }
    capa.largo = total;
  }
  return capa.camino;
}

/** Dibuja el filamento que va saliendo y devuelve dónde está la punta. */
function dibujarCapaEnCurso(ctx, capa, avance, color) {
  const camino = caminoDe(capa);
  const recorrido = avance * capa.largo;
  const z = capa.z + forma.capa / 2;
  let punta = camino[0].punto;

  ctx.lineWidth = forma.capa * camara.escala * 1.25;
  ctx.strokeStyle = tono(color, 1.25);
  ctx.beginPath();
  for (const tramo of camino) {
    if (tramo.desde > recorrido) break;
    const t = Math.min(1, (recorrido - tramo.desde) / (tramo.largo || 1));
    punta = [
      tramo.punto[0] + (tramo.proximo[0] - tramo.punto[0]) * t,
      tramo.punto[1] + (tramo.proximo[1] - tramo.punto[1]) * t,
    ];
    ctx.moveTo(...camara(...tramo.punto, z));
    ctx.lineTo(...camara(...punta, z));
  }
  ctx.stroke();
  return [...punta, z];
}

/** El cabezal: barra, bloque, ojitos y boquilla. */
function dibujarCabezal(ctx, [x, y, z], color, ahora) {
  const e = camara.escala;
  const [px, py] = camara(x, y, z);
  const alturaBarra = z + 22;
  linea(ctx, camara(-MARCO, y, alturaBarra), camara(MARCO, y, alturaBarra), 3.4 * e, colorMarco);
  linea(ctx, camara(-MARCO, y, alturaBarra), camara(MARCO, y, alturaBarra), 1.2 * e, "#8d929c");

  // Boquilla (bronce)
  ctx.fillStyle = "#c9952b";
  ctx.strokeStyle = TINTA;
  ctx.lineWidth = 1.2 * e;
  ctx.beginPath();
  ctx.moveTo(px - 1.2 * e, py);
  ctx.lineTo(px + 1.2 * e, py);
  ctx.lineTo(px + 5 * e, py - 7 * e);
  ctx.lineTo(px - 5 * e, py - 7 * e);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bloque
  const ancho = 30 * e, alto = 22 * e, arriba = py - 7 * e - alto;
  ctx.fillStyle = PAPEL;
  ctx.beginPath();
  ctx.roundRect(px - ancho / 2, arriba, ancho, alto, 5 * e);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = tono(color, 1);
  ctx.beginPath();
  ctx.roundRect(px - ancho / 2, arriba + alto - 6 * e, ancho, 6 * e, [0, 0, 5 * e, 5 * e]);
  ctx.fill();
  ctx.stroke();

  // Ojos: parpadean un ratito cada 3,4 segundos.
  const parpadeo = !pocoMovimiento.matches && ahora % 3400 < 130;
  for (const lado of [-1, 1]) {
    const ox = px + lado * 6 * e, oy = arriba + 8 * e;
    ctx.fillStyle = TINTA;
    ctx.beginPath();
    if (terminada()) {                         // contenta: ojos en arco
      ctx.lineWidth = 1.8 * e;
      ctx.arc(ox, oy + e, 3 * e, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.ellipse(ox + mirada[0] * 2 * e, oy + mirada[1] * 1.6 * e, 2.6 * e, (parpadeo ? 0.4 : 3.2) * e, 0, 0, 7);
      ctx.fill();
    }
  }
  return [px, arriba];
}

/** El marco de arriba, el rollo y el filamento que baja hasta el cabezal. */
function dibujarMarco(ctx, [cx, cy], color) {
  const e = camara.escala;
  const { atras, adelante } = columnas();
  ctx.globalAlpha = 0.25;                      // lo de adelante, transparente para no tapar la pieza
  linea(ctx, camara(...adelante, 0), camara(...adelante, ALTO_MARCO), 4 * e, colorMarco);
  travesanos(ctx, adelante, atras.slice(1));
  ctx.globalAlpha = 1;

  // El rollo va fijo en la esquina de la imagen y rueda mientras se imprime.
  const rx = lienzo.ancho / 2 + 66 * e, ry = 25 * e, R = 19 * e;
  ctx.lineWidth = 1.8 * e;
  ctx.strokeStyle = tono(color, 1);
  ctx.beginPath();
  ctx.moveTo(rx - R * 0.8, ry);
  ctx.bezierCurveTo(rx - 60 * e, ry - 26 * e, cx, cy - 46 * e, cx, cy);
  ctx.stroke();

  const disco = (radio, relleno) => {
    ctx.fillStyle = relleno;
    ctx.beginPath();
    ctx.arc(rx, ry, radio, 0, 7);
    ctx.fill();
    ctx.lineWidth = 1.4 * e;
    ctx.strokeStyle = TINTA;
    ctx.stroke();
  };
  disco(R, PAPEL);
  disco(R * 0.84, tono(color, 1));
  ctx.strokeStyle = tono(color, 0.75);
  for (const k of [0.72, 0.6, 0.48]) {
    ctx.beginPath();
    ctx.arc(rx, ry, R * k, 0, 7);
    ctx.stroke();
  }
  disco(R * 0.36, PAPEL);
  for (let i = 0; i < 3; i++) {
    const a = progreso * 0.25 + (i * Math.PI * 2) / 3;
    linea(ctx, [rx, ry], [rx + Math.cos(a) * R * 0.34, ry + Math.sin(a) * R * 0.34], 1.6 * e, TINTA);
  }
}

function dibujar(ahora = 0) {
  if (!lienzo || !lienzo.ancho) return;
  const { ctx, ancho, alto, densidad } = lienzo;
  const color = aRGB(colorCSS("acento"));
  colorMarco = colorCSS("marco");
  actualizarCamara();

  // 1. Poner al día el canvas de capas terminadas.
  const listas = Math.min(Math.floor(progreso), capas.length);
  const ctxHechas = hechas.getContext("2d");
  if (dibujadas === 0 || dibujadas > listas) {
    ctxHechas.setTransform(1, 0, 0, 1, 0, 0);
    ctxHechas.clearRect(0, 0, hechas.width, hechas.height);
    ctxHechas.setTransform(densidad, 0, 0, densidad, 0, 0);
    dibujadas = 0;
  }
  for (; dibujadas < listas; dibujadas++) {
    dibujarCapa(ctxHechas, capas[dibujadas], forma.capa, dibujadas, color, camara);
  }

  // 2. Armar la escena de atrás hacia adelante.
  ctx.clearRect(0, 0, ancho, alto);
  dibujarCama(ctx);
  ctx.drawImage(hechas, 0, 0, ancho, alto);
  const punta = terminada()
    ? [0, 0, Math.min(forma.alto + 16, 94)]
    : dibujarCapaEnCurso(ctx, capas[listas], progreso - listas, color);
  dibujarMarco(ctx, dibujarCabezal(ctx, punta, color, ahora), color);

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

/** Un cuadro de animación. Se vuelve a pedir solo mientras haya algo para mover. */
function animar(ahora) {
  cuadro = 0;
  // Tiempo desde el cuadro anterior, con tope: si la pestaña estuvo dormida no pega un salto.
  const dt = Math.min((ahora - ultimo) / 1000, 0.05);
  ultimo = ahora;

  if (!pausada && !terminada()) {
    progreso = Math.min(capas.length, progreso + (dt * velocidad * capas.length) / SEGUNDOS_POR_PIEZA);
    if (terminada()) festejar();
    escribirEstado();
  }
  if (vueltaFinal > 0) {
    const paso = Math.min(vueltaFinal, dt * 1.6);
    vueltaFinal -= paso;
    giro += paso;
    dibujadas = 0;
  }
  hilitos = hilitos.filter((h) => h.y < lienzo.alto + 20);
  for (const h of hilitos) {
    h.vy += 700 * dt;
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.a += h.va * dt;
  }
  dibujar(ahora);
  seguir();
}

function seguir() {
  const hayMovimiento = (!pausada && !terminada()) || vueltaFinal > 0 || hilitos.length > 0;
  if (visible && hayMovimiento && !cuadro) {
    if (!ultimo || performance.now() - ultimo > 200) ultimo = performance.now();
    cuadro = requestAnimationFrame(animar);
  }
}

/** Repinta una vez aunque esté quieta (después de girar o cambiar el color). */
function repintar() {
  dibujadas = 0;
  if (!cuadro) dibujar(performance.now());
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
  dibujadas = 0;
  vueltaFinal = 0;
  hilitos = [];
  pausada = false;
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

function escucharGiro() {
  let anterior = null;
  canvas.addEventListener("pointerdown", (event) => {
    anterior = event.clientX;
    vueltaFinal = 0;
    canvas.setPointerCapture(event.pointerId); // seguimos el arrastre aunque salga del dibujo
  });
  canvas.addEventListener("pointermove", (event) => {
    if (anterior === null) return;
    giro -= (event.clientX - anterior) * 0.011;
    anterior = event.clientX;
    repintar();
  });
  for (const fin of ["pointerup", "pointercancel"]) {
    canvas.addEventListener(fin, () => { anterior = null; });
  }
  canvas.addEventListener("keydown", (event) => {
    const sentido = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
    if (!sentido) return;
    event.preventDefault();
    giro += sentido * 0.2;
    repintar();
  });
  // Los ojos siguen al mouse por toda la página.
  window.addEventListener("pointermove", (event) => {
    if (!visible) return;
    const caja = canvas.getBoundingClientRect();
    const dx = event.clientX - (caja.left + caja.width / 2);
    const dy = event.clientY - (caja.top + caja.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    mirada = [dx / d, dy / d];
  }, { passive: true });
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
    velocidad = velocidad === 1 ? 4 : 1;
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
