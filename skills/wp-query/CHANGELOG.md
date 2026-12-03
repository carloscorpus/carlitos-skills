# Changelog: wp-query

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado semántico por skill; la versión vive en `metadata.version` de `SKILL.md`.

## [1.2.5] - 2026-12-03

### Corregido
- **El `<head>` quedaba con los datos de la página anterior al cambiar el listado sin recargar.** De `/tag/rutinas/` a `/tag/viajes/` cambiaban la URL, el título y los artículos, pero no la canonical, la descripción ni los datos para compartir: algunos celulares usan la canonical al compartir y mandaban el enlace equivocado.
  - **PHP:** función nueva `<prefijo>_query_head()`. Lee del `<head>` ya generado (con cualquier plugin de SEO o sin ninguno) la canonical, `robots`, `description`, `og:title`, `og:description`, `og:url`, `og:image` (con sus medidas, tipo, alt y `secure_url`), `twitter:title`, `twitter:description` y `twitter:image`. Van en `head` del JSON, sin entidades HTML y con las URLs sin `_wpq`. La meta robots es la de la página, no el `X-Robots-Tag` de la respuesta parcial.
  - **JS:** `syncHead()` cambia cada etiqueta, la crea si falta y la quita si la página nueva no la trae, siempre con `setAttribute` y antes de `wp-query:update`. Vale al filtrar, paginar, cambiar de categoría o etiqueta y con el botón atrás. Si llega HTML en vez de JSON (una caché), lee los datos de ese HTML. Con un motor PHP anterior (sin `head`) no toca nada.
- **"Cargar más" y el scroll infinito ya no cambian el título de la pestaña:** la URL no cambia, así que el título y el `<head>` siguen siendo los de la página.
- Pruebas: `tests/motor.php` (con y sin canonical, comillas y tildes, URL con `_wpq`, comentarios y scripts, clave maliciosa de 1.2.4) y `check.mjs` (`syncHead` con un documento simulado y la misma lista de etiquetas en PHP y JS). En Chrome, con un sitio con Yoast: el `<head>` tras cada cambio es igual al de la misma URL recargada.
- En cada proyecto: `install.mjs --overwrite inc/query/motor.php,src/js/modules/query.js` (cambian los dos), `pnpm build`, publicar y vaciar la caché. Si el tema tenía un arreglo propio que cambia la canonical en `wp-query:update`, quítalo: pisa la del motor.

## [1.2.4] - 2026-12-01

### Seguridad
- **XSS reflejado en los enlaces de la paginación del pedido parcial.** `<prefijo>_query_clean_url` y `<prefijo>_query_clean_html` se activaban con `strpos(..., '_wpq')`, así que cualquier clave que solo *contuviera* `_wpq` (por ejemplo `x_wpq…`) las disparaba. `paginate_links()` copia los parámetros del pedido en cada enlace; cada paso (`get_pagenum_link`, `paginate_links`, `clean_url` con `remove_query_arg`) decodificaba la clave una vez y la volvía a escribir sin codificar, y `clean_html` la escribía en `href`/`action` escapando solo el `&`. Una clave codificada unas 9 veces terminaba en una comilla cruda más un `onmouseover`, y `query.js` la inserta con `outerHTML`: el script corría en el sitio si la víctima abría la URL armada, pasaba a la página 2 y ponía el mouse sobre un enlace.
  - **Solo el parámetro exacto activa la limpieza:** función nueva `<prefijo>_query_is_param_pair()` que compara la clave del par (decodificada una vez, como `$_GET`; `%5Fwpq` y `_wpq[]` cuentan). Sin `strpos` sobre la URL.
  - **`clean_url` ya no usa `remove_query_arg()`:** quita solo los pares del parámetro y deja el resto de la URL igual, byte a byte (ninguna clave se decodifica). Sigue devolviendo la URL sin escapar, porque es un filtro: `paginate_links()` aplica `esc_url()` después.
  - **`clean_html` escribe con `esc_url()`** la URL limpia, y una URL sin el parámetro exacto queda como estaba.
  - Sin cambios de comportamiento: `_wpq` sigue sin aparecer en ninguna URL que entregue el motor y los enlaces normales no cambian.
  - `install.mjs --check` y `status.mjs` (`engine.xssPagination`) avisan como urgente de seguridad si el motor instalado es 1.2.3 o anterior.
- `src/js/modules/query.js` no tenía el fallo (`URLSearchParams` compara la clave exacta y vuelve a codificar): solo cambia la versión.
- Pruebas: en `tests/motor.php`, `remove_query_arg` simulado como el de WordPress (decodifica la clave) y `esc_url` simulado; clave maliciosa con `_wpq` (una vez y nueve pasadas de `clean_url`) sin comillas, espacios ni tabuladores e igual a `esc_url()` de la URL limpia; `x_wpq` sin `_wpq` no se toca; `%5Fwpq` se quita. En `check.mjs`, el motor sin `strpos`/`remove_query_arg` en la limpieza y con `esc_url($clean)`, y el aviso para un motor 1.2.3.
- En cada proyecto: `install.mjs --overwrite inc/query/motor.php,src/js/modules/query.js`, `pnpm build` y publicar.

## [1.2.3] - 2026-11-26

### Corregido
- **El encabezado `X-WP-Query: 1` solo ya no dispara el JSON.** Hasta 1.2.2 el motor aceptaba el pedido parcial por `_wpq` o, "por compatibilidad" con un JS anterior, por el encabezado solo. Así cualquiera podía pedir la URL normal del listado (sin `_wpq`) con ese encabezado y recibir el JSON; una caché que ignore `Vary` y también `Cache-Control`/`no-store` (hay hostings así) lo guardaría y todas las visitas verían el JSON en vez de la página. La seguridad no debe depender de la caché del hosting: ahora `<prefijo>_query_is_partial()` mira solo `_wpq` y la URL normal responde HTML siempre. Lo marcó una auditoría de seguridad de un proyecto que usa la skill (sin confirmar en producción).
  - La respuesta parcial mantiene `no-store`, `noindex`, `Vary: X-WP-Query` y `DONOTCACHEPAGE` como defensa extra.
  - **La página normal ya no envía `Vary: X-WP-Query`**: su respuesta no cambia con el encabezado, así que el `Vary` solo partía la caché en dos copias iguales.
  - **Un JS anterior** (solo encabezado, sin `_wpq`) sigue funcionando: recibe el HTML y saca las zonas con `DOMParser`; si no hay zonas, abre la URL como página normal. El JS nuevo no cambia de comportamiento (ya mandaba `_wpq`); solo su comentario y la versión.
  - `install.mjs --check` y `status.mjs` avisan como urgente si el motor instalado es 1.2.2 o anterior.
- Documentación: `references/vista.md` ("Page caches"): el paso 3 de la prueba con curl ahora espera HTML con el encabezado solo; `SKILL.md` y el bloque de `CLAUDE.md`.
- Pruebas: en `tests/motor.php`, el encabezado solo ya no es parcial, con `_wpq` y el encabezado sí, y el encabezado solo en la URL normal no; en `check.mjs`, el motor sin `HTTP_X_WP_QUERY` ni `Vary` en la página, y el aviso de `install --check` y `status` para un motor 1.2.2.
- En cada proyecto: `install.mjs --overwrite inc/query/motor.php,src/js/modules/query.js` (el JS solo cambia la versión y un comentario), `pnpm build`, publicar y **vaciar la caché**. Después, la prueba con curl de `references/vista.md` (el paso 3 debe dar HTML).

## [1.2.2] - 2026-11-25

### Corregido
- **Una caché de páginas podía servir el JSON del motor como si fuera la página.** El JS pedía la misma URL que ve el usuario con el encabezado `X-WP-Query: 1`, y el motor separaba las dos respuestas solo con `Vary: X-WP-Query`. Muchas cachés (de servidor, CDN o plugin; comprobado en la Dynamic Cache de SiteGround) guardan una copia por URL e ignoran ese `Vary`: si el primer pedido tras vaciar la caché era del JS (filtrar, limpiar filtros, paginar), todos los que abrían esa URL veían el JSON. También al revés: el JS recibía el HTML cacheado.
  - **URL propia para el pedido parcial:** el JS agrega el parámetro reservado `_wpq=1` a la URL que pide (y mantiene el encabezado), y pide con `cache: 'no-store'` para que la caché del navegador tampoco lo guarde.
  - **El parámetro nunca se ve:** no va a la barra (`pushState`/`replaceState`), a la `url` del JSON, a la paginación, al `action` del form, al canonical, a los chips ni a `<prefijo>_query_url()`. No es un filtro (los nombres de filtro empiezan con letra y la lista blanca lo ignora). El motor lo quita de `get_pagenum_link` y `paginate_links` (que copian la query string del pedido) y, como red de seguridad, de los `href` y `action` de las zonas.
  - **El motor** detecta el pedido parcial por `_wpq` y, por compatibilidad con un JS anterior, por el encabezado. La respuesta sale con `Cache-Control: no-store, no-cache, must-revalidate, max-age=0, private` (`nocache_headers()`), `X-Robots-Tag: noindex`, `Vary: X-WP-Query` y `DONOTCACHEPAGE` para los plugins de caché.
  - **Quien abre a mano una URL con `_wpq`** recibe ese mismo JSON con `noindex` y `no-store`, sin redirección: distinguir al JS de una persona exigiría volver a confiar en el encabezado, que es lo que algunas cachés y proxies quitan; y ningún enlace del sitio lleva el parámetro.
- Sin JavaScript, la paginación, los relacionados y el canonical de las páginas filtradas no cambian.
- Documentación: `references/vista.md` ("Page caches") con la prueba con curl para producción, `SKILL.md` y el bloque de `CLAUDE.md`.
- Pruebas: `cleanUrl`, `partialUrl` y `queryParams` sin `_wpq` en el JS; la detección, la limpieza de URLs y de HTML y la lista blanca en `tests/motor.php`; los encabezados de la respuesta parcial y el `cache: 'no-store'` en `install`; la actualización de un motor anterior lleva el JS, el PHP y el bloque de `CLAUDE.md`.
- En cada proyecto: `install.mjs --overwrite inc/query/motor.php,src/js/modules/query.js` (cambian los dos), `pnpm build`, publicar y **vaciar la caché** de página (servidor, CDN y plugin). Después, la prueba con curl de `references/vista.md`.

## [1.2.1] - 2026-11-08

### Corregido
- **Título de la pestaña con códigos HTML al filtrar sin recargar** (por ejemplo `Especiales &#8211; Sitio` en vez de `Especiales – Sitio`). La respuesta parcial mandaba `wp_get_document_title()`, que viene escapado para HTML, y el JS lo pone en `document.title`, que no lo convierte. Ahora el motor lo manda convertido (`html_entity_decode`). Al recargar ya se veía bien y el SEO no cambia.
- Prueba: `install` comprueba que el título va convertido.
- En cada proyecto: `install.mjs --overwrite inc/query/motor.php` (el JS no cambia).

## [1.2.0] - 2026-11-05

### Agregado
- **Tienda de WooCommerce** (`Origen: woo`): filtros combinados, conteos, paginación y actualización sin recargar sobre la consulta que WooCommerce ya armó. La definición lleva `post_type: product` y `woo: true`; el motor corre después de WooCommerce (prioridad 20) y le suma lo suyo, en vez de reemplazarla.
  - Filtros admitidos: `taxonomía` (`product_cat`, `product_tag` y atributos `pa_<nombre>`), `rango` sobre `precio`, `búsqueda` y `orden`. Un filtro de `opciones` o de `fecha` (campos ACF) se rechaza con el motivo: se usa un atributo.
  - **Precio:** contra la tabla de búsqueda de WooCommerce llamando a su propio `price_filter_post_clauses` (con los impuestos), presentándole un instante los valores del motor y devolviendo `$_GET` como estaba. Sin ese método usa la misma condición escrita en el motor. Los parámetros nativos `min_price` y `max_price` siguen funcionando y se combinan con "y".
  - **Orden:** `precio` asc/desc, `popularidad` y `valoracion` los calcula WooCommerce (`get_catalog_ordering_args`); `reciente`, `az`, etc. como siempre.
  - **Conteos y límites del rango** solo ven lo visible del catálogo (`get_tax_query`): lo oculto y, si la tienda lo configuró, lo agotado quedan fuera, también con el conteo `fijo`.
  - Sin tabla "Filtros" (`Filtros de tienda: no`) no hay nada que conectar: no se genera definición y `status.mjs` no lo pide ni lo deja pendiente.
- `tests/motor-woo.php`: carga el motor con WordPress y WooCommerce simulados y ejecuta de verdad el enganche a `pre_get_posts` y el filtro del precio (con y sin `price_filter_post_clauses`): 33 comprobaciones. Con 3 pruebas nuevas del generador.
- Probado en un sitio de Local con WooCommerce 11.2.2: tienda y archivo de categoría, los cuatro órdenes, rango de precio, búsqueda, conteos con un producto oculto y otro agotado, paginación, la respuesta parcial y la combinación con `min_price`.

### Cambiado
- `shared/specs.mjs`: `ORDER_KEYWORDS` suma `popularidad` y `valoracion` (solo valen en una tienda de WooCommerce; en otro contenido `generate.mjs` y `design-import` lo rechazan).
- `references/filtros.md` (sección WooCommerce) y `SKILL.md`.

## [1.1.1] - 2026-11-03

### Cambiado
- `SKILL.md`: una corrección que cambia un filtro, la paginación o los ítems por página va primero a la tabla "Filtros" o a las etiquetas del spec, y después `generate.mjs`.
- `tests/check.mjs` lee la versión del motor desde `SKILL.md` en vez de tenerla escrita (`1.1.0`): antes, subir la versión de la skill rompía la prueba.

## [1.1.0] - 2026-10-22

### Agregado
- **Filtrar sin recargar:** `src/js/modules/query.js`, que se importa solo en las páginas con `data-query="resultados"`. Funciona así:
  - Al cambiar un filtro, o al enviar si el spec dice `Al filtrar: botón aplicar`, pide la misma URL y reemplaza solo las zonas `data-query`.
  - En la búsqueda, el número y el rango espera 300 ms después de la última tecla.
  - La URL se actualiza con comas (`?categoria=sillas,mesas`) y el botón atrás vuelve al filtro anterior.
  - No se pierde el foco ni lo que se está escribiendo.
  - Mientras carga, marca `aria-busy`; al terminar anuncia el total.
  - Con `prefers-reduced-motion` no hace el desplazamiento suave.
  - "Cargar más" e "infinito" agregan la página siguiente.
  - Si algo falla, abre la página normal.
  - Al terminar avisa con el evento `wp-query:update`.
- **Respuesta parcial en el motor PHP:** con el encabezado `X-WP-Query: 1`, el listado se arma con su plantilla de siempre y responde un JSON con el HTML de cada zona (una sola fuente de HTML). Envía `Vary: X-WP-Query` para que una caché no mezcle el JSON con la página. Si una caché devuelve la página completa, el JS saca las zonas de ese HTML.
- **Ajustes del listado para el JS:** `Al filtrar` y `Paginación` van en `<script id="wp-query-config">`.
- **Instalación y revisión:**
  - `install.mjs` copia el JS y agrega el `import()` al JS principal de Vite (se detecta, o se indica con `--entry`); `--check` revisa ese import.
  - `check.mjs` y `status.mjs` informan si el JS está copiado, importado y al día.
- **Pruebas:** la URL limpia que arma el JS (en Node) y cómo el motor encuentra las zonas en el HTML (en PHP).

### Cambiado
- Para instalar, el tema necesita Vite, o el JS principal indicado con `--entry`.

## [1.0.0] - 2026-10-22

### Agregado
- Skill para hacer funcionar los listados de posts y tipos de contenido propios desde los specs de `design-import` (tabla **Filtros**). Va después de `wp-acf`.
- `inc/query/motor.php` (motor genérico, con el prefijo del tema):
  - **La consulta:** trabaja sobre la consulta principal (`pre_get_posts`) del archivo del contenido, sus taxonomías y la página de entradas.
  - **Los valores de la dirección:** solo acepta los filtros del spec y valores conocidos.
  - **Los filtros:** taxonomías, opciones de ACF (select, radio, button_group, checkbox y true_false), rangos numéricos, fechas, búsqueda y orden, combinados con "y" entre filtros y "o" o "y" dentro de uno.
  - **Los conteos:** fijos o dinámicos, con caché que se renueva sola al editar contenido.
  - **La paginación:** de números, "cargar más" o infinita, siempre con los filtros puestos.
  - **Los relacionados:** de la misma categoría.
  - **El SEO:** las páginas filtradas salen con `noindex` y su canonical apunta al listado sin filtros (en WordPress, Yoast y Rank Math).
- Helpers para la vista que entregan datos y no HTML: `_query_filters`, `_query_filter`, `_query_active`, `_query_reset_url`, `_query_total`, `_query_pagination`, `_query_related`, `_query_is_filtered`. El aspecto lo pone el diseño.
- `generate.mjs`: escribe `inc/query/<contenido>.php` desde la tabla Filtros, las etiquetas del listado y el spec de detalle. Las claves de las opciones son las mismas que guarda ACF. Un archivo editado a mano es un conflicto, y un spec con errores sale con 4.
- `install.mjs` (con `--check`), `check.mjs` (zonas `data-query`, el `name` de cada filtro, sin `query_posts`, sin un `WP_Query` que reemplace el archivo, salida escapada, `php -l`) y `status.mjs`.
- Pruebas de los scripts con un tema de ejemplo y del motor en PHP con funciones de WordPress simuladas.

No incluye todavía filtrar sin recargar (el JS del motor): por ahora los filtros funcionan como un formulario normal que recarga la página.
