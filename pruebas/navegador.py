"""
navegador.py: abre la web en un Chromium de verdad y la usa como una visita.

La primera vez:
    pip install -r pruebas/requirements.txt
    python -m playwright install chromium

Después:
    python pruebas/navegador.py

Levanta su propio servidor, prueba la web en tres tamaños de pantalla y deja
capturas en pruebas/capturas/ (esa carpeta no se sube a Git).
"""

import json
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

try:
    from playwright.sync_api import Error as ErrorDePlaywright
    from playwright.sync_api import expect, sync_playwright
except ImportError:
    sys.exit("Falta Playwright. Instalalo con:\n"
             "  pip install -r pruebas/requirements.txt\n"
             "  python -m playwright install chromium")

RAIZ = Path(__file__).resolve().parent.parent
CAPTURAS = RAIZ / "pruebas" / "capturas"
MODELOS = json.loads((RAIZ / "data" / "modelos.json").read_text(encoding="utf-8"))["modelos"]
PANTALLAS = {"celular": (390, 844), "tablet": (820, 1180), "escritorio": (1366, 768)}


class Pedidos(SimpleHTTPRequestHandler):
    """Lo mismo que hace `python -m http.server`, pero sin escribir cada pedido."""

    # Algunas Windows dicen que un .js es texto común, y así el navegador no lo ejecuta.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def log_message(self, *_):
        pass


class Servidor(ThreadingHTTPServer):
    def handle_error(self, *_):
        """Al cerrar una pestaña se cortan descargas a la mitad. Es normal, no lo mostramos."""


# --- Las pruebas. Cada una recibe la página y falla con un assert o un expect ---

def carga_la_galeria(pagina, url):
    pagina.goto(url)
    expect(pagina.locator(".tarjeta")).to_have_count(len(MODELOS))
    expect(pagina.locator('.portada [data-dato="piezas"]')).to_have_text(str(len(MODELOS)))


def no_se_desborda(pagina, url):
    pagina.goto(url)
    expect(pagina.locator(".tarjeta")).to_have_count(len(MODELOS))
    sobra = pagina.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert sobra <= 0, f"la página es {sobra} px más ancha que la pantalla"


def filtra_por_categoria(pagina, url):
    pagina.goto(url)
    categoria = MODELOS[0]["categoria"]
    esperadas = sum(m["categoria"] == categoria for m in MODELOS)
    pagina.locator(f'.filtro[data-categoria="{categoria}"]').click()
    expect(pagina.locator(".tarjeta:visible")).to_have_count(esperadas)
    pagina.locator('.filtro[data-categoria="Todas"]').click()
    expect(pagina.locator(".tarjeta:visible")).to_have_count(len(MODELOS))


def abre_y_cierra_una_pieza(pagina, url):
    pagina.goto(url)
    pagina.locator(".tarjeta").first.click()
    expect(pagina.locator("#detalle-titulo")).to_have_text(MODELOS[0]["nombre"])
    pagina.keyboard.press("Escape")
    expect(pagina.locator(".detalle")).to_be_hidden()
    assert "#/pieza/" not in pagina.url, "al cerrar, la URL sigue apuntando a la pieza"


def el_boton_atras_cierra_la_pieza(pagina, url):
    pagina.goto(url)
    pagina.locator(".tarjeta").first.click()
    expect(pagina.locator(".detalle")).to_be_visible()
    pagina.go_back()
    expect(pagina.locator(".detalle")).to_be_hidden()


def cada_pieza_abre_con_su_link(pagina, url):
    for modelo in MODELOS:
        pagina.goto("about:blank")  # para que cada link se abra desde cero
        pagina.goto(f"{url}#/pieza/{modelo['id']}")
        expect(pagina.locator("#detalle-titulo")).to_have_text(modelo["nombre"])
        # naturalWidth es 0 cuando la imagen no cargó.
        pagina.wait_for_function(
            "document.querySelector('.visor__escenario img')?.naturalWidth > 0", timeout=5000)
        medios = len(modelo["fotos"]) + bool(modelo.get("video"))
        expect(pagina.locator(".miniatura")).to_have_count(medios)


def pasa_las_fotos(pagina, url):
    modelo = next((m for m in MODELOS if len(m["fotos"]) > 1), None)
    if modelo is None:
        return
    pagina.goto(f"{url}#/pieza/{modelo['id']}")
    pagina.locator('[data-accion="foto-siguiente"]').click()
    expect(pagina.locator(".miniatura").nth(1)).to_have_attribute("aria-current", "true")


PRUEBAS = [carga_la_galeria, no_se_desborda, filtra_por_categoria, abre_y_cierra_una_pieza,
           el_boton_atras_cierra_la_pieza, cada_pieza_abre_con_su_link, pasa_las_fotos]


def sacar_capturas(pagina, url, nombre):
    pagina.goto(url)
    expect(pagina.locator(".tarjeta")).to_have_count(len(MODELOS))
    # Las fotos son "lazy": cargan al acercarse. Las pedimos todas para la captura.
    pagina.evaluate("""async () => {
        const fotos = [...document.querySelectorAll('.tarjeta__img')];
        fotos.forEach((f) => { f.loading = 'eager'; });
        await Promise.all(fotos.map((f) => f.decode().catch(() => {})));
    }""")
    pagina.screenshot(path=CAPTURAS / f"{nombre}-pagina.png", full_page=True)
    pagina.goto(f"{url}#/pieza/{MODELOS[0]['id']}")
    pagina.wait_for_function("document.querySelector('.visor__escenario img')?.naturalWidth > 0")
    pagina.screenshot(path=CAPTURAS / f"{nombre}-detalle.png")


def main() -> int:
    CAPTURAS.mkdir(parents=True, exist_ok=True)
    # Puerto 0 = el sistema elige uno libre, así no choca con el 8000.
    servidor = Servidor(("127.0.0.1", 0), partial(Pedidos, directory=RAIZ))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{servidor.server_port}/"
    fallas = 0

    with sync_playwright() as p:
        try:
            navegador = p.chromium.launch()
        except ErrorDePlaywright as e:
            sys.exit(f"No se pudo abrir Chromium: {str(e).splitlines()[0]}\n"
                     "Si falta, instalalo con: python -m playwright install chromium")

        for nombre, (ancho, alto) in PANTALLAS.items():
            print(f"\n{nombre} ({ancho} x {alto})")
            for prueba in PRUEBAS:
                # Una pestaña nueva por prueba: que una no ensucie a la otra.
                contexto = navegador.new_context(
                    viewport={"width": ancho, "height": alto}, reduced_motion="reduce")
                pagina = contexto.new_page()
                problemas = []
                pagina.on("pageerror", lambda e: problemas.append(f"error de JavaScript: {e}"))
                pagina.on("console", lambda m: m.type == "error" and problemas.append(f"consola: {m.text}"))
                pagina.on("response", lambda r: r.status >= 400 and problemas.append(f"{r.status} en {r.url}"))
                try:
                    prueba(pagina, url)
                except (AssertionError, ErrorDePlaywright) as e:
                    problemas.append(str(e).strip())
                contexto.close()

                print(f"  {'FALLA' if problemas else 'ok   '} {prueba.__name__.replace('_', ' ')}")
                for problema in problemas:
                    print(f"        {problema}")
                fallas += bool(problemas)

            contexto = navegador.new_context(
                viewport={"width": ancho, "height": alto}, reduced_motion="reduce")
            try:
                sacar_capturas(contexto.new_page(), url, nombre)
            except (AssertionError, ErrorDePlaywright) as e:
                print(f"  FALLA capturas\n        {str(e).strip()}")
                fallas += 1
            contexto.close()
        navegador.close()

    servidor.shutdown()
    print(f"\n{'CON FALLAS: ' + str(fallas) if fallas else 'Todo bien'}. "
          f"Capturas en {CAPTURAS.relative_to(RAIZ).as_posix()}/")
    return 1 if fallas else 0


if __name__ == "__main__":
    sys.exit(main())
