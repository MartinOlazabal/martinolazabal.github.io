/**
 * main.js — el punto de entrada. index.html carga SOLO este archivo; el
 * resto de los módulos entran por los `import`.
 *
 * Qué hace, en orden:
 *   1. Pide los datos (catálogo de piezas y configuración del sitio).
 *   2. Dibuja la galería y los filtros.
 *   3. Prepara la vista de detalle.
 *   4. Completa los números de la portada y los datos de contacto.
 *   5. Enciende lo interactivo: impresora, proceso, malla y efectos.
 *
 * Mapa de módulos:
 *   main.js ──> datos.js     (de dónde salen los datos)
 *           ├─> galeria.js   (tarjetas y filtros)
 *           ├─> detalle.js   (ventana de detalle + URL)
 *           ├─> filamento.js (el color de toda la página)
 *           ├─> tema.js      (tema claro y tema oscuro)
 *           ├─> impresora.js (la impresora de la portada)
 *           ├─> proceso.js   (los dibujos de "Cómo trabajo")
 *           ├─> malla.js     (los hexágonos de Contacto)
 *           └─> efectos.js   (scroll y mouse)
 *   impresora.js usa accesorios.js (las herramientas de la mesa).
 *   formas.js usa recorrido.js (el camino de la boquilla).
 *   impresora.js y proceso.js usan formas.js (las piezas) y dibujo3d.js (cómo se dibujan).
 */

import { cargarModelos, cargarSitio } from "./datos.js";
import { mostrarGaleria, iniciarFiltros } from "./galeria.js";
import { iniciarDetalle } from "./detalle.js";
import { recuperarFilamento } from "./filamento.js";
import { iniciarTema } from "./tema.js";
import { iniciarImpresora } from "./impresora.js";
import { iniciarProceso } from "./proceso.js";
import { iniciarMalla } from "./malla.js";
import { iniciarEfectos } from "./efectos.js";

async function iniciar() {
  try {
    // Promise.all lanza los dos pedidos EN PARALELO y espera a que terminen ambos.
    // Es más rápido que hacer uno y después el otro.
    const [modelos, sitio] = await Promise.all([cargarModelos(), cargarSitio()]);

    mostrarGaleria(modelos);
    iniciarFiltros(modelos);
    iniciarDetalle(modelos);
    completarDatos(modelos);
    completarContacto(sitio);
    iniciarEfectos();
  } catch (error) {
    // Si algo falla (por ejemplo, abriste index.html con doble clic en vez de
    // usar un servidor), lo mostramos en la página y en la consola (F12).
    console.error(error);
    document.querySelector(".galeria").textContent =
      "No se pudieron cargar las piezas. Si estás abriendo el archivo directamente, " +
      "levantá un servidor local (ver README).";
  }
}

/** Rellena los elementos con data-dato="..." usando números calculados del catálogo. */
function completarDatos(modelos) {
  // .reduce() recorre la lista acumulando un resultado: acá, la suma de fotos.
  const totalFotos = modelos.reduce((suma, m) => suma + m.fotos.length, 0);
  const totalVideos = modelos.filter((m) => m.video).length;

  const valores = {
    piezas: modelos.length,
    fotos: totalFotos,
    videos: totalVideos,
    anio: new Date().getFullYear(),
  };

  document.querySelectorAll("[data-dato]").forEach((elemento) => {
    const valor = valores[elemento.dataset.dato];
    if (valor !== undefined) elemento.textContent = valor;
  });
}

/** Crea los botones de contacto que estén completos en data/sitio.json. */
function completarContacto(sitio) {
  const { email, instagram, whatsapp } = sitio.contacto ?? {};

  // Cada opción: [texto del botón, URL, ¿se completó?]
  const opciones = [
    ["Escribime un mail", `mailto:${email}`, email],
    ["WhatsApp", `https://wa.me/${String(whatsapp).replace(/\D/g, "")}`, whatsapp],
    ["Instagram", `https://instagram.com/${String(instagram).replace(/^@/, "")}`, instagram],
  ];

  const botones = opciones
    .filter(([, , dato]) => dato)                  // solo las que tienen dato
    .map(([texto, url], i) => {
      const a = document.createElement("a");
      a.className = i === 0 ? "boton" : "boton boton--claro";
      a.href = url;
      a.textContent = texto;
      if (url.startsWith("http")) {
        a.target = "_blank";                       // abre en otra pestaña...
        a.rel = "noopener";                        // ...sin darle acceso a esta página
      }
      return a;
    });

  // La dirección también va escrita: en compus sin programa de mail, el botón
  // no abre nada, pero el texto siempre se puede copiar.
  if (email) {
    const direccion = document.createElement("p");
    direccion.className = "contacto__mail";
    direccion.textContent = email;
    botones.push(direccion);
  }

  if (botones.length === 0) {
    console.warn("Completá tus datos de contacto en data/sitio.json");
  }
  document.querySelector(".contacto__enlaces").replaceChildren(...botones);

  // Link al código en GitHub (en "Sobre mí"), si está configurado.
  if (sitio.repositorio) {
    const aviso = document.querySelector("[data-repositorio]");
    aviso.querySelector("a").href = sitio.repositorio;
    aviso.hidden = false;
  }
}

// Los dibujos no dependen de los datos: arrancan ya. proceso.js va antes que
// impresora.js porque escucha el evento "forma" que esta dispara al empezar.
recuperarFilamento();
iniciarTema();
iniciarProceso();
iniciarImpresora();
iniciarMalla();

iniciar();
