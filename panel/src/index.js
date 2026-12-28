/**
 * index.js — el servidor del panel (un "Worker" de Cloudflare).
 *
 *   GET  /api/estado     ¿está configurado? ¿hay alguien adentro?
 *   GET  /api/entrar     te manda a GitHub para que inicies sesión
 *   GET  /api/vuelta     GitHub te devuelve acá; se comprueba quién sos
 *   POST /api/salir      cierra la sesión y anula el token
 *   GET  /api/catalogo   las piezas, para elegir a cuál sumarle fotos   (admin)
 *   POST /api/fotos      recibe una foto .webp                          (admin)
 *   POST /api/publicar   hace el commit que actualiza la página         (admin)
 *
 * Por qué hace falta un servidor: la página de GitHub Pages es pública y todo su
 * código se puede leer. Un login ahí adentro se saltea con las herramientas del
 * navegador. Acá, en cambio, la comprobación corre donde nadie la puede tocar, y
 * el token de GitHub nunca llega al JavaScript de la página.
 */

import { COOKIE_INGRESO, COOKIE_SESION, azar, borrarCookie, crearCookie, leerCookie, sha256 } from "./sesion.js";
import { anularToken, canjearCodigo, leerCatalogo, publicar, quienEs, subirBlob } from "./github.js";
import { ErrorDePedido, agregarFotos, validarPedido } from "./catalogo.js";
import { esWebpLimpio } from "./webp.js";

const DIEZ_MINUTOS = 10 * 60;
const OCHO_HORAS = 8 * 60 * 60;      // lo mismo que dura el token de GitHub
const MAX_BYTES_FOTO = 3 * 1024 * 1024;
const MAX_BYTES_JSON = 32 * 1024;

// El sitio público y el resto no necesitan guardar ni incrustar nada de esto.
const SEGURIDAD = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
};

function responder(datos, codigo = 200, cookies = []) {
  const respuesta = Response.json(datos, { status: codigo, headers: SEGURIDAD });
  for (const cookie of cookies) respuesta.headers.append("Set-Cookie", cookie);
  return respuesta;
}

function redirigir(destino, cookies = []) {
  const respuesta = new Response(null, { status: 302, headers: { ...SEGURIDAD, Location: destino } });
  for (const cookie of cookies) respuesta.headers.append("Set-Cookie", cookie);
  return respuesta;
}

const configurado = (env) => Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);

/** La sesión, solo si es del administrador. Se comprueba en CADA pedido. */
async function sesionAdmin(pedido, env) {
  const sesion = await leerCookie(pedido, COOKIE_SESION, env.GITHUB_CLIENT_SECRET);
  return sesion && String(sesion.id) === env.ADMIN_ID ? sesion : null;
}

/**
 * Freno contra CSRF (que otra página use tu sesión sin que lo sepas). El navegador
 * completa Origin solo, y otra página no puede agregar X-Panel sin permiso nuestro.
 */
function exigirMismoOrigen(pedido, url) {
  if (pedido.headers.get("Origin") !== url.origin || pedido.headers.get("X-Panel") !== "1") {
    throw new ErrorDePedido("Pedido rechazado.", 403);
  }
}

/** Lee el cuerpo sin pasarse del máximo, aunque el pedido mienta en su tamaño. */
async function leerCuerpo(pedido, maximo) {
  const partes = [];
  let total = 0;
  for await (const parte of pedido.body ?? []) {
    total += parte.length;
    if (total > maximo) throw new ErrorDePedido("El archivo es demasiado grande.", 413);
    partes.push(parte);
  }
  return new Uint8Array(Buffer.concat(partes));
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

async function entrar(url, env) {
  // state: prueba que la vuelta corresponde a un ingreso que empezó en ESTE navegador.
  // PKCE:  aunque alguien robe el código de la vuelta, sin el verificador no le sirve.
  const estado = azar();
  const verificador = azar();
  const github = new URL("https://github.com/login/oauth/authorize");
  github.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: `${url.origin}/api/vuelta`,
    state: estado,
    code_challenge: await sha256(verificador),
    code_challenge_method: "S256",
    allow_signup: "false",
  });
  // Lax y no Strict: esta cookie tiene que viajar cuando GitHub te manda de vuelta.
  const cookie = await crearCookie(COOKIE_INGRESO, { estado, verificador }, DIEZ_MINUTOS, env.GITHUB_CLIENT_SECRET, "Lax");
  return redirigir(github.href, [cookie]);
}

async function vuelta(pedido, url, env) {
  const limpiar = borrarCookie(COOKIE_INGRESO);      // sirve una sola vez, salga bien o mal
  const fallar = (motivo) => redirigir(`/?aviso=${motivo}`, [limpiar]);

  const ingreso = await leerCookie(pedido, COOKIE_INGRESO, env.GITHUB_CLIENT_SECRET);
  const codigo = url.searchParams.get("code");
  if (!ingreso || !codigo || url.searchParams.get("state") !== ingreso.estado) return fallar("ingreso-fallido");

  const token = await canjearCodigo(env, {
    codigo, verificador: ingreso.verificador, vuelta: `${url.origin}/api/vuelta`,
  });
  if (!token) return fallar("ingreso-fallido");

  const usuario = await quienEs(token).catch(() => null);
  if (!usuario) return fallar("ingreso-fallido");
  if (String(usuario.id) !== env.ADMIN_ID) {
    await anularToken(env, token);
    return fallar("sin-permiso");
  }

  const datos = { id: usuario.id, login: usuario.login, nombre: usuario.name || usuario.login, token };
  const sesion = await crearCookie(COOKIE_SESION, datos, OCHO_HORAS, env.GITHUB_CLIENT_SECRET, "Strict");
  return redirigir("/", [limpiar, sesion]);
}

// ---------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------

async function recibirFoto(pedido, env, sesion) {
  const bytes = await leerCuerpo(pedido, MAX_BYTES_FOTO);
  if (!esWebpLimpio(bytes)) throw new ErrorDePedido("Ese archivo no es una foto WebP sin metadatos.", 415);
  return responder({ sha: await subirBlob(env, sesion.token, bytes) });
}

async function publicarFotos(pedido, env, sesion) {
  let cuerpo;
  try {
    cuerpo = JSON.parse(new TextDecoder().decode(await leerCuerpo(pedido, MAX_BYTES_JSON)));
  } catch (error) {
    if (error instanceof ErrorDePedido) throw error;
    throw new ErrorDePedido("El pedido llegó mal armado.");
  }
  const datos = validarPedido(cuerpo);

  // El nombre lo pone el servidor. "panel-" las distingue de las que procesa el script.
  const fecha = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const nombres = datos.fotos.map(() => `panel-${fecha}-${crypto.randomUUID().slice(0, 8)}`);

  let pieza;
  const commit = await publicar(env, sesion.token, sesion, (actual) => {
    const { catalogo, modelo } = agregarFotos(actual, datos, nombres);
    pieza = modelo;
    const archivos = datos.fotos.flatMap(({ grande, chica }, i) => [
      { ruta: `media/${modelo.id}/${nombres[i]}.webp`, sha: grande },
      { ruta: `media/${modelo.id}/${nombres[i]}-chica.webp`, sha: chica },
    ]);
    const cantidad = `${nombres.length} ${nombres.length === 1 ? "foto" : "fotos"}`;
    const mensaje = datos.nueva
      ? `Agrego pieza: ${modelo.nombre} (${cantidad})`
      : `Agrego ${cantidad} a ${modelo.nombre}`;
    return { catalogo, archivos, mensaje };
  });
  return responder({ commit, pieza: pieza.id, nombre: pieza.nombre });
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

async function atender(pedido, env) {
  const url = new URL(pedido.url);
  const ruta = `${pedido.method} ${url.pathname}`;

  if (!configurado(env)) {
    if (ruta === "GET /api/estado") return responder({ configurado: false });
    throw new ErrorDePedido("Falta configurar el panel.", 503);
  }

  if (ruta === "GET /api/entrar") return entrar(url, env);
  if (ruta === "GET /api/vuelta") return vuelta(pedido, url, env);

  const sesion = await sesionAdmin(pedido, env);
  if (ruta === "GET /api/estado") {
    return responder({ configurado: true, usuario: sesion?.nombre ?? null, sitio: env.SITIO });
  }

  if (pedido.method !== "GET") exigirMismoOrigen(pedido, url);
  if (ruta === "POST /api/salir") {
    if (sesion) await anularToken(env, sesion.token);
    return responder({}, 200, [borrarCookie(COOKIE_SESION)]);
  }

  // De acá para abajo, solo el administrador.
  if (!sesion) throw new ErrorDePedido("Tenés que entrar primero.", 401);
  if (ruta === "GET /api/catalogo") return responder(await leerCatalogo(env, sesion.token));
  if (ruta === "POST /api/fotos") return recibirFoto(pedido, env, sesion);
  if (ruta === "POST /api/publicar") return publicarFotos(pedido, env, sesion);
  throw new ErrorDePedido("No existe.", 404);
}

export default {
  async fetch(pedido, env) {
    try {
      return await atender(pedido, env);
    } catch (error) {
      if (error instanceof ErrorDePedido) {
        // Un 401 también borra la cookie: ya no sirve.
        return responder({ error: error.message }, error.codigo, error.codigo === 401 ? [borrarCookie(COOKIE_SESION)] : []);
      }
      // Lo inesperado se anota en el registro, pero no se le cuentan detalles a quien pregunta.
      console.error(error);
      return responder({ error: "Algo falló en el servidor. Probá de nuevo." }, 500);
    }
  },
};
