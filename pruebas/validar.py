"""
validar.py: revisa los archivos del sitio sin abrir el navegador.

    python pruebas/validar.py

No instala nada, usa solo la librería estándar. Distingue dos cosas:
  - ERROR: algo está roto (el script termina con código 1 y frena la publicación).
  - Aviso: algo está incompleto, pero la web funciona igual.
"""

import json
import re
import sys
from pathlib import Path

# En Windows la terminal puede no usar UTF-8 y fallar con las tildes.
sys.stdout.reconfigure(encoding="utf-8")

RAIZ = Path(__file__).resolve().parent.parent
errores: list[str] = []
avisos: list[str] = []

CAMPOS_TEXTO = ("id", "carpeta", "nombre", "categoria", "resumen", "descripcion")
EXTENSIONES_ORIGINALES = {".jpg", ".jpeg", ".heic", ".mov"}


def leer_json(ruta: str) -> dict:
    """Lee un JSON. Si está mal escrito, anota el error y devuelve algo vacío."""
    try:
        return json.loads((RAIZ / ruta).read_text(encoding="utf-8"))
    except FileNotFoundError:
        errores.append(f"Falta el archivo {ruta}")
    except json.JSONDecodeError as e:
        errores.append(f"{ruta} está mal escrito, línea {e.lineno}: {e.msg}")
    return {}


def pedir_archivo(ruta: Path) -> None:
    if not ruta.is_file():
        errores.append(f"Falta {ruta.relative_to(RAIZ).as_posix()}")


def revisar_piezas(modelos: list[dict]) -> None:
    if not modelos:
        errores.append("El catálogo no tiene piezas")

    vistos = set()
    sin_ficha = []
    for modelo in modelos:
        quien = modelo.get("id") or modelo.get("nombre") or "(pieza sin id)"

        for campo in CAMPOS_TEXTO:
            if not modelo.get(campo):
                errores.append(f"{quien}: falta completar «{campo}»")
        if modelo.get("categoria") == "Sin categoría":
            errores.append(f"{quien}: todavía dice «Sin categoría»")

        # El id va en la URL: detalle.js solo acepta letras, números y guiones.
        id_pieza = modelo.get("id", "")
        if not re.fullmatch(r"[A-Za-z0-9_-]+", id_pieza):
            errores.append(f"{quien}: el id solo puede tener letras sin tilde, números y guiones")
            continue
        if id_pieza in vistos:
            errores.append(f"{quien}: el id está repetido")
        vistos.add(id_pieza)

        carpeta = RAIZ / "media" / id_pieza
        if not modelo.get("fotos"):
            errores.append(f"{quien}: no tiene fotos")
        for foto in modelo.get("fotos", []):
            pedir_archivo(carpeta / f"{foto}.webp")
            pedir_archivo(carpeta / f"{foto}-chica.webp")
        if modelo.get("video"):
            pedir_archivo(carpeta / modelo["video"])
            pedir_archivo(carpeta / "video-poster.webp")

        if not any((modelo.get("ficha") or {}).values()):
            sin_ficha.append(id_pieza)

    if sin_ficha:
        avisos.append(f"{len(sin_ficha)} piezas sin ficha técnica: {', '.join(sin_ficha)}")


def revisar_sitio(sitio: dict) -> None:
    if not any((sitio.get("contacto") or {}).values()):
        avisos.append("data/sitio.json no tiene ningún dato de contacto")
    if "tuusuario" in sitio.get("repositorio", ""):
        avisos.append("data/sitio.json: el link al repositorio es el de ejemplo (tuusuario)")


def revisar_rutas() -> None:
    """Comprueba que exista cada archivo que piden index.html y el CSS."""
    usos = []
    html = (RAIZ / "index.html").read_text(encoding="utf-8")
    for ruta in re.findall(r'(?:src|href)="([^"]+)"', html):
        usos.append(("index.html", RAIZ, ruta))
    for hoja in (RAIZ / "css").glob("*.css"):
        # Primero url("..."), después url(...) sin comillas. Van separadas porque una
        # imagen escrita adentro del CSS (data:...) puede tener otro url() en el medio.
        css = hoja.read_text(encoding="utf-8")
        entre_comillas = r'url\(\s*(["\'])(.*?)\1\s*\)'
        rutas = [ruta for _, ruta in re.findall(entre_comillas, css)]
        rutas += re.findall(r'url\(\s*([^"\')\s]+)\s*\)', re.sub(entre_comillas, "", css))
        for ruta in rutas:
            usos.append((f"css/{hoja.name}", hoja.parent, ruta))

    for origen, base, ruta in usos:
        if re.match(r"(https?:|data:|mailto:|#)", ruta):
            continue
        if ruta.startswith("/"):
            errores.append(f"{origen}: la ruta {ruta} tiene que ser relativa (sin / al principio)")
        elif not (base / ruta.split("#")[0].split("?")[0]).is_file():
            errores.append(f"{origen}: no existe {ruta}")


def revisar_privacidad() -> None:
    """Que no se cuelen fotos originales ni metadatos (pueden tener el GPS)."""
    for archivo in (RAIZ / "media").rglob("*"):
        nombre = archivo.relative_to(RAIZ).as_posix()
        if archivo.suffix.lower() in EXTENSIONES_ORIGINALES:
            errores.append(f"{nombre} parece un original del celular: no tiene que estar en el repo")
        elif archivo.suffix.lower() == ".webp" and tiene_exif(archivo):
            errores.append(f"{nombre} tiene metadatos EXIF: regenerala con procesar_fotos.py")


def tiene_exif(archivo: Path) -> bool:
    """Un .webp es una lista de bloques: 4 letras de nombre, 4 bytes de tamaño y los datos."""
    datos = archivo.read_bytes()
    posicion = 12  # los primeros 12 bytes son el encabezado RIFF....WEBP
    while posicion + 8 <= len(datos):
        if datos[posicion:posicion + 4] in (b"EXIF", b"XMP "):
            return True
        tamanio = int.from_bytes(datos[posicion + 4:posicion + 8], "little")
        posicion += 8 + tamanio + tamanio % 2  # los bloques impares llevan un byte de relleno
    return False


revisar_piezas(leer_json("data/modelos.json").get("modelos", []))
revisar_sitio(leer_json("data/sitio.json"))
revisar_rutas()
revisar_privacidad()

for aviso in avisos:
    print(f"Aviso: {aviso}")
for error in errores:
    print(f"ERROR: {error}")
print(f"\n{'CON FALLAS' if errores else 'Todo bien'}: {len(errores)} errores, {len(avisos)} avisos")
sys.exit(1 if errores else 0)
