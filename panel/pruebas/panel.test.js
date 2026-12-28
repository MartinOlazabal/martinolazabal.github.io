/**
 * Pruebas del servidor del panel. Se corren con:  npm test
 * Cada prueba dice, en su nombre, una regla que se tiene que cumplir siempre.
 */
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import panel from "../src/index.js";
import { crearCookie } from "../src/sesion.js";
import { esWebpLimpio } from "../src/webp.js";
import { crearGitHubFalso, sha } from "./github-falso.js";

const ORIGEN = "https://panel.ejemplo";
const env = {
  GITHUB_CLIENT_ID: "id-de-prueba", GITHUB_CLIENT_SECRET: "secreto-de-prueba", ADMIN_ID: "82739637",
  REPO: "MartinOlazabal/martinolazabal.github.io", RAMA: "main", SITIO: "https://martinolazabal.github.io",
};
const fetchReal = globalThis.fetch;
const errorReal = console.error;
afterEach(() => { globalThis.fetch = fetchReal; console.error = errorReal; });

function conGitHub(opciones) {
  const github = crearGitHubFalso(opciones);
  globalThis.fetch = github.fetch;
  console.error = () => {};
  return github;
}

const pedir = (ruta, opciones = {}, entorno = env) => panel.fetch(new Request(ORIGEN + ruta, opciones), entorno);
const enviar = (ruta, cookie, cuerpo, encabezados = {}) => pedir(ruta, {
  method: "POST",
  headers: { Origin: ORIGEN, "X-Panel": "1", ...(cookie && { Cookie: cookie }), ...encabezados },
  body: cuerpo instanceof Uint8Array ? cuerpo : JSON.stringify(cuerpo),
});
/** Las cookies de una respuesta, como las mandaría el navegador (sin las borradas). */
const cookies = (r) => r.headers.getSetCookie().filter((c) => !c.includes("Max-Age=0")).map((c) => c.split(";")[0]).join("; ");

async function ingresar({ codigo = "codigo-bueno", estado } = {}) {
  const ida = await pedir("/api/entrar");
  const github = new URL(ida.headers.get("Location"));
  const vuelta = await pedir(`/api/vuelta?code=${codigo}&state=${estado ?? github.searchParams.get("state")}`,
    { headers: { Cookie: cookies(ida) } });
  return { github, vuelta, cookie: cookies(vuelta) };
}

/** Una foto real del sitio, quedándonos solo con la imagen (algunas traen un bloque extra de procedencia). */
function fotoDePrueba() {
  const archivo = readFileSync(new URL("../../media/codo-esquinero/img_0064-chica.webp", import.meta.url));
  const largo = archivo.readUInt32LE(16);
  const limpia = new Uint8Array(archivo.subarray(0, 20 + largo + (largo % 2)));
  new DataView(limpia.buffer).setUint32(4, limpia.length - 8, true);
  return limpia;
}
const foto = fotoDePrueba();
const unaFoto = [{ grande: sha(7), chica: sha(8) }];

// --- Login ------------------------------------------------------------------

test("el ingreso usa state y PKCE, y la sesión es HttpOnly, Secure y Strict", async () => {
  const github = conGitHub();
  const { github: ida, vuelta, cookie } = await ingresar();
  assert.equal(ida.origin + ida.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(ida.searchParams.get("code_challenge_method"), "S256");
  assert.ok(ida.searchParams.get("state").length >= 40);
  assert.ok(github.canjes[0].code_verifier.length >= 43);
  assert.equal(vuelta.headers.get("Location"), "/");

  const sesion = vuelta.headers.getSetCookie().find((c) => c.startsWith("__Host-sesion="));
  for (const parte of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) assert.ok(sesion.includes(parte), parte);
  assert.ok(!sesion.includes("ghu_token"), "el token no puede ir a la vista");
  assert.equal((await (await pedir("/api/estado", { headers: { Cookie: cookie } })).json()).usuario, "Hugo");
});

test("otra cuenta de GitHub no entra, y su token se anula", async () => {
  const github = conGitHub({ usuarioId: 999 });
  const { vuelta, cookie } = await ingresar();
  assert.equal(vuelta.headers.get("Location"), "/?aviso=sin-permiso");
  assert.equal(cookie, "");
  assert.deepEqual(github.anulados, ["ghu_token"]);
});

test("se rechaza la vuelta con otro state, sin cookie o con un código inválido", async () => {
  const github = conGitHub();
  assert.equal((await ingresar({ estado: "inventado" })).vuelta.headers.get("Location"), "/?aviso=ingreso-fallido");
  assert.equal((await pedir("/api/vuelta?code=codigo-bueno&state=x")).headers.get("Location"), "/?aviso=ingreso-fallido");
  assert.equal(github.canjes.length, 0);
  const malo = await ingresar({ codigo: "robado" });
  assert.equal(malo.vuelta.headers.get("Location"), "/?aviso=ingreso-fallido");
  assert.equal(malo.cookie, "");
});

test("no vale una sesión ausente, modificada, vencida, de otro usuario o con otra clave", async () => {
  const github = conGitHub();
  const { cookie } = await ingresar();
  const hacer = async (datos, segundos, secreto = env.GITHUB_CLIENT_SECRET, nombre = "__Host-sesion") =>
    (await crearCookie(nombre, { token: "ghu_token", id: 82739637, ...datos }, segundos, secreto, "Strict")).split(";")[0];
  const ingreso = await hacer({}, 60, env.GITHUB_CLIENT_SECRET, "__Host-ingreso");
  const malas = {
    ausente: "",
    modificada: cookie.slice(0, -4) + (cookie.endsWith("AAAA") ? "BBBB" : "AAAA"),
    vencida: await hacer({}, -1),
    "otro usuario": await hacer({ id: 1 }, 60),
    "otra clave": await hacer({}, 60, "otro-secreto"),
    "cookie de ingreso usada como sesión": ingreso.replace("__Host-ingreso", "__Host-sesion"),
  };
  github.pedidos.length = 0;
  for (const [caso, mala] of Object.entries(malas)) {
    assert.equal((await pedir("/api/catalogo", { headers: { Cookie: mala } })).status, 401, caso);
    assert.equal((await enviar("/api/fotos", mala, foto)).status, 401, caso);
    assert.equal((await enviar("/api/publicar", mala, { pieza: "codo-esquinero", fotos: unaFoto })).status, 401, caso);
  }
  assert.deepEqual(github.pedidos, [], "no se le tiene que pedir nada a GitHub");
});

test("se rechazan los pedidos que vienen de otra página (CSRF)", async () => {
  const github = conGitHub();
  const { cookie } = await ingresar();
  const pedido = { pieza: "codo-esquinero", fotos: unaFoto };
  assert.equal((await enviar("/api/publicar", cookie, pedido, { Origin: "https://malo.ejemplo" })).status, 403);
  assert.equal((await enviar("/api/publicar", cookie, pedido, { "X-Panel": "" })).status, 403);
  assert.equal((await pedir("/api/publicar", { headers: { Cookie: cookie } })).status, 404);
  assert.equal(github.commits.length, 0);
});

test("salir anula el token y borra la cookie, aunque GitHub no conteste", async () => {
  const github = conGitHub();
  const { cookie } = await ingresar();
  const salida = await enviar("/api/salir", cookie, {});
  assert.deepEqual(github.anulados, ["ghu_token"]);
  assert.match(salida.headers.get("Set-Cookie"), /^__Host-sesion=;.*Max-Age=0/);
  globalThis.fetch = async () => { throw new Error("sin red"); };
  assert.equal((await enviar("/api/salir", cookie, {})).status, 200);
});

test("si GitHub dice que el token venció, la sesión se cierra", async () => {
  const github = conGitHub();
  const { cookie } = await ingresar();
  github.tokenVencido = true;
  const respuesta = await pedir("/api/catalogo", { headers: { Cookie: cookie } });
  assert.equal(respuesta.status, 401);
  assert.match(respuesta.headers.get("Set-Cookie"), /Max-Age=0/);
});

test("sin las claves cargadas, solo dice que falta configurar", async () => {
  const vacio = { ...env, GITHUB_CLIENT_ID: undefined, GITHUB_CLIENT_SECRET: undefined };
  assert.deepEqual(await (await pedir("/api/estado", {}, vacio)).json(), { configurado: false });
  assert.equal((await pedir("/api/entrar", {}, vacio)).status, 503);
  assert.equal((await pedir("/api/catalogo", {}, vacio)).status, 503);
});

// --- Fotos ------------------------------------------------------------------

test("solo se aceptan WebP de verdad, sin metadatos y de tamaño razonable", async () => {
  const github = conGitHub();
  const { cookie } = await ingresar();
  assert.equal((await enviar("/api/fotos", cookie, foto)).status, 200);
  assert.deepEqual(new Uint8Array(github.blobs[0]), foto);

  const texto = (s) => new TextEncoder().encode(s);
  assert.equal((await enviar("/api/fotos", cookie, texto("<script>alert(1)</script>"))).status, 415);
  assert.equal((await enviar("/api/fotos", cookie, new Uint8Array(4 * 1024 * 1024))).status, 413);
  assert.equal(github.blobs.length, 1);

  // La misma foto con un bloque EXIF agregado al final, como la dejaría un celular.
  const conExif = new Uint8Array([...foto, ...texto("EXIF"), 4, 0, 0, 0, 1, 2, 3, 4]);
  new DataView(conExif.buffer).setUint32(4, conExif.length - 8, true);
  assert.equal(esWebpLimpio(foto), true);
  assert.equal(esWebpLimpio(conExif), false);
  assert.equal(esWebpLimpio(foto.slice(0, -10)), false);
});

test("agregar fotos hace un solo commit y no toca nada más del catálogo", async () => {
  const github = conGitHub();
  const antes = JSON.parse(github.catalogo);
  const { cookie } = await ingresar();
  const respuesta = await enviar("/api/publicar", cookie, { pieza: "codo-esquinero", fotos: [...unaFoto, ...unaFoto], portada: 1 });
  assert.equal(respuesta.status, 200);
  assert.equal(github.commits.length, 1);
  assert.equal(github.commits[0].message, "Agrego 2 fotos a Codo esquinero");
  assert.equal(github.commits[0].author.email, "82739637+MartinOlazabal@users.noreply.github.com");

  const despues = JSON.parse(github.catalogo);
  const viejas = antes.modelos.find((m) => m.id === "codo-esquinero").fotos;
  const nuevas = despues.modelos.find((m) => m.id === "codo-esquinero").fotos;
  assert.equal(nuevas.length, viejas.length + 2);
  assert.match(nuevas[0], /^panel-\d{8}-[0-9a-f]{8}$/);
  assert.deepEqual(nuevas.slice(1, -1), viejas);

  const rutas = github.arboles[0].tree.map((a) => a.path);
  assert.equal(rutas.length, 5);
  assert.ok(rutas.includes(`media/codo-esquinero/${nuevas[0]}-chica.webp`));

  despues.modelos.find((m) => m.id === "codo-esquinero").fotos = viejas;
  assert.equal(JSON.stringify(despues), JSON.stringify(antes));
});

test("si otro commit gana de mano, se reintenta sobre la versión nueva", async () => {
  const github = conGitHub({ choques: 1 });
  const { cookie } = await ingresar();
  assert.equal((await enviar("/api/publicar", cookie, { pieza: "tarro-rosca", fotos: unaFoto })).status, 200);
  assert.equal(github.commits.length, 2);
  const { fotos } = JSON.parse(github.catalogo).modelos.find((m) => m.id === "tarro-rosca");
  assert.equal(fotos.filter((f) => f.startsWith("panel-")).length, 1);
});

test("crear una pieza la suma al final, y no se puede repetir el nombre", async () => {
  const github = conGitHub();
  const { cookie } = await ingresar();
  const nueva = { nombre: "Soporte de caña ñandú", categoria: "Accesorios", resumen: "Una línea." };
  assert.equal((await (await enviar("/api/publicar", cookie, { nueva, fotos: unaFoto })).json()).pieza, "soporte-de-cana-nandu");
  assert.equal(JSON.parse(github.catalogo).modelos.at(-1).nombre, nueva.nombre);
  assert.equal((await enviar("/api/publicar", cookie, { nueva, fotos: unaFoto })).status, 409);
});

test("los pedidos mal armados se rechazan sin hacer commits", async () => {
  const github = conGitHub();
  const { cookie } = await ingresar();
  const malos = [
    null, {}, { pieza: "codo-esquinero", fotos: [] },
    { pieza: "codo-esquinero", fotos: [{ grande: "../../index.html", chica: sha(1) }] },
    { pieza: "codo-esquinero", fotos: Array(13).fill(unaFoto[0]) },
    { pieza: "codo-esquinero", fotos: unaFoto, portada: 5 },
    { pieza: "no-existe", fotos: unaFoto },
    { nueva: { nombre: "../..", categoria: "x", resumen: "x" }, fotos: unaFoto },
    { nueva: { nombre: "Sin resumen", categoria: "x" }, fotos: unaFoto },
    { nueva: { nombre: { a: 1 }, categoria: "x", resumen: "x" }, fotos: unaFoto },
  ];
  for (const malo of malos) {
    const { status } = await enviar("/api/publicar", cookie, malo);
    assert.ok(status === 400 || status === 404, `${JSON.stringify(malo)} dio ${status}`);
  }
  assert.equal(github.commits.length, 0);
});
