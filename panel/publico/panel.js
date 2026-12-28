/**
 * panel.js — lo que pasa en la pantalla del panel.
 *
 * Este código NO decide quién puede subir: solo muestra. Si alguien lo modifica
 * desde su navegador, el servidor igual le va a contestar que no.
 */

import { prepararFoto } from "./fotos.js";

const MAX_FOTOS = 12;
const NUEVA = "__nueva__";
const AVISOS = {
  "sin-permiso": "Esa cuenta de GitHub no es la administradora de la página.",
  "ingreso-fallido": "No se pudo completar el ingreso. Probá de nuevo.",
};

const $ = (id) => document.getElementById(id);
const formulario = $("formulario");

let sitio = "";
let modelos = [];
let fotos = [];        // [{ grande, chica, url, elemento, subida }]
let ocupado = false;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function mostrar(pantalla) {
  document.querySelectorAll("[data-pantalla]").forEach((e) => { e.hidden = e.dataset.pantalla !== pantalla; });
}

function avisar(mensaje) {
  $("aviso").textContent = mensaje ?? "";
  $("aviso").hidden = !mensaje;
  if (mensaje) $("aviso").scrollIntoView({ block: "center" });
}

/** Pedido al servidor del panel. La cookie de sesión la agrega sola el navegador. */
async function api(ruta, cuerpo) {
  const opciones = cuerpo === undefined ? {} : {
    method: "POST",
    headers: { "X-Panel": "1", "Content-Type": cuerpo instanceof Blob ? cuerpo.type : "application/json" },
    body: cuerpo instanceof Blob ? cuerpo : JSON.stringify(cuerpo),
  };
  let respuesta;
  try {
    respuesta = await fetch(`/api/${ruta}`, opciones);
  } catch {
    throw new Error("No hay conexión. Tus fotos siguen acá: probá de nuevo.");
  }
  const datos = await respuesta.json().catch(() => ({}));
  if (respuesta.status === 401) {
    $("sesion").hidden = true;
    mostrar("ingresar");
  }
  if (!respuesta.ok) throw new Error(datos.error ?? "Algo falló. Probá de nuevo.");
  return datos;
}

// ---------------------------------------------------------------------------
// Pieza
// ---------------------------------------------------------------------------

function llenarPiezas() {
  const opciones = modelos.map((m) => new Option(m.nombre, m.id));
  $("pieza").replaceChildren(new Option("Elegí una…", ""), ...opciones, new Option("+ Una pieza nueva", NUEVA));
  const categorias = [...new Set(modelos.map((m) => m.categoria))];
  $("categorias").replaceChildren(...categorias.map((c) => new Option(c)));
}

function actualizar() {
  const esNueva = $("pieza").value === NUEVA;
  $("nueva").hidden = !esNueva;
  for (const id of ["nombre", "categoria", "resumen"]) $(id).required = esNueva;

  // Una pieza nueva no tiene portada anterior: si no elegiste, va la primera foto.
  $("opcion-portada").hidden = esNueva || fotos.length === 0;
  const elegida = formulario.querySelector('[name="portada"]:checked');
  if (esNueva && fotos.length && (!elegida || elegida.value === "")) {
    fotos[0].elemento.querySelector("input").checked = true;
  } else if (!elegida) {
    $("opcion-portada").querySelector("input").checked = true;
  }

  $("publicar").disabled = ocupado || !$("pieza").value || fotos.length === 0;
}

// ---------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------

function agregarALaLista({ grande, chica }) {
  const elemento = $("plantilla-foto").content.cloneNode(true).firstElementChild;
  const foto = { grande, chica, url: URL.createObjectURL(chica), elemento, subida: null };
  elemento.querySelector("img").src = foto.url;
  elemento.querySelector("img").alt = `Foto ${fotos.length + 1}`;
  elemento.querySelector("input").value = "nueva";
  elemento.querySelector("button").addEventListener("click", () => {
    if (ocupado) return;
    fotos = fotos.filter((f) => f !== foto);
    URL.revokeObjectURL(foto.url);
    elemento.remove();
    actualizar();
  });
  fotos.push(foto);
  $("fotos").append(elemento);
}

async function recibirArchivos(archivos) {
  if (ocupado) return;
  const lista = [...archivos];
  if (!lista.length) return;
  const lugar = MAX_FOTOS - fotos.length;
  const problemas = lista.length > lugar ? [`Entran hasta ${MAX_FOTOS} fotos por vez: las que sobran quedaron afuera.`] : [];

  ocupar(true);
  avisar(null);
  // De a una: decodificar varias fotos de celular a la vez puede agotar la memoria.
  const elegidas = lista.slice(0, lugar);
  for (const [i, archivo] of elegidas.entries()) {
    contar(`Preparando foto ${i + 1} de ${elegidas.length}…`);
    try {
      agregarALaLista(await prepararFoto(archivo));
    } catch (error) {
      console.error(error);
      problemas.push(`No pude abrir "${archivo.name}". Si es HEIC, subila desde el iPhone o pasala a JPG.`);
    }
  }
  contar(null);
  ocupar(false);
  if (problemas.length) avisar(problemas.join(" "));
}

function contar(texto) {
  $("progreso").textContent = texto ?? "";
  $("progreso").hidden = !texto;
}

function ocupar(valor) {
  ocupado = valor;
  formulario.setAttribute("aria-busy", String(valor));
  formulario.querySelectorAll("fieldset").forEach((f) => { f.disabled = valor; });
  actualizar();
}

function vaciar() {
  fotos.forEach((f) => URL.revokeObjectURL(f.url));
  fotos = [];
  $("fotos").replaceChildren();
  formulario.reset();
  actualizar();
}

// ---------------------------------------------------------------------------
// Publicar
// ---------------------------------------------------------------------------

async function publicar() {
  // Todo esto se lee ANTES de bloquear el formulario.
  const portada = fotos.findIndex((f) => f.elemento.querySelector("input").checked);
  const pedido = { portada: portada === -1 ? null : portada };
  if ($("pieza").value === NUEVA) {
    pedido.nueva = {
      nombre: $("nombre").value, categoria: $("categoria").value,
      resumen: $("resumen").value, descripcion: $("descripcion").value,
    };
  } else {
    pedido.pieza = $("pieza").value;
  }

  ocupar(true);
  avisar(null);
  try {
    for (const [i, foto] of fotos.entries()) {
      contar(`Subiendo foto ${i + 1} de ${fotos.length}…`);
      // Si un intento anterior se cortó, las que ya subieron no se repiten.
      foto.subida ??= {
        grande: (await api("fotos", foto.grande)).sha,
        chica: (await api("fotos", foto.chica)).sha,
      };
    }
    contar("Publicando…");
    pedido.fotos = fotos.map((f) => f.subida);
    const { pieza, nombre } = await api("publicar", pedido);

    $("listo-texto").textContent = `${fotos.length === 1 ? "Una foto nueva" : `${fotos.length} fotos nuevas`} en "${nombre}".`;
    $("ver-pieza").href = `${sitio}/#/pieza/${pieza}`;
    vaciar();
    mostrar("listo");
  } catch (error) {
    avisar(error.message);
  } finally {
    contar(null);
    ocupar(false);
  }
}

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------

/** El formulario de GitHub para crear la app, con todo completado y el permiso mínimo. */
function linkCrearApp() {
  const url = new URL("https://github.com/settings/apps/new");
  url.search = new URLSearchParams({
    name: "Panel HmobProds",
    description: "Login del panel para subir fotos a mi página.",
    url: "https://martinolazabal.github.io",
    "callback_urls[]": `${location.origin}/api/vuelta`,
    public: "false",
    webhook_active: "false",
    contents: "write",      // leer y escribir archivos: el único permiso que necesita
  });
  return url.href;
}

async function abrirPanel() {
  modelos = (await api("catalogo")).modelos;
  llenarPiezas();
  actualizar();
  mostrar("panel");
}

async function iniciar() {
  const aviso = AVISOS[new URLSearchParams(location.search).get("aviso")];
  if (location.search) history.replaceState(null, "", "/");
  avisar(aviso);

  try {
    const estado = await api("estado");
    if (!estado.configurado) {
      $("crear-app").href = linkCrearApp();
      return mostrar("configurar");
    }
    if (!estado.usuario) return mostrar("ingresar");
    sitio = estado.sitio;
    $("usuario").textContent = estado.usuario;
    $("sesion").hidden = false;
    await abrirPanel();
  } catch (error) {
    avisar(error.message);
  }
}

formulario.addEventListener("change", actualizar);
formulario.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!ocupado) publicar();
});

$("archivos").addEventListener("change", async (event) => {
  await recibirArchivos(event.target.files);
  event.target.value = "";       // así se puede volver a elegir la misma foto
});
$("soltar").addEventListener("dragover", (event) => {
  event.preventDefault();
  $("soltar").classList.add("soltar--encima");
});
$("soltar").addEventListener("dragleave", () => $("soltar").classList.remove("soltar--encima"));
$("soltar").addEventListener("drop", (event) => {
  event.preventDefault();
  $("soltar").classList.remove("soltar--encima");
  recibirArchivos(event.dataTransfer.files);
});

$("otra").addEventListener("click", () => abrirPanel().catch((error) => avisar(error.message)));
$("salir").addEventListener("click", async () => {
  try {
    await api("salir", {});
    vaciar();
    $("sesion").hidden = true;
    avisar(null);
    mostrar("ingresar");
  } catch (error) {
    avisar(error.message);
  }
});

// Si hay fotos sin publicar, el navegador pregunta antes de cerrar la pestaña.
window.addEventListener("beforeunload", (event) => { if (fotos.length) event.preventDefault(); });

iniciar();
