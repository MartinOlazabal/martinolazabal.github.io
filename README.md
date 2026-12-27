# Portfolio 3D de HmobProds

Hola, soy Hugo. Estudio Ingeniería en Computación en la Udelar y desde 2024 tengo HmobProds, un emprendimiento de diseño e impresión 3D en Montevideo. Modelo en Fusion 360 y Blender, e imprimo en FDM.

En esta web junto las piezas que fui haciendo: <https://martinolazabal.github.io>

Hay de todo un poco. El porta credenciales es lo que más vendí, ya van más de 200. También hay modelos que diseñé para que un dentista les explique la ortodoncia a sus pacientes, y un banderín de Uruguay con una malla que sale de la impresora ya entrelazada, sin armar nada (esa malla fue lo más difícil del diseño).

La página también me sirve para aprender desarrollo web. Por eso usa HTML, CSS y JavaScript sin frameworks, y el código está lleno de comentarios: quiero poder volver a cualquier parte y entender qué hace. En [`docs/como-funciona.md`](docs/como-funciona.md) está explicado con más detalle.

## En qué anda

Por ahora es un sitio estático: una galería con filtros y una ficha por pieza, con fotos, algún video y su propio link.

Lo que quiero sumarle, sin apuro:

- [ ] Completar las fichas (material, tiempo de impresión, medidas)
- [ ] Un visor con Three.js para girar los modelos
- [ ] Modo oscuro
- [ ] Una API con FastAPI que reemplace al JSON
- [ ] Base de datos, primero SQLite y después PostgreSQL
- [ ] Un panel para subir piezas sin tocar el código
- [ ] Un cotizador: subís un STL y te da volumen, peso y costo aproximado

## Para correrla en tu compu

Si abrís `index.html` con doble clic no va a cargar las piezas, porque el navegador bloquea el `fetch` a archivos locales. Hay que levantar un servidor, y con el que trae Python alcanza:

```bash
git clone https://github.com/MartinOlazabal/martinolazabal.github.io.git
cd martinolazabal.github.io
python -m http.server 8000
```

Después entrás a <http://localhost:8000>. Se corta con `Ctrl + C`.

En VS Code también podés usar la extensión Live Server, que recarga sola cada vez que guardás.

## Cómo agrego una pieza

Esto lo dejo anotado más que nada para mí.

1. Creo una carpeta con las fotos dentro de `Modelos 3d/`, que está al lado del repo, no adentro. Si quiero, le sumo un `detalle.txt` con la descripción.
2. Desde la carpeta del repo corro el script:
   ```bash
   pip install pillow          # solo la primera vez
   python scripts/procesar_fotos.py
   ```
   Achica las fotos, les saca los metadatos (incluida la ubicación GPS) y agrega la pieza a `data/modelos.json`.
3. En ese JSON completo el nombre, la categoría y el resumen.
4. Miro cómo quedó en el servidor local, corro `python pruebas/validar.py` y lo subo en una rama aparte:
   ```bash
   git switch -c pieza/nombre-de-la-pieza
   git add .
   git commit -m "Agrego pieza: nombre de la pieza"
   git push -u origin pieza/nombre-de-la-pieza
   ```
5. Abro el pull request en GitHub. Cuando las pruebas dan bien, hago el merge y se publica.

Cómo pruebo los cambios antes de publicarlos está en [`docs/entorno-de-trabajo.md`](docs/entorno-de-trabajo.md).

## Qué hay en cada carpeta

```
├── index.html              La única página: estructura y plantillas
├── css/estilos.css         Toda la apariencia
├── js/
│   ├── main.js             Punto de entrada: arranca todo
│   ├── datos.js            De dónde salen los datos (el día de mañana, la API)
│   ├── galeria.js          Tarjetas y filtros
│   └── detalle.js          Ventana de detalle y navegación por URL
├── data/
│   ├── modelos.json        El catálogo de piezas
│   └── sitio.json          Datos de contacto y link al repo
├── media/                  Fotos y videos ya optimizados (los genera el script)
├── fonts/                  Tipografías (licencia libre SIL OFL)
├── scripts/
│   └── procesar_fotos.py   Convierte las fotos originales para la web
├── pruebas/                Lo que corro antes de publicar
├── CLAUDE.md               Reglas para trabajar con Claude Code
├── .claude/                Subagentes, comandos y permisos de Claude Code
└── docs/
    ├── como-funciona.md    Explicación del código, parte por parte
    ├── entorno-de-trabajo.md   Cómo pruebo y publico los cambios
    └── diario.md           Lo que voy aprendiendo en cada fase
```
