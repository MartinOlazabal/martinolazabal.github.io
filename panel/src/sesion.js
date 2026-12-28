/**
 * sesion.js — las cookies del panel, cifradas.
 *
 * El navegador guarda la sesión pero no la puede leer ni modificar:
 *   - va cifrada con AES-GCM, que además detecta cualquier cambio;
 *   - es HttpOnly: el JavaScript de la página no la ve;
 *   - el prefijo __Host- obliga a que sea Secure y solo de este dominio.
 *
 * Así no hace falta una base de datos de sesiones. Es el esquema que recomienda
 * el RFC 10017 (OAuth para aplicaciones de navegador), sección 6.1.
 */

const texto = new TextEncoder();

export const COOKIE_SESION = "__Host-sesion";    // quién sos, mientras usás el panel
export const COOKIE_INGRESO = "__Host-ingreso";  // solo durante el ida y vuelta a GitHub

const aBase64Url = (bytes) => Buffer.from(bytes).toString("base64url");
const deBase64Url = (cadena) => new Uint8Array(Buffer.from(cadena, "base64url"));

/** Un valor al azar imposible de adivinar (256 bits). */
export function azar() {
  return aBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** SHA-256 en base64url: lo que pide PKCE. */
export async function sha256(cadena) {
  return aBase64Url(await crypto.subtle.digest("SHA-256", texto.encode(cadena)));
}

/**
 * La clave de cifrado se deriva (HKDF) del client secret de la GitHub App: así hay
 * un solo secreto para cuidar. Si lo cambiás, todas las sesiones dejan de valer.
 */
async function clave(secreto) {
  const base = await crypto.subtle.importKey("raw", texto.encode(secreto), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: texto.encode("panel-hmobprods/cookies/v1") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

/** Cifra `datos` y devuelve el encabezado Set-Cookie completo. */
export async function crearCookie(nombre, datos, segundos, secreto, sameSite) {
  const iv = crypto.getRandomValues(new Uint8Array(12));   // distinto en cada cifrado
  const contenido = texto.encode(JSON.stringify({ ...datos, vence: Date.now() + segundos * 1000 }));
  // additionalData ata el cifrado al nombre: una cookie no sirve en el lugar de la otra.
  const cifrado = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: texto.encode(nombre) }, await clave(secreto), contenido);
  return `${nombre}=${aBase64Url(iv)}.${aBase64Url(cifrado)}; Path=/; Max-Age=${segundos}; Secure; HttpOnly; SameSite=${sameSite}`;
}

export function borrarCookie(nombre) {
  return `${nombre}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict`;
}

/** Lee y descifra una cookie. Devuelve null si falta, venció o alguien la tocó. */
export async function leerCookie(pedido, nombre, secreto) {
  const par = (pedido.headers.get("Cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${nombre}=`));
  if (!par) return null;
  try {
    const [iv, cifrado] = par.slice(nombre.length + 1).split(".").map(deBase64Url);
    const claro = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: texto.encode(nombre) }, await clave(secreto), cifrado);
    const datos = JSON.parse(new TextDecoder().decode(claro));
    // El vencimiento se controla acá: el Max-Age solo es un pedido al navegador.
    return datos.vence > Date.now() ? datos : null;
  } catch {
    return null;
  }
}
