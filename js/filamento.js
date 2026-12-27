/**
 * filamento.js — el color de toda la página, como si cambiaras el rollo.
 *
 * Cada filamento es un grupo de colores. Al elegir uno, escribimos esos
 * colores en las variables CSS (--acento, --vivo...) y TODO lo que las usa
 * cambia solo: botones, bandas, etiquetas y la pieza de la impresora.
 *
 * Los colores salen de piezas reales del catálogo.
 */

export const FILAMENTOS = {
  //           color principal    para texto chico      texto encima        color de fondo que lo acompaña
  rojo:     { nombre: "Rojo",     acento: "#e2461d", oscuro: "#b8320f", titular: "#e2461d", encima: "#ffffff", vivo: "#ffcf3a", sobreVivo: "#17191e" },
  azul:     { nombre: "Azul",     acento: "#1f5fe0", oscuro: "#1a4cb4", titular: "#1f5fe0", encima: "#ffffff", vivo: "#8fe3c4", sobreVivo: "#17191e" },
  amarillo: { nombre: "Amarillo", acento: "#f9b915", oscuro: "#7d5200", titular: "#d98e00", encima: "#17191e", vivo: "#2350c9", sobreVivo: "#ffffff" },
  verde:    { nombre: "Verde",    acento: "#0f8f4f", oscuro: "#0a6b3a", titular: "#0f8f4f", encima: "#ffffff", vivo: "#ffc2d4", sobreVivo: "#17191e" },
  menta:    { nombre: "Menta",    acento: "#7fe0b5", oscuro: "#0b6b4a", titular: "#23a877", encima: "#17191e", vivo: "#e2461d", sobreVivo: "#ffffff" },
};

const CLAVE = "filamento";   // nombre con el que se guarda en el navegador
let actual = "rojo";

/** Escribe los colores de un filamento en un elemento (la página entera o una sola tarjeta). */
export function pintar(elemento, id) {
  const f = FILAMENTOS[id];
  if (!f) return;            // pieza sin filamento asignado: usa el color de la página
  elemento.style.setProperty("--acento", f.acento);
  elemento.style.setProperty("--acento-oscuro", f.oscuro);
  elemento.style.setProperty("--acento-titular", f.titular);
  elemento.style.setProperty("--sobre-acento", f.encima);
  elemento.style.setProperty("--vivo", f.vivo);
  elemento.style.setProperty("--sobre-vivo", f.sobreVivo);
}

export function filamentoActual() {
  return { id: actual, ...FILAMENTOS[actual] };
}

/** Cambia el color de toda la página y avisa a quien esté escuchando. */
export function elegirFilamento(id) {
  if (!FILAMENTOS[id]) return;
  actual = id;
  pintar(document.documentElement, id);
  // localStorage guarda la elección para la próxima visita. En modo privado
  // puede fallar, y no importa: por eso el try/catch vacío.
  try { localStorage.setItem(CLAVE, id); } catch { /* sin memoria, no pasa nada */ }

  // Un evento propio: los dibujos lo escuchan para repintarse. Así este módulo
  // no necesita saber que existen.
  document.dispatchEvent(new CustomEvent("filamento", { detail: filamentoActual() }));
}

/** Recupera el color de la última visita, si había. */
export function recuperarFilamento() {
  let guardado = null;
  try { guardado = localStorage.getItem(CLAVE); } catch { /* idem */ }
  elegirFilamento(FILAMENTOS[guardado] ? guardado : "rojo");
}
