/**
 * filamento.js — el color de toda la página, como si cambiaras el rollo.
 *
 * Los colores NO están acá: están en css/estilos.css (sección 14), en dos
 * versiones, una para el tema claro y otra para el oscuro. Este archivo solo
 * marca QUÉ filamento usa cada elemento con el atributo data-filamento:
 *
 *     <html data-filamento="azul">   ->   el CSS define --acento, --vivo, etc.
 *
 * Los nombres salen de los colores de piezas reales del catálogo.
 */

export const FILAMENTOS = {
  rojo: "Rojo",
  azul: "Azul",
  amarillo: "Amarillo",
  verde: "Verde",
  menta: "Menta",
};

const CLAVE = "filamento";   // nombre con el que se guarda en el navegador
let actual = "rojo";

/** Le pone un filamento a un elemento. Sin filamento, usa el color de la página. */
export function pintar(elemento, id) {
  if (FILAMENTOS[id]) elemento.dataset.filamento = id;
  else delete elemento.dataset.filamento;
}

export const filamentoActual = () => actual;

/**
 * Lee un color del CSS. Un <canvas> no entiende de variables CSS, así que los
 * dibujos piden acá el valor que corresponde al filamento y al tema de ahora.
 *     colorCSS("acento") -> "#b5583f"
 */
export function colorCSS(nombre, elemento = document.documentElement) {
  return getComputedStyle(elemento).getPropertyValue(`--${nombre}`).trim();
}

/** Avisa que cambiaron los colores: los dibujos lo escuchan y se repintan. */
export function avisarColores() {
  document.dispatchEvent(new CustomEvent("colores"));
}

/** Cambia el color de toda la página. */
export function elegirFilamento(id) {
  if (!FILAMENTOS[id]) return;
  actual = id;
  pintar(document.documentElement, id);
  // localStorage guarda la elección para la próxima visita. En modo privado
  // puede fallar, y no importa: por eso el catch vacío.
  try { localStorage.setItem(CLAVE, id); } catch { /* sin memoria, no pasa nada */ }
  avisarColores();
}

/** Recupera el color de la última visita, si había. */
export function recuperarFilamento() {
  let guardado = null;
  try { guardado = localStorage.getItem(CLAVE); } catch { /* idem */ }
  elegirFilamento(FILAMENTOS[guardado] ? guardado : "rojo");
}
