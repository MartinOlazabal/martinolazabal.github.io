// El tema sigue al del sistema. Va en el <head>, antes de dibujar, para que no haya un destello.
const oscuro = matchMedia("(prefers-color-scheme: dark)");
const aplicarTema = () => { document.documentElement.dataset.tema = oscuro.matches ? "oscuro" : "claro"; };
aplicarTema();
oscuro.addEventListener("change", aplicarTema);
