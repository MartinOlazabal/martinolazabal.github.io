---
name: publicar
description: Prueba, revisa y sube la rama actual para abrir el pull request hacia main.
disable-model-invocation: true
---

Hugo quiere publicar lo que hay en la rama actual. $ARGUMENTS

1. Si estamos en `main`, frená: los cambios van en otra rama. Si todavía no hay commits propios, ofrecé moverlos con `git switch -c`.
2. Lanzá en paralelo `probador` y `revisor`. Si alguno encuentra algo que hay que arreglar, mostralo y frená.
3. Mostrá `git status --short`. Agregá al commit solo los archivos de este cambio, por nombre. Mensaje corto, en español y en primera persona, como los que ya tiene el repo.
4. Subí la rama: `git push -u origin <rama>`. Nunca a `main` y nunca con `--force`.
5. Pasale a Hugo el link para abrir el pull request, con un título y una descripción listos para pegar:
   `https://github.com/MartinOlazabal/martinolazabal.github.io/compare/main...<rama>?expand=1`
6. Recordale que la web cambia recién cuando él aprieta **Merge**, y que espere el tilde verde de las pruebas. No hagas el merge vos.
