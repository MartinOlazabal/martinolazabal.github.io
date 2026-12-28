/**
 * github-falso.js — un GitHub de mentira para las pruebas: responde lo mismo que la
 * API real, pero guarda todo en memoria. Así se prueba el panel sin tocar tu repo.
 */
import { readFileSync } from "node:fs";

const catalogoReal = readFileSync(new URL("../../data/modelos.json", import.meta.url), "utf8");
export const sha = (n) => String(n).padStart(40, "0");

export function crearGitHubFalso({ usuarioId = 82739637, choques = 0 } = {}) {
  const estado = {
    catalogo: catalogoReal, punta: sha(1), blobs: [], arboles: [], commits: [],
    anulados: [], canjes: [], pedidos: [], choques, tokenVencido: false,
  };
  let contador = 100;
  const json = (datos, status = 200) => Response.json(datos, { status });

  estado.fetch = async (entrada, opciones) => {
    const pedido = new Request(entrada, opciones);
    const { pathname, host } = new URL(pedido.url);
    const cuerpo = pedido.method === "GET" ? null : await pedido.json();
    const ruta = `${pedido.method} ${pathname.replace("/repos/MartinOlazabal/martinolazabal.github.io", "")}`;
    estado.pedidos.push(ruta);

    if (host === "github.com") {
      estado.canjes.push(cuerpo);
      return cuerpo.code === "codigo-bueno" ? json({ access_token: "ghu_token" }) : json({ error: "bad_verification_code" });
    }
    if (ruta === "DELETE /applications/id-de-prueba/token") {
      estado.anulados.push(cuerpo.access_token);
      return new Response(null, { status: 204 });
    }
    if (estado.tokenVencido || pedido.headers.get("Authorization") !== "Bearer ghu_token") return json({}, 401);

    if (ruta === "GET /user") return json({ id: usuarioId, login: "MartinOlazabal", name: "Hugo" });
    if (ruta === "GET /contents/data/modelos.json") return json({ content: Buffer.from(estado.catalogo).toString("base64") });
    if (ruta === "GET /git/ref/heads/main") return json({ object: { sha: estado.punta } });
    if (ruta.startsWith("GET /git/commits/")) return json({ tree: { sha: sha(2) } });
    if (ruta === "POST /git/blobs") {
      estado.blobs.push(Buffer.from(cuerpo.content, "base64"));
      return json({ sha: sha(++contador) }, 201);
    }
    if (ruta === "POST /git/trees") { estado.arboles.push(cuerpo); return json({ sha: sha(++contador) }, 201); }
    if (ruta === "POST /git/commits") { estado.commits.push(cuerpo); return json({ sha: sha(++contador) }, 201); }
    if (ruta === "PATCH /git/refs/heads/main") {
      if (estado.choques-- > 0) return json({ message: "Update is not a fast forward" }, 422);
      estado.punta = cuerpo.sha;
      estado.catalogo = estado.arboles.at(-1).tree.find((a) => a.path === "data/modelos.json").content;
      return json({});
    }
    return json({}, 404);
  };
  return estado;
}
