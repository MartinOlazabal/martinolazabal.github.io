/**
 * fotos.js — prepara cada foto en tu dispositivo, antes de subirla.
 *
 * Hace lo mismo que scripts/procesar_fotos.py: dos tamaños en WebP (1600 y 640 px de
 * lado mayor). Al volver a dibujar la foto en un <canvas> solo quedan los píxeles: los
 * datos ocultos del celular, como la ubicación, se pierden en el camino.
 */

const CALIDAD = 78;
const TAMANIOS = { grande: 1600, chica: 640 };

/** Achica una imagen y la devuelve dibujada en un canvas. Nunca la agranda. */
function achicar(imagen, lado) {
  const escala = Math.min(1, lado / Math.max(imagen.width, imagen.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(imagen.width * escala);
  canvas.height = Math.round(imagen.height * escala);
  const lapiz = canvas.getContext("2d");
  lapiz.imageSmoothingQuality = "high";
  lapiz.drawImage(imagen, 0, 0, canvas.width, canvas.height);
  return canvas;
}

let codificador = null;   // se carga una sola vez, y solo si hace falta

/** Para los navegadores que no saben crear WebP: libwebp en WebAssembly (carpeta webp/). */
async function codificarConWasm(canvas) {
  codificador ??= import("./webp/webp_enc.js").then((modulo) => modulo.default({ noInitialRun: true }));
  const libwebp = await codificador;
  const { data, width, height } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  // libwebp pide TODAS las opciones. Salvo quality, son sus valores de fábrica.
  const bytes = libwebp.encode(data, width, height, {
    quality: CALIDAD, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50,
    filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4,
    pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0,
    alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0,
    image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100,
    use_delta_palette: 0, use_sharp_yuv: 0,
  });
  if (!bytes) throw new Error("No se pudo comprimir la foto");
  return new Blob([bytes], { type: "image/webp" });
}

async function aWebp(canvas) {
  const blob = await new Promise((listo) => canvas.toBlob(listo, "image/webp", CALIDAD / 100));
  // Safari no avisa que no puede: devuelve un PNG. Por eso miramos qué tipo salió.
  return blob?.type === "image/webp" ? blob : codificarConWasm(canvas);
}

/** Archivo original -> { grande, chica }, dos Blob en WebP. */
export async function prepararFoto(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const imagen = new Image();
    imagen.src = url;
    await imagen.decode();   // falla si el navegador no entiende el formato
    // drawImage ya respeta la orientación con la que se sacó la foto.
    const grande = await aWebp(achicar(imagen, TAMANIOS.grande));
    const chica = await aWebp(achicar(imagen, TAMANIOS.chica));
    return { grande, chica };
  } finally {
    URL.revokeObjectURL(url);
  }
}
