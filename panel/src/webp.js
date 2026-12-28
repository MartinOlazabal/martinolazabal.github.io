/**
 * webp.js — revisa que lo que llegó sea de verdad una foto WebP sin metadatos.
 *
 * No alcanza con mirar el nombre o el Content-Type: los escribe quien manda el
 * archivo. Un WebP es una caja RIFF: "RIFF" + tamaño + "WEBP" y después bloques,
 * cada uno con un nombre de 4 letras, su tamaño y sus datos.
 */

// Imagen, transparencia y perfil de color. EXIF y XMP quedan afuera a propósito:
// ahí el celular guarda la ubicación donde sacaste la foto.
const BLOQUES_PERMITIDOS = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"]);

export function esWebpLimpio(bytes) {
  if (bytes.length < 20) return false;
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nombre = (i) => String.fromCharCode(...bytes.subarray(i, i + 4));
  if (nombre(0) !== "RIFF" || nombre(8) !== "WEBP") return false;
  if (vista.getUint32(4, true) + 8 !== bytes.length) return false;

  let i = 12;
  let tieneImagen = false;
  while (i < bytes.length) {
    if (i + 8 > bytes.length || !BLOQUES_PERMITIDOS.has(nombre(i))) return false;
    if (nombre(i) === "VP8 " || nombre(i) === "VP8L") tieneImagen = true;
    const largo = vista.getUint32(i + 4, true);
    i += 8 + largo + (largo % 2);   // los bloques impares llevan un byte de relleno
  }
  return tieneImagen && i === bytes.length;
}
