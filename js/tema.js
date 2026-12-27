/**
 * tema.js — tema claro y tema oscuro.
 *
 * El tema es un atributo en <html>: data-tema="claro" o data-tema="oscuro".
 * El CSS hace el resto (sección 14 de estilos.css).
 *
 * La primera vez usamos el que tenga elegido el sistema. Si la persona toca el
 * botón, guardamos su elección y manda esa. El atributo inicial lo pone un
 * script cortito en el <head> de index.html, ANTES de que se dibuje la página:
 * si lo hiciéramos acá, se vería un destello blanco al entrar.
 */

import { avisarColores } from "./filamento.js";

const CLAVE = "tema";
const raiz = document.documentElement;
const boton = document.querySelector(".tema");
const sistemaOscuro = window.matchMedia("(prefers-color-scheme: dark)");

function aplicar(tema) {
  raiz.dataset.tema = tema;
  // El botón dice a qué tema vas a pasar, no en cuál estás.
  boton.querySelector(".tema__texto").textContent = tema === "oscuro" ? "Tema claro" : "Tema oscuro";
  avisarColores();
}

export function iniciarTema() {
  aplicar(raiz.dataset.tema === "oscuro" ? "oscuro" : "claro");

  boton.addEventListener("click", () => {
    const nuevo = raiz.dataset.tema === "oscuro" ? "claro" : "oscuro";
    try { localStorage.setItem(CLAVE, nuevo); } catch { /* sin memoria, no pasa nada */ }
    aplicar(nuevo);
  });

  // Si el sistema cambia solo (por ejemplo, de noche) y la persona no eligió, lo seguimos.
  sistemaOscuro.addEventListener("change", (event) => {
    let elegido = null;
    try { elegido = localStorage.getItem(CLAVE); } catch { /* idem */ }
    if (!elegido) aplicar(event.matches ? "oscuro" : "claro");
  });
}
