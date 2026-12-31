# Puesta en marcha, paso a paso

Guía para alguien que nunca publicó una aplicación web. La app funciona sola: no
necesita Supabase, usuario ni contraseña.

## Publicarla la primera vez

1. En **github.com**, arriba a la derecha: **+** → **New repository**.
2. Nombre `app-pastoril`, **Public**, y **Create repository**.
3. Tocá **uploading an existing file**.
4. Abrí la carpeta `app-pastoril` en la computadora, **Ctrl+A**, y arrastrá todo
   a esa página. Va el contenido, no la carpeta, y las carpetas de adentro se
   arrastran enteras. *Choose your files* no sirve: no toma carpetas.
5. Esperá a que cargue y tocá **Commit changes**.
6. **Settings** → **Pages**. En **Source**, *Deploy from a branch*. En **Branch**,
   `main` y `/ (root)`. **Save**.
7. En un par de minutos, al recargar esa página, aparece la dirección:
   `https://TUUSUARIO.github.io/app-pastoril/`

## Subir una versión nueva

En el repositorio, **Add file** → **Upload files**, arrastrá otra vez todo el
contenido de la carpeta y **Commit changes**. Los archivos nuevos reemplazan a los
viejos. Lo que cargaste en cada dispositivo no se toca. La versión nueva puede
tardar unos minutos en aparecer: si no la ves, cerrá la app y volvé a abrirla.

## Dónde quedan los datos

- En el navegador donde los cargaste. Otro teléfono, otra computadora u otro
  navegador empiezan vacíos, aunque entren por el mismo enlace.
- En el iPhone, la app abierta desde el ícono de inicio y la abierta en Safari
  guardan por separado. Usá siempre el ícono.
- **La app no guarda otra copia sola.** Si borrás el ícono o los datos del sitio, o
  perdés el teléfono, se pierde lo cargado. No uses una ventana privada y guardá
  una copia cada tanto.
- Si cambiás el nombre del repositorio o de usuario, cambia la dirección y la app
  aparece vacía. Antes de cambiarlo, guardá una copia.

## Guardar una copia o pasarla a otro dispositivo

1. Tocá **Copia** → **Guardar una copia**. En el iPhone se abre el menú de
   compartir: mandátela por WhatsApp o correo, o elegí *Guardar en Archivos*. En la
   computadora queda en Descargas.
2. En el otro dispositivo, guardá el archivo, abrí la app y tocá **Copia** →
   elegí el archivo → **Cargar la copia**. Si la app está vacía, usá **Traer lo
   cargado en otro dispositivo**.

Se suma a lo que ya hay y no borra nada. Si algo está en los dos lados, queda lo
último que se cambió. No es automático: hay que hacerlo cada vez que quieras pasar
los cambios. No subas ese archivo a GitHub, porque el repositorio es público.

---

# Más adelante: compartir los datos con Supabase

Lo que sigue **no hace falta para usar la app**. Es para cuando quieras ver lo
mismo en varios dispositivos. Además de estos pasos, hay que poner
`CON_SERVIDOR = true` en `js/modo.js`.

---

## Primero: cómo encaja todo

El sistema tiene **dos mitades separadas** que no se tocan entre sí salvo por
dos líneas de texto.

**Mitad 1: la base de datos.** Vive en Supabase, en la nube. Guarda los
establecimientos, los lotes, las parcelas, los rodeos y los eventos. Es lo que
hace que lo que cargás en el celular aparezca en la computadora. **Ya la
terminaste**: eso fueron las cinco migraciones.

**Mitad 2: la aplicación.** Son los archivos HTML, CSS y JavaScript. Es lo que
ves y tocás. No se "instala" en ningún lado: es una página web que el navegador
descarga y ejecuta.

**Dónde va cada cosa:** los archivos **no van a Supabase**. Supabase guarda
datos, no páginas. Los archivos van a cualquier lugar que sepa servir páginas
web; lo más práctico y gratis es GitHub Pages.

**El puente entre las dos mitades** son dos líneas en `js/config.js`: la
dirección de tu proyecto de Supabase y su clave pública. Nada más. Sin eso, la
app no sabe a qué base conectarse.

```
   TU COMPUTADORA / CELULAR              LA NUBE
   ┌──────────────────────┐          ┌──────────────┐
   │  navegador           │          │   Supabase   │
   │  (la app corre acá)  │ ───────► │ (los datos)  │
   └──────────────────────┘          └──────────────┘
            ▲                          las 5 migraciones
            │                          ya corrieron acá
   los archivos se bajan
   de GitHub Pages
```

---

## Paso 1 · Descomprimir la carpeta

1. Descomprimí `app-pastoril.zip` en un lugar que encuentres fácil: Documentos
   está bien.
2. Te queda una carpeta `app-pastoril` con esto adentro:

```
app-pastoril/
├── index.html       ← la página principal
├── manifest.webmanifest
├── sw.js
├── css/             ← los estilos
├── js/              ← el código
├── datos/iconos/    ← los marcadores del mapa
├── supabase/        ← las cinco migraciones (ya las corriste)
├── docs/            ← esta guía y las demás, para vos
└── pruebas/         ← pruebas automáticas, no hacen falta para usar la app
```

**Lo único importante acá: no muevas archivos de lugar ni los saques de sus
subcarpetas.** El código busca `js/main.js`, `css/base.css` y así. Si los
juntás todos sueltos, deja de funcionar.

Para que la app funcione hacen falta `index.html`, `manifest.webmanifest`,
`sw.js`, `css/`, `js/` y `datos/`. Las otras tres (`supabase/`, `docs/` y
`pruebas/`) son material de referencia: no se usan en ejecución, pero tampoco
molestan y conviene subirlas igual, así tenés todo junto en un solo lugar.

---

## Paso 2 · Terminar la configuración en Supabase

Son dos cosas, las dos en el panel de Supabase.

### 2.a Permitir que se puedan crear cuentas

1. Menú izquierdo: **Authentication**.
2. **Sign In / Providers**. Verificá que **Email** esté activado.
3. Buscá la opción **Confirm email** y **desactivala** por ahora. Así podés
   crear tu usuario y entrar en el momento, sin esperar un correo. Cuando la app
   esté en uso de verdad conviene volver a activarla.

> **Hacé esto antes de crear la primera cuenta.** En los proyectos alojados
> viene activado por defecto, y desactivarlo después **no confirma las cuentas
> que ya existen**: el ingreso mira la columna `email_confirmed_at` de cada
> usuario. Si ya creaste una cuenta y te quedó sin confirmar, abajo está cómo
> desbloquearla.

### 2.b Copiar las dos credenciales

1. **Settings** (el engranaje, abajo a la izquierda) → **API Keys**.
2. Copiá la **publishable key**. Es un texto que empieza con `sb_publishable_`.
   - **No** copies la que dice *secret* ni *service_role*: esa saltea toda la
     seguridad y nunca va en la app.
3. Necesitás también la **URL del proyecto**. Está en **Settings → Data API**,
   en el recuadro que dice **Project URL**, y tiene esta forma exacta:

   ```
   https://abcdefghijk.supabase.co
   ```

   **Que no lleve nada después de `.co`.** En esa misma pantalla Supabase
   muestra también el endpoint de la API REST, que es la misma dirección pero
   terminada en `/rest/v1`. Si copiás esa, al crear la cuenta vas a ver el error
   *Invalid path specified in request URL*, porque los pedidos de autenticación
   terminan yendo al lugar equivocado. La app ahora recorta sola la dirección si
   te pasa, pero conviene pegarla bien de entrada.

Dejá las dos a mano, las vas a pegar en el paso siguiente.

---

## Paso 3 · Pegar las credenciales en la app

1. Entrá a la carpeta `app-pastoril`, después a `js`, y abrí **`config.js`**.
   - En Windows: clic derecho → *Abrir con* → **Bloc de notas**.
   - En Mac: clic derecho → *Abrir con* → **TextEdit**.
2. Vas a ver estas dos líneas:

```js
const URL_CRUDA = 'https://TU-PROYECTO.supabase.co';
const CLAVE_CRUDA = 'TU-CLAVE-PUBLICA';
```

3. Reemplazá lo que está **entre las comillas** por lo tuyo. Que quede así:

```js
const URL_CRUDA = 'https://abcdefghijk.supabase.co';
const CLAVE_CRUDA = 'sb_publishable_AbCd1234EfGh5678';
```

4. **Guardá** el archivo (Ctrl+S o Cmd+S).

Cuidados: no borres las comillas ni el punto y coma del final, y no le cambies
el nombre al archivo. Tiene que seguir llamándose `config.js`.

---

## Paso 4 · Publicar la app en GitHub Pages

Esto la deja andando en una dirección de internet, que es lo que te permite
usarla desde el celular y la computadora al mismo tiempo. Es gratis y no hace
falta instalar nada.

1. Entrá a **github.com** y creá una cuenta, si no tenés.
2. Arriba a la derecha, el **+** → **New repository**.
3. Completá:
   - **Repository name**: `app-pastoril`
   - **Public** (tiene que ser público: en el plan gratuito, GitHub Pages solo
     funciona en repositorios públicos)
   - No marques nada más.
   - **Create repository**.
4. En la pantalla que aparece, buscá el enlace **uploading an existing file**.
5. **Abrí** la carpeta `app-pastoril` en tu computadora, **seleccioná los 10
   elementos que hay adentro** (Ctrl+A o Cmd+A) y **arrastralos** a la ventana
   del navegador, todos juntos de una vez.

   Lo que tenés que seleccionar es esto, carpetas enteras incluidas:

   ```
   README.md              index.html             sw.js
   manifest.webmanifest   css/                   js/
   datos/                 docs/                  supabase/
   pruebas/
   ```

   Tres cosas importantes:
   - **Las carpetas se arrastran enteras**, sin abrirlas. GitHub conserva la
     estructura interna solo.
   - **Tiene que ser arrastrando.** El botón *choose your files* abre el
     selector de archivos, que no deja elegir carpetas. Por eso hay que
     arrastrar.
   - Arrastrá **el contenido**, no la carpeta `app-pastoril` entera. Si
     arrastrás la carpeta, todo queda un nivel más abajo y la dirección final
     te queda `.../app-pastoril/app-pastoril/`.

   Esperá a que termine. Son más de 60 archivos y tarda un par de minutos.
6. Abajo, botón verde **Commit changes**.
7. Arriba, pestaña **Settings** → menú izquierdo, **Pages**.
8. En *Build and deployment*, en **Source** elegí **Deploy from a branch**; en
   **Branch** elegí **main** y la carpeta **/ (root)**. **Save**.
9. Esperá uno o dos minutos y recargá esa página. Arriba va a aparecer la
   dirección, con esta forma:

```
https://TUUSUARIO.github.io/app-pastoril/
```

### 4.b Avisarle a Supabase cuál es esa dirección

1. Volvé a Supabase: **Authentication → URL Configuration**.
2. En **Site URL** pegá la dirección de arriba.
3. En **Redirect URLs**, **Add URL**, y pegá la misma.
4. Guardá.

### Sobre que el repositorio sea público

Tu clave publicable va a quedar a la vista de cualquiera, y está bien: es
pública por diseño. Sin usuario y contraseña, con esa clave sola no se ve ni una
fila, porque las políticas de seguridad que cargaste en `02-seguridad.sql`
filtran todo por establecimiento y por miembro. Lo que nunca tiene que estar ahí
es la clave secreta.

### Si después tenés que corregir `config.js`

No hace falta volver a subir todo. En GitHub, entrá a la carpeta `js`, hacé clic
en `config.js`, después en el **lápiz** de arriba a la derecha, corregís la línea
ahí mismo y **Commit changes**. En un minuto la dirección publicada se actualiza
sola. Después recargá la app con **Ctrl+F5** (Cmd+Shift+R en Mac) para saltear
la caché.

---

## Paso 5 · Primer uso

1. Abrí `https://TUUSUARIO.github.io/app-pastoril/`.
2. **Crear una cuenta** con tu correo y una contraseña. Después ingresá.
3. La app te va a pedir que crees el primer **establecimiento**: nombre, zona
   (Semiárido central para San Luis) y año climático. Quien lo crea queda como
   administrador.
4. Ahora podés:
   - **+ Lote** y dibujar sobre el mapa: un clic por vértice, doble clic o Enter
     para cerrar. Mientras dibujás te va mostrando las hectáreas.
   - **Importar** si ya tenés los lotes en GeoJSON o KML de Auravant o QGIS.
   - **+ Parcela** para dividir un lote.
   - **+ Aguada** y **+ Callejón**.
   - **+ Rodeo**, y después tocar una parcela y **Mover un rodeo acá**.

Para probar la sincronización: abrí la misma dirección en el celular, ingresá
con el mismo usuario y mové un rodeo en una de las dos pantallas. Tiene que
aparecer en la otra en un par de segundos.

---

## Si preferís probarla en tu computadora antes de publicarla

**No alcanza con hacer doble clic en `index.html`.** Esta app está partida en
módulos de JavaScript, y por seguridad el navegador no los carga cuando el
archivo se abre directo del disco: la pantalla queda en blanco. A diferencia de
otras aplicaciones de un solo archivo, esta necesita un servidor.

Hay que levantar uno, que es una línea:

- **Windows**: abrí la carpeta `app-pastoril`, hacé clic en la barra de
  direcciones del Explorador, escribí `cmd` y Enter. En la ventana negra:
  ```
  python -m http.server 8000
  ```
- **Mac**: abrí Terminal, escribí `cd ` (con el espacio), arrastrá la carpeta a
  la ventana, Enter, y después:
  ```
  python3 -m http.server 8000
  ```

Después entrá a `http://localhost:8000`. Para cortarlo, Ctrl+C.

Si dice que no encuentra `python`, no lo tenés instalado: publicá en GitHub
Pages, que no necesita nada.

---

## Si creaste la cuenta y no te deja entrar

Pasa cuando *Confirm email* estaba activado al momento de crearla. Primero
mirá en qué estado está: **Authentication → Users**, buscá tu correo y fijate
la columna de confirmación.

**Salida 1, la limpia:** revisá tu casilla (y la carpeta de correo no deseado).
Supabase te mandó un correo de confirmación; tocás el enlace y listo, ya podés
ingresar.

**Salida 2, si el correo no llegó:** desactivá *Confirm email* como dice el paso
2.a, y después confirmá a mano la cuenta que ya tenés. Andá al **SQL Editor** de
Supabase — el mismo donde corriste las migraciones — y ejecutá esto, cambiando
el correo por el tuyo:

```sql
update auth.users
   set email_confirmed_at = now()
 where email = 'tucorreo@ejemplo.com'
   and email_confirmed_at is null;
```

Tiene que decir *Success*. Después ingresás normalmente con ese correo y esa
contraseña.

Con *Confirm email* desactivado, las cuentas que crees de ahí en más entran
directo, sin este paso.

---

## Qué hacer si algo no anda

| Qué ves | Qué es |
|---|---|
| "Falta configurar Supabase" | El paso 3 no quedó guardado, o quedó algún `TU-PROYECTO` sin reemplazar |
| Pantalla en blanco | Abriste `index.html` con doble clic en vez de por un servidor |
| "Tu proyecto pide confirmación" al crear la cuenta | Normal si *Confirm email* está activado: abrí el correo, o mirá la sección de arriba |
| "La cuenta existe pero el correo no está confirmado" | Mirá la sección "Si creaste la cuenta y no te deja entrar" |
| Cambiás un archivo y la app sigue igual | Caché del service worker: F12 → Application → Service Workers → Unregister, y Clear site data |
| "Invalid path specified in request URL" | La `URL_CRUDA` tiene una ruta de más (`/rest/v1`, una barra final, o es el enlace del panel). Dejala cortada después de `.co` |
| "En js/config.js pusiste la clave SECRETA" | Copiaste la *secret key* en vez de la *publishable key*. Volvé al paso 2.b |
| El mapa carga pero no aparece nada | Es normal al principio: todavía no hay lotes. Usá **+ Lote** |
| 404 en la dirección de GitHub | Todavía no terminó de publicar, o arrastraste la carpeta en vez de su contenido |
