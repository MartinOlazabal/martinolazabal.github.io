/**
 * catalogo.js — los cambios sobre data/modelos.json.
 *
 * Son funciones "puras": reciben datos y devuelven datos, sin red. Por eso son
 * fáciles de probar (ver pruebas/). Acá se valida TODO lo que manda el navegador:
 * lo que valida la página es comodidad, lo que valida el servidor es seguridad.
 */

export const MAX_FOTOS = 12;

/** Un error que se le puede mostrar a la persona tal cual. */
export class ErrorDePedido extends Error {
  constructor(mensaje, codigo = 400) {
    super(mensaje);
    this.codigo = codigo;
  }
}

/** "Tarro con rosca pequeño" -> "tarro-con-rosca-pequeno" (igual que a_slug en procesar_fotos.py). */
export function aSlug(texto) {
  return texto.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function campo(valor, nombre, maximo, obligatorio) {
  if (valor === undefined || valor === null) valor = "";
  if (typeof valor !== "string") throw new ErrorDePedido(`${nombre}: tiene que ser texto.`);
  const limpio = valor.replace(/\r\n/g, "\n").trim();
  if (obligatorio && !limpio) throw new ErrorDePedido(`Falta completar: ${nombre}.`);
  if (limpio.length > maximo) throw new ErrorDePedido(`${nombre}: hasta ${maximo} caracteres.`);
  return limpio;
}

/** Revisa el pedido de publicación y devuelve una copia con SOLO los campos esperados. */
export function validarPedido(cuerpo) {
  const { pieza, nueva, fotos, portada = null } = cuerpo ?? {};

  if (!Array.isArray(fotos) || fotos.length < 1 || fotos.length > MAX_FOTOS) {
    throw new ErrorDePedido(`Elegí entre 1 y ${MAX_FOTOS} fotos.`);
  }
  const esSha = (s) => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
  if (!fotos.every((f) => esSha(f?.grande) && esSha(f?.chica))) {
    throw new ErrorDePedido("Hay una foto que no se subió bien. Probá de nuevo.");
  }
  if (portada !== null && !(Number.isInteger(portada) && portada >= 0 && portada < fotos.length)) {
    throw new ErrorDePedido("La portada elegida no existe.");
  }

  const pedido = { fotos: fotos.map(({ grande, chica }) => ({ grande, chica })), portada };
  if (nueva) {
    pedido.nueva = {
      nombre: campo(nueva.nombre, "Nombre", 80, true),
      categoria: campo(nueva.categoria, "Categoría", 40, true),
      resumen: campo(nueva.resumen, "Resumen", 140, true),
      descripcion: campo(nueva.descripcion, "Descripción", 2000, false),
    };
    if (!aSlug(pedido.nueva.nombre)) throw new ErrorDePedido("El nombre necesita alguna letra o número.");
  } else {
    pedido.pieza = campo(pieza, "Pieza", 100, true);
  }
  return pedido;
}

/**
 * Agrega las fotos al catálogo.
 * @param {object} catalogo  el contenido de modelos.json
 * @param {object} pedido    lo que devolvió validarPedido
 * @param {string[]} nombres un nombre por foto, en el mismo orden
 * @returns {{catalogo: object, modelo: object}} una copia nueva; el original no se toca
 */
export function agregarFotos(catalogo, pedido, nombres) {
  const copia = structuredClone(catalogo);
  let modelo;

  if (pedido.nueva) {
    const id = aSlug(pedido.nueva.nombre);
    if (copia.modelos.some((m) => m.id === id)) {
      throw new ErrorDePedido("Ya hay una pieza con ese nombre. Elegila de la lista o usá otro.", 409);
    }
    const { nombre, categoria, resumen, descripcion } = pedido.nueva;
    // Los mismos campos y el mismo orden que modelo_nuevo() en procesar_fotos.py.
    modelo = {
      id, carpeta: nombre, nombre, categoria, resumen, descripcion: descripcion || resumen,
      destacado: null,
      ficha: { material: null, herramienta: null, tiempoImpresion: null, medidas: null },
      fotos: [], fotosExcluidas: [], ocultar: {}, video: null,
    };
    copia.modelos.push(modelo);
  } else {
    modelo = copia.modelos.find((m) => m.id === pedido.pieza);
    if (!modelo) throw new ErrorDePedido("Esa pieza ya no está en el catálogo.", 404);
  }

  modelo.fotos.push(...nombres);
  if (pedido.portada !== null) {
    // La primera foto de la lista es la portada.
    const elegida = nombres[pedido.portada];
    modelo.fotos = [elegida, ...modelo.fotos.filter((f) => f !== elegida)];
  }
  return { catalogo: copia, modelo };
}
