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
- [x] Modo oscuro
- [ ] Una API con FastAPI que reemplace al JSON
- [ ] Base de datos, primero SQLite y después PostgreSQL
- [x] Un panel para subir piezas sin tocar el código (carpeta [`panel/`](panel/README.md))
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
4. Miro cómo quedó en el servidor local y lo subo:
   ```bash
   git add .
   git commit -m "Agrego pieza: nombre de la pieza"
   git push
   ```

## Qué hay en cada carpeta

```
├── index.html              La única página: estructura y plantillas
├── css/estilos.css         Toda la apariencia
├── js/
│   ├── main.js             Punto de entrada: arranca todo
│   ├── datos.js            De dónde salen los datos (el día de mañana, la API)
│   ├── galeria.js          Tarjetas y filtros
│   ├── detalle.js          Ventana de detalle y navegación por URL
│   ├── filamento.js        Los colores: cambian toda la página
│   ├── tema.js             Tema claro y tema oscuro
│   ├── impresora.js        La impresora interactiva de la portada
│   ├── accesorios.js       Las herramientas que rodean la impresora
│   ├── recorrido.js        El camino de la boquilla, como un G-code
│   ├── formas.js           Las piezas de la impresora, cortadas en capas
│   ├── dibujo3d.js         Cómo se dibuja en 3D sobre un canvas
│   ├── proceso.js          Los dibujos de "Cómo trabajo"
│   ├── malla.js            Los hexágonos de Contacto
│   └── efectos.js          Animaciones de scroll y mouse
├── data/
│   ├── modelos.json        El catálogo de piezas
│   └── sitio.json          Datos de contacto y link al repo
├── media/                  Fotos y videos ya optimizados (los genera el script)
├── fonts/                  Tipografías (licencia libre SIL OFL)
├── scripts/
│   └── procesar_fotos.py   Convierte las fotos originales para la web
├── panel/                  El login y la carga de fotos (corre en Cloudflare, no en GitHub Pages)
└── docs/
    ├── como-funciona.md    Explicación del código, parte por parte
    └── diario.md           Lo que voy aprendiendo en cada fase
```
