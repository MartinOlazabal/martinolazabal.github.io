# Entorno de trabajo

Cómo hacer cambios en la web sin que nadie vea algo a medio terminar.

## La idea

GitHub Pages publica lo que hay en `main`. Mientras el cambio esté en otra rama, la web publicada no se entera.

```
rama nueva → cambio → pruebas → verlo en localhost → pull request → merge a main → publicado
```

## Preparar la compu (una sola vez)

Hacen falta Git, Python y [Claude Code](https://code.claude.com/docs). Desde la carpeta del repo:

```bash
pip install -r pruebas/requirements.txt
python -m playwright install chromium
```

Playwright es lo que maneja el navegador de las pruebas. La web no lo necesita para funcionar.

## Hacer un cambio con Claude Code

1. Abrí Claude Code **en la carpeta del repo**. Si lo abrís en otra, no encuentra los subagentes.
2. Pedí el cambio normalmente: *"quiero agregar modo oscuro"*. Las reglas de `CLAUDE.md` hacen que cree una rama y le pase el trabajo a quien corresponde. También podés elegir vos: *"que `contenido` reescriba el resumen del banderín"*.
3. `/probar` corre las pruebas y te deja la web en <http://localhost:8000>.
4. `/publicar` prueba, revisa, sube la rama y te da el link del pull request.
5. En GitHub, esperá el tilde verde y apretá **Merge pull request**. En un par de minutos está publicado.

## Los subagentes

Cada archivo de `.claude/agents/` es un rol. Arriba tiene el nombre, cuándo usarlo y qué herramientas puede tocar; abajo, sus instrucciones. Cada uno trabaja con su propio contexto: no ve la charla principal y devuelve solo un informe.

| Rol | Qué hace | ¿Modifica? |
| --- | --- | --- |
| `frontend` | HTML, CSS y JavaScript | Sí |
| `contenido` | Textos y datos de las piezas | Sí |
| `fotos` | Prepara fotos y videos, cuida la privacidad | Sí |
| `documentador` | Mantiene `docs/` y explica el código | Sí |
| `probador` | Usa la web en un navegador y mira las capturas | No |
| `revisor` | Busca errores en el cambio | No |

Los que prueban y revisan están separados de los que escriben para que nadie se corrija a sí mismo. No tienen las herramientas de edición, pero sí la terminal: que no toquen archivos desde ahí es una instrucción, no un bloqueo.

Para sumar un rol, creá otro `.md` en esa carpeta con el mismo formato y agregalo a la tabla de `CLAUDE.md`. Cuando llegue la API con FastAPI, por ejemplo, va a tener sentido uno de `backend`.

## Las pruebas

- `python pruebas/validar.py`: que el JSON esté bien, que existan todas las fotos y que ninguna tenga metadatos.
- `python pruebas/navegador.py`: abre la web en tamaño celular, tablet y escritorio. Prueba los filtros, los links directos, el botón Atrás y la tecla Esc, y deja capturas en `pruebas/capturas/`.

GitHub corre las dos en cada pull request (`.github/workflows/pruebas.yml`).

## Qué frena un error

- `.claude/settings.json` hace que Claude pida permiso antes de cada `git push` y le bloquea las formas habituales de subir a `main`. Es una red, no una garantía: solo reconoce el texto del comando, y no te frena a vos en la terminal.
- Para que tampoco se pueda por error desde tu compu, en GitHub entrá a **Settings → Rules → Rulesets**, creá una regla para `main` y activá *Require a pull request before merging* y *Require status checks to pass*, con la prueba `pruebas`.

## Si algo salió mal

- **Todavía no hiciste merge:** la web publicada no cambió. Seguí en la rama o borrala.
- **Ya hiciste merge:** en el pull request, botón **Revert**. Crea otro que deshace el cambio.
