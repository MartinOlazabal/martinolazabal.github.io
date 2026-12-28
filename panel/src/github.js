/**
 * github.js — todo lo que el panel le pide a GitHub.
 *
 * GitHub hace dos trabajos: comprueba quién sos (login con OAuth) y guarda las
 * fotos (un commit en el repo). El permiso para escribir también lo controla
 * GitHub: el token solo sirve para el repo donde instalaste la GitHub App.
 */

import { ErrorDePedido } from "./catalogo.js";

const API = "https://api.github.com";
const CATALOGO = "data/modelos.json";
const INTENTOS = 3;

function encabezados(autorizacion) {
  return {
    Authorization: autorizacion,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "panel-fotos",       // GitHub rechaza los pedidos sin User-Agent
  };
}

/** Pedido a la API. Traduce los errores a algo que se pueda entender. */
async function pedir(token, ruta, { metodo = "GET", cuerpo } = {}) {
  const respuesta = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: encabezados(`Bearer ${token}`),
    body: cuerpo && JSON.stringify(cuerpo),
  });
  if (respuesta.ok) return respuesta.json();

  console.error("GitHub", metodo, ruta, respuesta.status);   // sin token ni datos personales
  if (respuesta.status === 401) throw new ErrorDePedido("La sesión venció. Volvé a entrar.", 401);
  if (respuesta.status === 403 || respuesta.status === 404) {
    throw new ErrorDePedido("GitHub no dio permiso. Revisá que la GitHub App esté instalada en el repo de la página.", 403);
  }
  const error = new ErrorDePedido("GitHub no respondió bien. Probá de nuevo en un rato.", 502);
  error.estadoGitHub = respuesta.status;
  throw error;
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

/** Cambia el código que trae la vuelta de GitHub por un token. Devuelve null si no es válido. */
export async function canjearCodigo(env, { codigo, verificador, vuelta }) {
  const respuesta = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "panel-fotos" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code: codigo,
      redirect_uri: vuelta,
      code_verifier: verificador,
    }),
  });
  // GitHub contesta 200 también cuando el código es inválido: hay que mirar el contenido.
  const datos = respuesta.ok ? await respuesta.json() : {};
  return datos.access_token ?? null;
}

export const quienEs = (token) => pedir(token, "/user");

/** Anula el token en GitHub: después de esto no sirve aunque alguien lo haya copiado. */
export async function anularToken(env, token) {
  const basica = Buffer.from(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`).toString("base64");
  try {
    const respuesta = await fetch(`${API}/applications/${env.GITHUB_CLIENT_ID}/token`, {
      method: "DELETE",
      headers: encabezados(`Basic ${basica}`),
      body: JSON.stringify({ access_token: token }),
    });
    if (!respuesta.ok) console.error("No se pudo anular el token:", respuesta.status);
  } catch (error) {
    // Si GitHub no contesta, igual hay que poder cerrar la sesión. El token vence solo en 8 horas.
    console.error("No se pudo anular el token:", error);
  }
}

// ---------------------------------------------------------------------------
// Repositorio
// ---------------------------------------------------------------------------

export async function leerCatalogo(env, token, referencia = env.RAMA) {
  const archivo = await pedir(token, `/repos/${env.REPO}/contents/${CATALOGO}?ref=${encodeURIComponent(referencia)}`);
  return JSON.parse(Buffer.from(archivo.content, "base64").toString("utf8"));
}

/** Sube un archivo suelto (un "blob"). Todavía no se ve en ningún lado: falta el commit. */
export async function subirBlob(env, token, bytes) {
  const blob = await pedir(token, `/repos/${env.REPO}/git/blobs`, {
    metodo: "POST",
    cuerpo: { content: Buffer.from(bytes).toString("base64"), encoding: "base64" },
  });
  return blob.sha;
}

/**
 * Publica fotos y catálogo en UN commit: o entra todo, o no entra nada.
 *
 * `cambiar` recibe el catálogo recién leído y devuelve { catalogo, archivos, mensaje }.
 * Si justo entró otro commit, GitHub rechaza el nuestro (force: false) y volvemos a
 * empezar desde la versión nueva, para no pisar el cambio del otro.
 */
export async function publicar(env, token, usuario, cambiar) {
  const base = `/repos/${env.REPO}/git`;

  for (let intento = 1; ; intento++) {
    const rama = await pedir(token, `${base}/ref/heads/${env.RAMA}`);
    const padre = rama.object.sha;
    const [commitPadre, catalogoActual] = await Promise.all([
      pedir(token, `${base}/commits/${padre}`),
      leerCatalogo(env, token, padre),
    ]);
    const { catalogo, archivos, mensaje } = cambiar(catalogoActual);

    const arbol = await pedir(token, `${base}/trees`, {
      metodo: "POST",
      cuerpo: {
        base_tree: commitPadre.tree.sha,
        tree: [
          ...archivos.map(({ ruta, sha }) => ({ path: ruta, mode: "100644", type: "blob", sha })),
          { path: CATALOGO, mode: "100644", type: "blob", content: `${JSON.stringify(catalogo, null, 2)}\n` },
        ],
      },
    });

    // El mail "noreply" de GitHub: el tuyo de verdad no queda escrito en un repo público.
    const autor = { name: usuario.nombre, email: `${usuario.id}+${usuario.login}@users.noreply.github.com` };
    const commit = await pedir(token, `${base}/commits`, {
      metodo: "POST",
      cuerpo: { message: mensaje, tree: arbol.sha, parents: [padre], author: autor },
    });

    try {
      await pedir(token, `${base}/refs/heads/${env.RAMA}`, {
        metodo: "PATCH",
        cuerpo: { sha: commit.sha, force: false },
      });
      return commit.sha;
    } catch (error) {
      // 422 = la rama avanzó mientras trabajábamos.
      if (error.estadoGitHub !== 422 || intento === INTENTOS) throw error;
    }
  }
}
