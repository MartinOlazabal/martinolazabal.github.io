# Panel de fotos

Una página aparte, con login, para subir fotos y crear piezas sin tocar el código. Cuando publicás, el panel hace un commit en este repo y GitHub Pages actualiza la web solo.

## Cómo funciona

```
Tu navegador                 El panel (Cloudflare Worker)          GitHub
─────────────                ────────────────────────────          ──────
Entrar con GitHub  ───────►  arma state + PKCE  ────────────────►  escribís tu contraseña ACÁ
                             ¿es el usuario 82739637?  ◄─────────  vuelve con un código
cookie cifrada     ◄───────  sí: abre la sesión (8 horas)
achica las fotos
Publicar           ───────►  revisa sesión y archivos  ─────────►  un commit en main
```

El sitio es estático: todo su código se puede leer, así que un login hecho ahí adentro se podría saltear. Por eso el control está en un servidor aparte.

### Las buenas prácticas que aplica

| Práctica | Dónde verla |
| --- | --- |
| La contraseña nunca pasa por el panel: la maneja GitHub, con tu verificación en dos pasos | `src/index.js` → `entrar` |
| OAuth con `state` y PKCE, para que nadie pueda robar o falsificar el ingreso | `entrar` y `vuelta` |
| Un solo administrador, comprobado en el servidor en cada pedido | `sesionAdmin` |
| Sesión cifrada (AES-GCM) en una cookie `HttpOnly`, `Secure`, `SameSite=Strict`, que vence | `src/sesion.js` |
| El token de GitHub nunca llega al JavaScript de la página, y se anula al salir | `anularToken` |
| Permiso mínimo: solo archivos y solo este repo | la GitHub App |
| Freno a pedidos desde otras páginas (CSRF) | `exigirMismoOrigen` |
| El servidor revisa todo lo que llega, incluidos los bytes de cada foto | `src/catalogo.js`, `src/webp.js` |
| Content-Security-Policy: solo corre el código propio | `publico/_headers` |
| Las claves van en Cloudflare, nunca en el repo | más abajo |

Para leer más: [RFC 10017, OAuth para aplicaciones de navegador](https://www.rfc-editor.org/rfc/rfc10017.html).

## Ponerlo a andar (una sola vez)

Los nombres de los botones pueden cambiar un poco con el tiempo.

### 1. Publicar el servidor en Cloudflare

1. Creá una cuenta gratis en <https://dash.cloudflare.com/sign-up> y activá la verificación en dos pasos.
2. Entrá a **Workers & Pages → Create application** y elegí **GitHub**. Dale acceso solo a `martinolazabal.github.io`.
3. Elegí ese repo y completá:
   - nombre del proyecto: `hmobprods-panel` (tiene que ser igual al `name` de `wrangler.jsonc`);
   - rama: `main`;
   - carpeta raíz (*Root directory* o *Path*, puede estar en las opciones avanzadas): `panel`.
4. Tocá **Save and Deploy**. Al terminar te da una dirección que termina en `.workers.dev`. Guardala en favoritos: es tu panel.
5. Opcional: en **Settings → Build → Build watch paths**, dejá solo `panel/*`. Así no se vuelve a instalar cada vez que subís una foto.

### 2. Crear la GitHub App

1. Abrí tu panel. Va a decir "Falta un paso" y te da un link al formulario de GitHub ya completado.
2. Revisá que el único permiso sea **Contents: Read and write** y que **Expire user authorization tokens** esté marcado. Tocá **Create GitHub App**. Si el nombre está ocupado, poné otro.
3. Copiá el **Client ID**.
4. Tocá **Generate a new client secret** y copialo. GitHub lo muestra una sola vez.
5. En **Install App**, instalala en tu cuenta con **Only select repositories** y elegí solo `martinolazabal.github.io`.

### 3. Cargar las dos claves

En Cloudflare, dentro de `hmobprods-panel`, entrá a **Settings → Variables and Secrets** y agregá dos de tipo **Secret**:

- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`

Guardá con **Deploy**, recargá el panel y tocá **Entrar con GitHub**.

> El client secret es como una contraseña. Va solo en Cloudflare: ni en el repo, ni en un chat, ni en un mail.

## Si algo sale mal

- **Se filtró el client secret, o tenés dudas:** en la GitHub App generá uno nuevo, cargalo en Cloudflare y borrá el viejo. Se cierran todas las sesiones.
- **"GitHub no dio permiso":** falta instalar la GitHub App en el repo (paso 2.5).
- **Subiste una foto equivocada:** cada publicación es un commit, así que se puede deshacer con `git revert`. Ojo: la foto sigue en el historial.

## Costo

Entra en el plan gratis de Cloudflare Workers, que incluye [100.000 pedidos por día](https://developers.cloudflare.com/workers/platform/limits/). Subir una foto usa dos.

## Probarlo en tu compu

```bash
cd panel
npm install
npm test        # las pruebas usan un GitHub de mentira: no tocan tu repo
```
