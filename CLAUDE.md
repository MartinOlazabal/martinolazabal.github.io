# Portfolio 3D de HmobProds

Web estática de Hugo Olazabal con las piezas que diseña e imprime. HTML, CSS y JavaScript sin frameworks ni paso de build. Se publica sola en https://martinolazabal.github.io desde la rama `main`.

## Regla principal: `main` es lo que ve la gente

- Nunca edites, hagas commit ni push en `main`. Antes de tocar algo, mirá la rama con `git branch --show-current`. Si es `main`, actualizala con `git pull` y creá otra: `git switch -c <tipo>/<tema>` (por ejemplo `diseno/modo-oscuro` o `pieza/soporte-celular`).
- A producción se llega solo por pull request, y el merge lo hace Hugo.
- No hagas push si Hugo no lo pidió.
- El repo es público y GitHub Pages sirve todo lo que hay adentro. Nada de contraseñas, claves, datos de clientes ni fotos originales.

## Cómo se trabaja

1. Rama nueva.
2. El cambio, delegado al subagente que corresponda.
3. `probador` corre las pruebas y mira las capturas. Si falla, vuelve a quien hizo el cambio.
4. `revisor` lee el diff.
5. Hugo lo ve en http://localhost:8000 y da el visto bueno.
6. Hugo escribe `/publicar`.

Para un cambio de una línea no hace falta pasar por todos: hacelo directo y corré las pruebas.

## Quién hace qué

| Subagente | Se ocupa de | Escribe en |
| --- | --- | --- |
| `frontend` | HTML, CSS y JavaScript | `index.html`, `css/`, `js/` |
| `contenido` | Textos y datos de las piezas | `data/`, textos de `index.html`, `README.md` |
| `fotos` | Fotos y videos | `media/`, `scripts/`, `data/modelos.json` |
| `documentador` | Que Hugo pueda estudiar el código | `docs/` |
| `probador` | Probar en un navegador real | nada, solo informa |
| `revisor` | Buscar errores en el diff | nada, solo informa |

No lances en paralelo dos subagentes que escriban en los mismos archivos. Cada uno arranca sin ver esta conversación: pasale el pedido completo, la rama y los archivos.

## Comandos

```bash
python -m http.server 8000      # ver la web en http://localhost:8000
python pruebas/validar.py       # catálogo, fotos y links (no instala nada)
python pruebas/navegador.py     # abre la web en Chromium, la usa y saca capturas
```

Si `python` no existe, probá con `python3` o `py`.

## Convenciones

- Todo en español rioplatense: textos, comentarios, nombres de clases, variables y commits.
- El código está comentado para que Hugo lo estudie. Explicá el porqué, no lo obvio.
- Sin frameworks ni librerías nuevas sin consultarlo antes.
- Clases CSS en BEM (`tarjeta__foto--alterna`). Colores y medidas, con las variables de `css/estilos.css`.
- Solo `js/datos.js` sabe de dónde vienen los datos.
- Rutas siempre relativas (`css/estilos.css`, no `/css/estilos.css`).
- Datos en pantalla con `textContent`, nunca con `innerHTML`.
- Los textos los firma Hugo: tienen que sonar a él, naturales y sin tono de folleto. No inventes materiales, medidas, ventas ni clientes. Si falta un dato, preguntalo.
