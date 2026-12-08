# Changelog: wp-manual

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado semántico por skill; la versión vive en `metadata.version` de `SKILL.md`.

## [1.3.1] - 2026-12-08

### Corregido
- **Encabezado de las hojas juntadas (horizontal).** Antes mostraba solo los números («Prueba ACF · 02 · 03») y el cliente no sabía qué secciones eran. Ahora usa el mismo formato que una hoja suelta, con todas sus secciones: «Prueba ACF · 02 General · 03 Hero». Siempre queda en una línea. Si no entra, se acorta primero el nombre más largo, palabra por palabra y con «…» (nunca termina en «de», «y» y similares), y después las palabras sueltas, hasta 6 letras. Solo como último recurso quedan los números. El nombre completo sigue en el título de cada franja. Pasa en cualquier hoja juntada, con pestañas o sin ellas.

## [1.3.0] - 2026-12-08

### Agregado
- **Pantalla con pestañas de `wp-acf` 1.14.0** (una pestaña por sección a la izquierda): `capture.mjs` hace clic en la pestaña de cada sección antes de numerarla y capturarla, y las capturas de las reglas generales (campo obligatorio, filas, imagen) buscan en todas las pestañas. Sin pestañas (pantalla clásica, proyectos anteriores) todo sigue igual.
- «Cómo llegar» de un capítulo con pestañas explica que hay una pestaña por sección y que los cambios de todas se guardan juntos con **Actualizar**. Los borradores ya escritos conservan su texto. El inventario marca el capítulo con `tabs: true`.

## [1.2.0] - 2026-12-01

Lo aprendido en el manual de Lumenti, donde hicieron falta dos scripts propios del tema para envolver la skill. Con 1.2.0 sale el mismo manual sin ellos: 90 páginas, 14 hojas con secciones juntas y 0 solapes.

### Agregado
- **Juntar por defecto, de 2 a 4 secciones:** en horizontal, `build.mjs` junta en una hoja 2, 3 o 4 secciones seguidas del mismo capítulo, en franjas. Mide el alto mínimo de cada franja (el texto con su título entra; el admin queda de al menos max(380, la mitad de min(ancho, 940)) y la web de 300 px), apila la web más angosta que el admin si hace falta (k = 1 … 0,4) y reparte cada tramo con programación dinámica: menos hojas y, si empatan, la hoja más vacía lo más llena posible. Cada franja lleva el nombre de su sección (la cabecera de la hoja solo muestra los números). `--sin-juntar` lo apaga; `--juntar` se acepta igual. `revision-<formato>.json` trae el alto mínimo e ideal de cada franja (`medidas`).
- **Opciones de un listado** (Archivo de post, Archivo de especialista: la opción cuelga del menú de un tipo de contenido o su slug dice «archivo»): «Así se ve en la web» se toma en la página de ese listado (página de entradas o archivo del tipo), con el selector de la plantilla de la sección, no del header del sitio. «Cómo llegar» dice «Aquí se editan los textos de la página **<listado>**».
- **`- **Web URL:**`** en una sección del borrador: la página donde se ve, si no es la del capítulo (una URL, una ruta o `perfil` / `primero` = el primer elemento publicado del listado). Se conserva al regenerar.
- **Campos agregados por código** (`acf_add_local_field`, `acf_add_local_field_group` fuera de `acf-json/`): aparecen en «Sin cubrir» (init, status, check y reporte) para escribirlos a mano en el borrador.
- **`MANUAL_URL` con `/wp-admin` o `/wp-login.php`:** se limpia a la dirección del sitio y `init`, `status` y `capture` avisan (antes el login fallaba con un timeout poco claro).

### Cambiado
- **Botón según la pantalla:** en las páginas de opciones el recordatorio dice «Guardar cambios»; en páginas y contenidos, «Actualizar». La regla «Guardar los cambios» lo menciona si hay opciones, y «Lo que no se edita» nombra la opción general, no la de un listado.
- **Diseño:** el recordatorio va sin cuadro, en gris (15 px, `#8a8a8a`); las capturas y «Sin captura» llevan un borde gris claro (1,5 px `#c8c8c8`). La línea negra queda para la cabecera de la hoja y entre franjas.
- **`extra-envios.md` sin «Qué conviene saber»** (ocupaba una hoja sola): lo esencial va en la nota de «Cómo llegar» (quién ve el menú, qué hacer con «Correo no enviado» y dónde están los correos de los formularios, cómo borrar un envío). La frase de adjuntos solo sale si algún formulario tiene campo de archivo.
- **«Así se ve en la web» con 40 px de margen** arriba y abajo (los títulos grandes sobresalen de su caja y salían cortados), sin pasar de una pantalla.

### Corregido
- **Falsos errores «este campo no acepta resaltado»** (40 en Lumenti, 0 ahora): el inventario sigue las variables (también las de un bucle, como un título partido en líneas), las piezas que la sección llama con `get_template_part(…, $args)` (aunque los args vengan en una variable; hasta 3 niveles) y los `$args` dentro de la pieza. Como sigue siendo una lectura aproximada del PHP, pasa de error a **aviso**: `build.mjs` ya no pide `--force`. «la barra de arriba» y las `**negritas**` ya no cuentan como resaltado.
- **Selector web de una sección impresa por una pieza** desde una plantilla de primer nivel (`home.php` con `get_header` o `<main>`): se usa la etiqueta raíz de la pieza que viene después del `get_field`, no el `<main>` de la plantilla.
- **«Campos de WordPress» ilegible con un artículo largo:** se ocultan ACF, Yoast, `#advanced-sortables` y las cajas que no son de WordPress (también las taxonomías propias de la columna derecha), y el editor baja a 220 px.
- **Capturas de admin altísimas** (un repeater con un WYSIWYG largo: 1872 × 2372 en Lumenti): los editores WYSIWYG de ACF bajan a 120 px y cada lista muestra la fila 1 abierta, la 2 cerrada y una línea «+ N filas más».

## [1.1.0] - 2026-11-11

Correcciones que salieron al hacer el manual de Copam con 1.0.0.

### Agregado
- **`build.mjs --juntar`:** dos secciones cortas seguidas del mismo capítulo van en una hoja, en dos franjas, solo si el texto cabe, el admin queda de 380 px o más (y de al menos la mitad de su ancho) y la web de 300 px o más. La cabecera queda «Capítulo · 01 X · 02 Y», el aviso «Actualizar» va una vez y se renumeran las hojas y el índice. Solo horizontal (en Copam: de 175 a 164 páginas).
- **Capítulos extra** (`extra-<nombre>.md`, `- **Tipo:** extra`): escritos a mano, con sus secciones y números, al final del manual. Cada sección indica su captura: `- **Admin:**` (URL del admin; `#primero` abre el primer elemento de la lista) con `- **Selector:**` opcional, o `- **Captura:**` con una imagen propia. Sin captura, la sección es una hoja de solo texto.
- **Envíos de `wp-form`:** si el tema guarda los envíos (`inc/forms-entries.php`), `init.mjs` crea `extra-envios.md` ya redactado y lo propone; `status.mjs` y `check.mjs` lo mencionan.
- **`- **Incluir:** no`** en un borrador quita ese capítulo (por ejemplo «Menús y logo» si el cliente no lo administra). `init.mjs` lo conserva y el reporte lo muestra como omitido.
- **Regla general fija «Lo que no se edita en cada página»:** las migas de pan son fijas y el encabezado y el pie se editan en la página de opciones. Reemplaza la nota que se repetía en cada capítulo; `check.mjs` avisa si una nota se repite en 3 capítulos o más.
- **Capturas lisas:** `capture.mjs` detecta una captura de un solo color (falla de pintado en listas altas del admin, o un elemento web todavía invisible), la repite una vez y, si sigue lisa, la marca en `mapa.json`. `check.mjs` la da como error.
- **Revisión de solapes:** `build.mjs` mide cada hoja antes de imprimir y lista las imágenes que pisan el texto o se salen de la hoja (`solapes` y `salida/revision-<formato>.json`, que `check.mjs` también lee).
- `--bloquear <parte-de-url,…>` y `MANUAL_BLOQUEAR` en `.env.manual` para no cargar terceros durante las capturas.

### Corregido
- **Captura web en blanco** de elementos sticky o con animación de entrada (índice lateral): sin animaciones ni transiciones, el elemento sticky o fixed pasa a `position: static`, lo que quedó invisible (opacidad ~0) se muestra sin desplazamiento, y la foto es del elemento (`locator.screenshot`), no un recorte de la página completa.
- **Selector web por posición equivocado:** la sección se busca por la raíz de su plantilla (`id`, atributo `data-` o clase) y, si no, por su posición entre las `section` de primer nivel de `<main>`, aunque estén dentro de un `div`. Avisa si dos secciones caen en el mismo elemento.
- **Barras invertidas visibles en el PDF:** `inline()` respeta los escapes de Markdown (`\*`, `\|`, `\~`…), así `**\*asteriscos\***` sale en negrita con sus asteriscos.
- **«Cómo llegar» de una página** nombra el botón: «Busca **X** en la lista y haz clic en **Editar** (aparece al pasar el mouse sobre el nombre).»
- **Fecha de la portada opcional:** `init.mjs` la deja vacía y, vacía, no se imprime ni deja una línea de más.
- **Imagen «Así se ve en la web» chica o encima del texto:** en horizontal va debajo del admin si este queda de 560 px o más; si no, bajo el texto si cabe con 420 px o más; si no, al lado, sin pasar los 940 px de la columna.
- **`--playwright-from` sin capa extra:** `playwright-core` funciona tal cual (exportación CommonJS); lo que no es GET recibe un 403 local en vez de cancelarse, para que la espera de red no se cuelgue; reCAPTCHA, hCaptcha y Turnstile reciben una respuesta vacía.

## [1.0.0] - 2026-11-08

### Agregado
- **Manual de administración del cliente en PDF**, armado desde `acf-json/`, la lista de páginas (`inc/acf/paginas.php` o `specs/_index.md`) y las plantillas. Nace del piloto con la página Inicio de copam.
- **Capítulos:** login, reglas generales (guardar, obligatorios, filas, imágenes, cada una con su captura), páginas de opciones, una parte por página (las que comparten grupo van juntas), entradas y tipos de contenido (campos de WordPress + sus grupos), menús y logo.
- **Una hoja por sección:** captura del admin con cada campo numerado (1, 2… 7.1, 2.5.1), filas extra plegadas y sin la ayuda gris, más grande que la referencia web (máximo una pantalla). Al lado o debajo, el resumen y el texto de cada número.
- **Dos formatos:** horizontal 16:9 y vertical A4 (en vertical, las imágenes ocupan el alto que deja el texto). Portada y separadores negros con los logos NERD; tipografía Archivo Black + Inter incluida en la skill.
- **Borradores revisables** en `specs/manual/<capítulo>.md`: `init.mjs` los crea con la numeración y conserva los textos al volver a correrlo.
- **`check.mjs`:** textos que faltan, sin cantidad de caracteres, recomendación uniforme de imágenes («hasta 2000 px en el lado más largo»), resaltado solo donde la plantilla usa `<prefijo>_highlight`.
- **`capture.mjs` de solo lectura:** el navegador bloquea todo envío salvo el login. Usa Edge o Chrome instalados y `playwright-core` del proyecto o de `--playwright-from`.
- **`.env.manual`** en la raíz del proyecto (creado vacío, en `.gitignore`); sin usuario se inicia sesión a mano. Al terminar se recuerda borrarlo.
- **`reporte.pdf` aparte** para el equipo: capítulos, capturas, lo que no se cubrió y por qué, errores y avisos.
- `--out` y `--env` para trabajar sin escribir nada en el tema.
- `COBERTURA.md` con lo que cubre, lo parcial y lo pendiente.
