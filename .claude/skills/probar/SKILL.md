---
name: probar
description: Corre las pruebas de la web y deja un servidor local para verla. Usalo cuando Hugo quiera probar o ver los cambios antes de publicar.
---

1. Mostrá en qué rama estamos y qué archivos cambiaron.
2. Pedile al subagente `probador` que pruebe la web. Pasale la rama y un resumen del cambio.
3. Si hay fallas, contalas y proponé el arreglo. No sigas como si nada.
4. Dejá corriendo en segundo plano `python -m http.server 8000` y pasale a Hugo http://localhost:8000, con las dos o tres cosas que conviene que mire. Si el puerto está ocupado, usá otro.
