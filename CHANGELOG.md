# Changelog: carlitos-skills

Cambios del plugin completo. El detalle de cada skill está en `skills/<skill>/CHANGELOG.md`.

## [1.48.1] - 2026-12-16

### Corregido
- `wp-seo` 1.1.1: Herramientas › SEO del tema guarda la frase clave, el título y la descripción de cada término en una sola vez, encima de lo que el término ya tiene. La 1.1.0 los guardaba por separado y Yoast borraba el anterior en cada guardado: solo quedaba la descripción. Se actualiza en cada proyecto con `install.mjs --overwrite` de los cinco archivos de `inc/seo/` y se vuelven a aplicar los términos. Detalle en `skills/wp-seo/CHANGELOG.md`.

## [1.48.0] - 2026-12-16

### Agregado
- `wp-seo` 1.1.0: Herramientas › SEO del tema aplica la frase clave, el título y la descripción de los términos de taxonomía que se indexan, y reconoce la página de entradas (`/blog/`). La auditoría ya no da el falso error de CollectionPage, vuelve a pedir lo que responde 502/503/504 (Local WP saturado) y solo avisa de xmlrpc.php si XML-RPC responde de verdad. Se actualiza en cada proyecto con `install.mjs --overwrite` de los cinco archivos de `inc/seo/` (`install.mjs --check` da la línea). Detalle en `skills/wp-seo/CHANGELOG.md`.

## [1.47.3] - 2026-12-16

### Corregido
- `design-import` 1.20.1: `check.mjs` ya no da el falso error "el valor actual … no aparece en el destino" cuando el "valor actual" lleva los marcadores de color (`* | ~ ^ =`) y la plantilla imprime ese mismo texto con `<prefix>_highlight()`. Solo puede quitar errores y avisos, no agrega ninguno. El ejemplo de `references/campos-acf.md` escapa `\|Callao\|`. Detalle en `skills/design-import/CHANGELOG.md`.
- `wp-acf` 1.14.2: `check.mjs` vuelve a avisar "sigue fijo en la plantilla" cuando el texto fijo lleva marcadores de color, y compara con la carga usando todos los marcadores de `wp-helper`. Detalle en `skills/wp-acf/CHANGELOG.md`.
- `wp-helper` 1.3.2: `install.mjs` toma los marcadores permitidos de la lista común `HIGHLIGHT_MARKERS`, la misma que usan los `check.mjs`. Los helpers PHP no cambian. Detalle en `skills/wp-helper/CHANGELOG.md`.

## [1.47.2] - 2026-12-08

### Corregido
- `wp-acf` 1.14.1: volver a presionar "Cargar contenido inicial" ya no recrea lo que el cliente borró, mandó a la papelera, renombró o quitó (páginas, elementos y categorías de ejemplo, el menú de una ubicación, el logo). Lo editado sigue sin pisarse. Se actualiza en cada proyecto con `install.mjs --overwrite inc/acf/runner.php`. Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.47.1] - 2026-12-08

### Corregido
- `wp-manual` 1.3.1: en el PDF horizontal, el encabezado de una hoja que junta varias secciones dice el número y el nombre de cada una («Inicio · 02 Hero · 03 Servicios»), no solo los números. Siempre queda en una línea: los nombres largos se acortan con «…». Detalle en `skills/wp-manual/CHANGELOG.md`.

## [1.47.0] - 2026-12-08

### Agregado
- `wp-acf` 1.14.0: pantalla del admin con una pestaña por sección a la izquierda y las etiquetas a la izquierda, como Rank Math. Solo cambia la pantalla: los nombres, las claves y los datos son los mismos. Los proyectos nuevos la usan; los que ya tienen `acf-json/` se quedan como están hasta poner `Pantalla ACF: pestañas` en `_shared.md`. Detalle en `skills/wp-acf/CHANGELOG.md`.
- `wp-manual` 1.3.0: con pestañas abre la de cada sección antes de capturarla y «Cómo llegar» las explica; sin pestañas sigue igual. Detalle en `skills/wp-manual/CHANGELOG.md`.

## [1.46.0] - 2026-12-08

### Agregado
- `design-import` 1.20.0: sección "Cadena de skills" en `specs/_index.md` (`cadena.mjs --write`), que muestra en qué punto de design-import → … → wp-manual va el tema. Cada skill queda en `hecho`, `en curso`, `pendiente`, `no aplica` o `no detectable`, con lo que se comprobó. Se calcula desde el tema y los specs, y `status.mjs` y `check.mjs` avisan si la copia queda vieja. Detalle en `skills/design-import/CHANGELOG.md`.
- `wp-vite-theme` 1.5.0: sección Git en el `CLAUDE.md` del tema. Claude no hace commit, push ni PR, y al terminar entrega la rama y el mensaje de commit listos para copiar, sin `Co-Authored-By`. Detalle en `skills/wp-vite-theme/CHANGELOG.md`.

## [1.45.2] - 2026-12-03

### Corregido
- `wp-query` 1.2.5: al cambiar el listado sin recargar también se actualizan la canonical, la meta robots, la descripción y los datos para compartir (antes quedaban los de la página anterior); "cargar más" ya no cambia el título. Detalle en `skills/wp-query/CHANGELOG.md`.

## [1.45.1] - 2026-12-01

### Seguridad
- `wp-query` 1.2.4: corrige un XSS reflejado en los enlaces de la paginación del pedido parcial: la limpieza de `_wpq` se activa solo con el parámetro exacto, no decodifica las demás claves y escribe los `href`/`action` con `esc_url()`; `install.mjs --check` y `status.mjs` avisan si el motor es 1.2.3 o anterior. Detalle en `skills/wp-query/CHANGELOG.md`.

## [1.45.0] - 2026-12-01

### Cambiado
- `wp-manual` 1.2.0: en horizontal junta de 2 a 4 secciones por hoja (por defecto; `--sin-juntar` lo apaga); la web de las opciones de un listado sale de ese listado y `- **Web URL:**` permite otra página por sección; capturas del admin compactas (Campos de WordPress, editores y listas); recordatorio «Guardar cambios» en las opciones; resaltado seguido por piezas y bucles, y como aviso en vez de error; campos agregados por código en «Sin cubrir»; `MANUAL_URL` con `/wp-admin` se limpia. Detalle en `skills/wp-manual/CHANGELOG.md`.

## [1.44.0] - 2026-11-29

### Agregado
- `wp-seo` 1.0.0: skill nueva. Configurar (plantillas de título de Yoast sin «Archivo», noindex de taxonomías sin listado, autor y fecha desactivados, llms.txt, frases clave y schema desde ACF para cualquier tipo de negocio, aplicados desde Herramientas › SEO del tema sin pisar lo editado a mano), migrar (URLs viejas antes del cambio, mapeo, JSON para Redirection con «ignorar y pasar parámetros», verificación y restos del reemplazo de dominio) y auditar (recorre el sitemap: títulos, H1, schema, URLs de WordPress, bots de IA, llms.txt, seguridad básica; informe opcional para el cliente). Detalle en `skills/wp-seo/CHANGELOG.md`.

### Cambiado
- `design-import` 1.19.0: línea **SEO** en cada spec (qué texto visible es el H1 y el tipo de página para el schema) y sección **SEO** en `_shared.md` (tipo de negocio, datos y zona); si el H1 del diseño no nombra el tema, propone un texto ya visible sin cambiar el diseño. Detalle en `skills/design-import/CHANGELOG.md`.
- `wp-accordion` 1.1.0: con preguntas y respuestas reales y visibles la página lleva `FAQPage` (lo imprime `wp-seo` sumándolo al WebPage de Yoast); la auditoría revisa que cada pregunta del schema esté visible. Detalle en `skills/wp-accordion/CHANGELOG.md`.
- `wp-vite-theme` 1.4.0: endurecimiento base en `inc/seguridad.php` (usuarios de la API REST y `?author=N` cerrados sin sesión, oEmbed sin autor, sitemap sin usuarios, XML-RPC y editor de archivos desactivados con filtro para reactivarlos). Revisar XML-RPC en cada proyecto. Detalle en `skills/wp-vite-theme/CHANGELOG.md`.
- `shared/specs.mjs`: `parseSeo()` (línea SEO de cada página, también en `parsePage().seo`) y `parseSeoShared()` (sección SEO de `_shared.md`). La copia se sincronizó en todas las skills; solo `design-import` y `wp-seo` cambian de comportamiento.

## [1.43.0] - 2026-11-26

### Cambiado
- `wp-form` 1.7.0: el mensaje (`textarea`) solo acepta letras, números, espacios, saltos de línea y `. , ; : ¿ ? ¡ ! ( ) - " '` (también curvas) más `@ / % + # * _ $`; rechaza `& = | \ ^ ~ { } [ ]`, `€ £`, emojis y otros símbolos en PHP y en el navegador, y los quita al escribir. Detalle en `skills/wp-form/CHANGELOG.md`.

## [1.42.0] - 2026-11-26

### Cambiado
- `wp-form` 1.6.0: el límite de envíos por hora usa la IP real de la visitante detrás de Cloudflare o de un proxy del hosting (rangos de Cloudflare y IP privadas como proxies de confianza, `CF-Connecting-IP` y `X-Forwarded-For` de derecha a izquierda), sin configurar el servidor; filtro nuevo `<prefix>_form_trusted_proxies`. Detalle en `skills/wp-form/CHANGELOG.md`.

## [1.41.2] - 2026-11-26

### Corregido
- `wp-query` 1.2.3: el pedido parcial depende solo de `_wpq`; el encabezado `X-WP-Query` solo ya no devuelve el JSON en la URL normal del listado (que responde HTML siempre), e `install.mjs --check` y `status.mjs` avisan si el motor instalado es 1.2.2 o anterior. Detalle en `skills/wp-query/CHANGELOG.md`.

## [1.41.1] - 2026-11-25

### Corregido
- `wp-query` 1.2.2: filtrar sin recargar pide su propia URL (`_wpq=1`, que nunca se ve ni filtra) y la respuesta parcial sale con `no-store` y `noindex`, así una caché de páginas que ignora `Vary` ya no sirve el JSON como la página. Detalle en `skills/wp-query/CHANGELOG.md`.

## [1.41.0] - 2026-11-17

### Agregado
- `wp-acf` 1.13.0: páginas sin campos (`Ubicación: ninguna`), `Página WP` (`ninguna` o un slug) para decidir qué páginas se crean, `Origen: plugin` para tipos que registra un plugin, `URL` del listado y del detalle en el tipo de contenido; las plantillas de `woocommerce/` ya no son páginas, sin conflictos falsos por CRLF y el motor respeta el `custom-logo` del tema. Detalle en `skills/wp-acf/CHANGELOG.md`.
- `design-import` 1.18.0: acepta `Origen: plugin` y documenta `Ubicación: ninguna`, `Página WP` y `URL`. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.40.0] - 2026-11-11

### Agregado
- `wp-manual` 1.1.0: correcciones del manual de Copam. Captura web sin blancos en elementos sticky o animados, selector web por plantilla, capturas lisas que se repiten y `check.mjs` marca, imagen web que nunca pisa el texto (con revisión de solapes), `--juntar` para dos secciones cortas en una hoja, capítulos extra escritos a mano (y el de envíos de `wp-form`), `Incluir: no` para quitar capítulos, fecha opcional, «Editar» en «Cómo llegar», escapes de Markdown y `playwright-core` sin capa extra. Detalle en `skills/wp-manual/CHANGELOG.md`.

## [1.39.0] - 2026-11-08

### Agregado
- `wp-manual` 1.0.0: skill nueva. Arma el manual de administración del cliente en PDF (horizontal, vertical o ambos) desde el `acf-json` y los specs: login, reglas generales, opciones, cada página con sus campos numerados, entradas y tipos de contenido, menús y logo. Capturas de solo lectura del sitio local, borradores revisables en `specs/manual/`, `.env.manual` para el login y un reporte aparte con lo que no se cubrió. Detalle en `skills/wp-manual/CHANGELOG.md`.

## [1.38.0] - 2026-11-08

### Cambiado
- `design-import` 1.17.0: la descripción de un campo ya no recomienda cantidad de caracteres, y una imagen solo dice "Recomendado: hasta 2000 px en el lado más largo, horizontal." (o vertical, o cuadrada), sin medidas fijas; `check.mjs` avisa del formato anterior. Detalle en `skills/design-import/CHANGELOG.md`.
- `wp-acf` 1.12.2: pruebas y documentación con la misma regla; la ayuda de cada campo la toma tal cual del spec. Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.37.2] - 2026-11-08

### Corregido
- `wp-query` 1.2.1: al filtrar sin recargar, el título de la pestaña ya no muestra códigos HTML (`&#8211;` en vez de `–`). Detalle en `skills/wp-query/CHANGELOG.md`.

## [1.37.1] - 2026-11-08

### Corregido
- `wp-acf` 1.12.1: el listado del blog (página de entradas) entra en `inc/acf/paginas.php`, así el motor crea la página Blog, la fija en Ajustes > Lectura y carga sus textos. Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.37.0] - 2026-11-08

### Agregado
- `design-import` 1.16.0: el listado del blog queda siempre como "página de entradas" (`home.php`), con o sin campos propios; `init.mjs` lo escribe por defecto y `check.mjs` avisa si no. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.36.0] - 2026-11-08

### Agregado
- `wp-acf` 1.12.0: reconoce `Ubicación: página de entradas` (la página del blog) y el motor la crea y la fija en Ajustes > Lectura. Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.35.0] - 2026-11-08

### Agregado
- `wp-acf` 1.11.0: las cargas aceptan `_term` (crea el término si no existe), `_post` y `_user`, resueltos a cualquier profundidad, y `generate.mjs` ya genera `post_object`, `page_link`, `user`, `google_map`, `range`, `password`, `time_picker`, `date_time_picker`, `message`, `tab`, `accordion`, `clone` y `flexible_content`. Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.34.0] - 2026-11-08

### Agregado
- `wp-acf` 1.10.0: genera campos `taxonomy` (elegir un término de una taxonomía que ya existe, como la nativa `category`) desde `Taxonomía: <clave>` en la descripción del spec, sin registrar nada. Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.33.0] - 2026-11-08

### Agregado
- `wp-acf` 1.9.0: avisa cuando un contenido declarado en "Contenido dinámico" no se genera porque ningún spec lo usa (tipo de contenido y taxonomías incluidos), en vez de saltarlo en silencio. Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.32.0] - 2026-11-08

### Agregado
- `design-import` 1.15.0: regla "Native first" al escribir los campos de un spec (si WordPress o WooCommerce ya lo guarda, no es un campo) y `check.mjs` avisa cuando un campo parece duplicar el título, la imagen destacada, el logo, los menús o el precio de Woo. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.31.0] - 2026-11-06

### Agregado
- `wp-acf` 1.8.0: genera campos `relationship` (el cliente elige entradas de un contenido, por ejemplo productos destacados) desde `Contenido: <contenido>` en la descripción del spec, con `Máximo`/`Mínimo` opcionales, y los carga con los elementos de ejemplo (`['_item' => 'id']`). Detalle en `skills/wp-acf/CHANGELOG.md`.

## [1.30.0] - 2026-11-05

### Agregado
- `design-import` 1.14.0: con Figma, los enlaces de cada página aceptan notas del usuario (de la página y de cada sección) que pasan tal cual al spec y mandan sobre lo que se deduce, y un link opcional a la versión móvil de cada sección. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.29.2] - 2026-11-05

### Corregido
- `wp-helper` 1.3.1: la prueba busca el PHP de Local en `win64` antes que en `win32` (antes no veía 8.3 ni 8.4 en Windows). Detalle en `skills/wp-helper/CHANGELOG.md`.

## [1.29.1] - 2026-11-05

### Corregido
- `wp-vite-theme` 1.3.1: `php -l` usa el mismo PHP que el sitio de Local (antes el más nuevo de `bin/win32/`, que en Windows no ve 8.3 ni 8.4) y avisa si a esa versión le quedan pocos o ningún parche de seguridad. Detalle en `skills/wp-vite-theme/CHANGELOG.md`.

## [1.29.0] - 2026-11-05

### Agregado
- `wp-query` 1.2.0: filtros de la **tienda de WooCommerce** (`Origen: woo`): categorías, etiquetas y atributos, rango de precio, búsqueda y los órdenes de WooCommerce (precio, popularidad, valoración), con conteos, paginación y actualización sin recargar, enganchado a la consulta que WooCommerce ya armó. El precio usa la tabla de búsqueda de WooCommerce con su propia lógica (impuestos incluidos); los conteos y los límites del rango solo ven lo visible del catálogo (sin ocultos ni agotados). Probado en un sitio de Local con WooCommerce 11.2.2. Detalle en `skills/wp-query/CHANGELOG.md`.
- `design-import` 1.13.0: la tabla "Filtros" de una tienda (taxonomías de WooCommerce, precio, búsqueda y órdenes de WooCommerce) con su validación; `opciones` y `fecha` se rechazan. Detalle en `skills/design-import/CHANGELOG.md`.
- `wp-woocommerce` 1.1.0: los filtros de tienda ya no quedan pendientes cuando `wp-query` está instalada. Detalle en `skills/wp-woocommerce/CHANGELOG.md`.
- `shared/specs.mjs`: `ORDER_KEYWORDS` suma `popularidad` y `valoracion`. La copia se sincronizó en todas las skills.

## [1.28.0] - 2026-11-05

### Agregado
- `wp-woocommerce` 1.0.0: skill nueva que conecta la tienda maquetada por `design-import` (tienda, tarjeta, ficha; carrito, checkout, mini-carrito y cuenta según el spec: plantilla clásica o bloques) sin perder el diseño y sin romperse al actualizar WooCommerce: soporte del tema, marcadores `// woo:` reemplazados por las funciones de WooCommerce, todos los `do_action()` de la plantilla original conservados, `@version` igual al de la original, mini-carrito que se actualiza solo, CSS de los bloques y una auditoría (sin pagos ni pedidos en el tema). Filtros de tienda y productos variables quedan pendientes y se avisan. Probada en un sitio de Local con WooCommerce 11.2.2. Detalle en `skills/wp-woocommerce/CHANGELOG.md`.

## [1.27.0] - 2026-11-05

### Agregado
- `design-import` 1.12.0: sección `WooCommerce` en `_shared.md` (y sin el aviso de la tabla Filtros en tiendas Woo). Se pregunta una vez si carrito, checkout, mini-carrito y cuenta van como plantillas PHP (clásico) o como bloques de WooCommerce, si hay variaciones y si la tienda tiene filtros; una pieza en bloques no se maqueta. Es la base de la skill de WooCommerce que viene después. Detalle en `skills/design-import/CHANGELOG.md`.
- `shared/specs.mjs`: `parseWoo()`, `WOO_PIECES` y `WOO_MODES`. La copia se sincronizó en todas las skills; solo `design-import` cambia de comportamiento.

## [1.26.0] - 2026-11-04

### Agregado
- `img-webp` 1.0.0: skill nueva que convierte las imágenes PNG, JPG y JPEG de un proyecto a WebP. Conserva el tamaño de cada imagen (solo reduce a 2000 px las que pasan de ese ancho) y la transparencia, mueve los originales a un respaldo, actualiza las referencias (PHP, CSS, JS, specs), tiene vista previa con el ahorro real y se puede deshacer. Independiente de las demás skills; usa `sharp`, que se toma del proyecto y no se instala solo. Detalle en `skills/img-webp/CHANGELOG.md`.
- `design-import` 1.11.0: ofrece `img-webp` una vez cuando ve imágenes PNG o JPEG (sin depender de ella) y `analyze.mjs` suma el hallazgo informativo `raster-not-webp`. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.25.0] - 2026-11-04

### Agregado
- `design-import` 1.10.0: Figma como fuente del diseño, además de la carpeta (que sigue igual y es el modo predeterminado). Los links de cada página van en `specs/figma/enlaces/`, se validan y se leen con el MCP de Figma a `specs/figma/lectura/`, y un inventario con las mismas claves de `analyze.mjs` alimenta los mismos specs. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.24.0] - 2026-11-03

### Cambiado
- El spec se corrige junto con el código: una corrección que toca algo que el spec describe lo actualiza en el mismo paso, y se dice qué líneas cambiaron.
  - `design-import` 1.9.0: la regla va en el bloque de `CLAUDE.md` del tema (aplica aunque no haya skill cargada) y en `SKILL.md`; `check.mjs` avisa si un componente no coincide con `_shared.md` (archivo que no existe, argumentos de más o de menos, componente sin documentar).
  - `wp-acf` 1.7.1 y `wp-query` 1.1.1: la misma regla en `SKILL.md` para campos, carga, filtros y paginación.

## [1.23.0] - 2026-11-03

### Agregado
- `wp-helper` 1.3.0: `<prefix>_image()` acepta `alt_fallback`, un alt de respaldo que se usa solo si la imagen no tiene alt propio. Detalle en `skills/wp-helper/CHANGELOG.md`.
- `wp-acf` 1.6.0: máximo y mínimo de filas de un repetidor desde el spec (`Máximo: 6`, `Mínimo: 2`). Detalle en `skills/wp-acf/CHANGELOG.md`.
- `CLAUDE.md` en la raíz con los pasos de cada cambio de skill (incluye este `CHANGELOG.md` y `plugin.json`, que se habían saltado desde wp-acf 1.5.0).

### Cambiado
- `wp-acf` 1.5.0: las plantillas pasan el título de la sección como alt de respaldo de sus imágenes. Detalle en `skills/wp-acf/CHANGELOG.md`.
- Texto de color en componentes: todo componente que imprime texto con marcadores o saltos usa `<prefix>_highlight()`, sin reglas propias, para que el color salga igual en una línea o en varias.
  - `design-import` 1.8.0: la regla en las referencias, los criterios de aceptación y `_shared.md`.
  - `wp-acf` 1.7.0: `check.mjs` revisa también los componentes que llama cada sección conectada y avisa si tienen reglas propias o imprimen un textarea con `esc_html()`.

## [1.22.0] - 2026-10-30

### Agregado
- `wp-form` 1.5.0: campo de varias opciones (`checkboxes`, "elige uno o más"), con al menos una si es obligatorio y mínimo o máximo de opciones opcionales. Mismas reglas en el navegador y en el servidor; el correo y los envíos guardados muestran las opciones elegidas. Detalle en `skills/wp-form/CHANGELOG.md`.

## [1.21.0] - 2026-10-30

### Cambiado
- Textos de varias líneas: un título o párrafo que el diseño parte con `<br>` es un solo campo textarea, no un campo por línea. El cliente pasa de línea con Enter y la web muestra el salto, con las partes de otro color.
  - `wp-helper` 1.2.0: `<prefix>_highlight()` convierte los saltos de línea en `<br>`.
  - `design-import` 1.7.0: los specs nuevos escriben el salto como `<br>` en "valor actual"; `check.mjs` avisa si ve `…_linea_1`, `…_linea_2`.
  - `wp-acf` 1.4.0: detecta los specs viejos con un campo por línea (`status.mjs`, `check.mjs`) y los une sin preguntar, con sus colores (un salto que solo se veía en escritorio queda también en celular; un color nuevo se agrega solo al helper); avisa si el helper de texto del tema no respeta los saltos o si un textarea se imprime con `esc_html()`.
- `shared/specs.mjs`: `lineSplits()`, `breaks` en cada campo y lectura de `\n` en textos PHP entre comillas dobles. `shared/tema.mjs`: `textLineBreaks`.

## [1.20.1] - 2026-10-23

### Corregido
- `wp-form` 1.4.0: el `<form>` sale con `method="post"`, así que sin JavaScript los datos ya no quedan en la URL; cada envío se corta a los 25 s en vez de quedar en "Enviando..." para siempre; la vista lleva un `<noscript>` con otro canal de contacto. Detalle en `skills/wp-form/CHANGELOG.md`.

## [1.20.0] - 2026-10-22

### Agregado
- `wp-query` 1.1.0: skill nueva que hace funcionar los listados de posts y tipos de contenido propios desde la tabla **Filtros** de `design-import`. Va después de `wp-acf`.
  - Filtros combinados: taxonomías, opciones de ACF, rangos, fechas, búsqueda y orden.
  - Conteos fijos o dinámicos.
  - Paginación de números, "cargar más" o infinita.
  - Relacionados en el detalle.
  - SEO: las páginas filtradas salen con `noindex` y su canonical apunta al listado sin filtros.
  - Filtrar sin recargar, con la URL y el botón atrás funcionando. Sin JavaScript funciona igual, recargando.
  - El motor trabaja sobre la consulta principal y el diseño pone el HTML.
  - Detalle en `skills/wp-query/CHANGELOG.md`.

### Cambiado
- `design-import` 1.6.1: etiqueta `Query: pendiente | conectado` en las secciones de listados y detalles.
- `wp-acf` 1.3.2: nombra a `wp-query` como el paso siguiente.

### Corregido
- `wp-acf` 1.3.1: `check.mjs` ya no da un error falso con un "valor actual" que trae `*` o `|`.

## [1.19.0] - 2026-10-22

### Agregado
- `design-import` 1.6.0: tabla **Filtros** en los specs de listado (tipo, fuente, varios valores, conteo y vista de cada filtro), validada por `check.mjs`. Prepara la skill `wp-query`.
- `shared/specs.mjs`: `parseFilters()` lee esa tabla para todas las skills.

## [1.18.0] - 2026-10-22

### Agregado
- Páginas hijas: `design-import` 1.5.0 anota el `Padre` de cada página en el spec y `wp-acf` 1.3.0 la crea debajo de él (`/servicios/diseno-web/`).

## [1.17.0] - 2026-10-22

### Agregado
- `status.mjs` en `wp-acf` 1.2.0 y `design-import` 1.4.1: una lectura del tema que dice qué ya está hecho y qué sigue, para que el agente no explore ni pregunte lo que ya se sabe. Código común en `shared/tema.mjs`.

## [1.16.0] - 2026-10-22

### Corregido
- `wp-acf` 1.1.0: `_page` guarda la ruta relativa del enlace, no la URL absoluta de local o producción, y `check.mjs` marca las direcciones de desarrollo en las cargas. Detalle en `skills/wp-acf/CHANGELOG.md`.
- `shared/common.mjs`: `claudeBlock` ya no mezcla saltos de línea cuando la plantilla del bloque viene con CRLF (git en Windows); repetir `install.mjs` volvía a marcar el bloque como actualizado. La copia se sincronizó en todas las skills.

## [1.15.0] - 2026-10-21

### Agregado
- `wp-acf` 1.0.0: pasa los specs de `design-import` a ACF Pro administrable. Genera el ACF JSON (grupos, tipos de contenido, taxonomías y páginas de opciones), lo sincroniza con la base de datos y carga el contenido del diseño, los menús y el logo; deja las plantillas leyendo de ACF. Detalle en `skills/wp-acf/CHANGELOG.md`.

### Cambiado
- `design-import` 1.4.0: etiqueta opcional `ACF: pendiente | conectado` por sección (con `conectado`, `check.mjs` no compara el valor actual con la plantilla) y exige la fila del repetidor antes de sus subcampos. El lector de specs pasa a `shared/specs.mjs`.

## [1.14.1] - 2026-10-21

### Corregido
- `design-import` 1.3.1: `check.mjs` ya no da falsos errores cuando el texto fijo de una plantilla está en una variable PHP o en un atributo `alt`. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.14.0] - 2026-10-21

### Cambiado
- `design-import` 1.3.0: los criterios de aceptación comunes van una sola vez en `_shared.md` y las notas de página son una lista, para que los specs sean más cortos y fáciles de revisar. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.13.0] - 2026-10-21

### Agregado
- `design-import` 1.2.0: contenido de todo el sitio (logo de Personalizar, menús de WordPress y un spec `opciones` con los campos de cabecera, pie, contacto y redes). Detalle en `skills/design-import/CHANGELOG.md`.

## [1.12.0] - 2026-10-21

### Agregado
- `design-import` 1.1.0: alcance del diseño (blog, catálogo, WooCommerce) que se pregunta una vez y se documenta en `_shared.md`; páginas `listado` y `detalle`; grupos de ACF por página y por sección; los filtros ya no se confunden con formularios. Detalle en `skills/design-import/CHANGELOG.md`.

## [1.11.0] - 2026-10-21

### Agregado
- `wp-accordion` 1.0.0: skill nueva para acordeones y FAQ sobre el `<details>` nativo. El diseño sale de Figma (o del HTML de `design-import`); incluye accesibilidad, reglas de SEO, movimiento de altura solo con CSS que respeta `prefers-reduced-motion`, modo exclusivo, abrir por `#ancla`, versión en una llamada para listas (repeater de ACF) y auditoría estática. Sin datos estructurados `FAQPage` (Google ya no los muestra a sitios normales).

### Cambiado
- `design-import` 1.0.1: delega los acordeones a `wp-accordion` y `analyze.mjs` la sugiere.

## [1.10.0] - 2026-10-21

### Agregado
- `design-import` 1.0.0: reordena el diseño exportado por Claude Design (HTML + CSS + JS con malas prácticas) en tokens, componentes, secciones y plantillas del tema, con un spec por página (campos ACF documentados) y aplicando solo lo aprobado.

### Cambiado
- `wp-form` 1.3.2 y `wp-modal` 1.0.3: aceptan como referencia visual el HTML de un diseño (de `design-import`) además de un frame de Figma.

## [1.9.0] - 2026-10-21

### Cambiado
- `wp-vite-theme` 1.3.0: el tema trae `template-parts/pages/<página>/` para las secciones de cada página y `template-parts/components/` para las piezas reutilizables.

## [1.8.0] - 2026-10-20

### Cambiado
- `wp-vite-theme` 1.2.0: la portada es `front-page.php` y el tema crea la página "Inicio" al activarse; las demás plantillas van en `pages/`.

## [1.7.0] - 2026-10-18

### Agregado
- `wp-helper` 1.1.0: helper de enlaces para campos Link o URL de ACF, con `rel`, protocolos permitidos, aviso de pestaña nueva y nombre accesible por defecto.

## [1.6.0] - 2026-10-17

### Agregado
- `wp-helper` 1.0.0: skill nueva que instala helpers PHP con el prefijo del tema. Helper de imágenes seguras para campos de ACF (array, ID, URL o vacío) y helper de texto con partes de otro color, con marcadores configurables y sin choques entre estilos. Pregunta cuál incluir o crea uno local nuevo.
- `shared/common.mjs`: `ensureRequireLine()` (conecta un `require_once` en `functions.php` sin duplicarlo), copiada a cada skill.

### Cambiado
- `wp-vite-theme` 1.1.1: ofrece `wp-helper` al inicio y la corre al final si está disponible.

## [1.5.2] - 2026-10-17

### Cambiado
- `wp-form` 1.3.1 y `wp-modal` 1.0.2: la regla de versión dice lo mismo en ambas (`metadata.version` + `CHANGELOG.md`) y las `description` quedan más cortas con los mismos disparadores. Sin cambios en los motores.
- `wp-modal` 1.0.2: `wp-form` es opcional de forma explícita; si su skill no está disponible, no se ofrece y se usa el form independiente.

## [1.5.1] - 2026-10-17

### Corregido
- `wp-modal` 1.0.1: el drawer ya no rebota al abrir (`overflow: clip` en el `<dialog>`) y el movimiento usa los tiempos y curvas de Material (entrada 225 ms, salida 195 ms).

## [1.5.0] - 2026-10-17

### Agregado
- `wp-modal` 1.0.0: skill nueva para modales, confirmaciones, drawers, hojas inferiores y lightbox sobre el `<dialog>` nativo. El diseño sale de Figma; incluye accesibilidad, reglas de SEO, catálogo de movimiento, apertura automática opcional, auditoría estática y la pregunta de `wp-form` o form independiente.
- `shared/common.mjs`: `detectCssEntry()` (CSS principal de Vite), copiada a cada skill.

### Cambiado
- `wp-form` 1.3.0: eventos `wp-form:success` / `wp-form:error` en el motor JS para usarlo dentro de un modal.

## [1.4.0] - 2026-10-17

### Cambiado
- `wp-vite-theme` 1.1.0: el tema nuevo incluye `page-templates/template-inicio.php` ("Página de inicio") y un `CLAUDE.md` más corto.
- `wp-form` 1.2.0: agrega su bloque al `CLAUDE.md` del tema. Convención para las skills nuevas: cada una mantiene su propio bloque corto (`claudeBlock` en `shared/common.mjs`).

## [1.3.0] - 2026-10-17

### Agregado
- `shared/common.mjs`: código común de las skills (un solo original). `scripts/sync-shared.mjs` lo copia a `skills/<skill>/scripts/lib/` para que cada skill funcione aunque se copie sola; `--check` falla si alguna copia no coincide.
- Versión por skill (`metadata.version` en `SKILL.md`) y un `CHANGELOG.md` por skill.

### Cambiado
- `wp-form` 1.1.0: ya no exige un tema creado con `wp-vite-theme`.
- `wp-vite-theme` 1.0.1: usa el código común.

## [1.2.0]
Último estado antes de llevar changelog. Para versiones anteriores, ver `git log`.
