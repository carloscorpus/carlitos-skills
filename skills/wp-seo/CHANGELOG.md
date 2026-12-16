# Changelog: wp-seo

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versión propia de la skill (semver), en `metadata.version` de `SKILL.md`.

## [1.1.1] - 2026-12-16

Se actualiza en cada proyecto con `install.mjs --overwrite` de los cinco archivos de `inc/seo/` (`install.mjs --check` da la línea). Después, en Herramientas › SEO del tema, se vuelven a aplicar los términos: la frase clave y el título que se borraron vuelven desde `palabras-clave.md`.

### Corregido
- **Aplicar un término dejaba solo la descripción.** La 1.1.0 guardaba la frase clave, el título y la descripción de cada término en tres llamadas a `WPSEO_Taxonomy_Meta::set_value()`. Pero Yoast rearma la ficha entera del término en cada guardado con solo lo que recibe (`validate_term_meta_data` no conserva el título, la descripción, la frase clave, la canónica ni los datos para redes), así que cada guardado borraba el anterior y también lo demás que el término tuviera. Ahora se guarda una sola vez por término con `set_values()`: todo lo que el término ya tiene más lo marcado, como hace el editor del término de Yoast. Visto en un proyecto real con Yoast 29.0.
- El Yoast simulado de la prueba guardaba sin borrar, al revés del real, y por eso la prueba no lo detectó. Ahora se comporta como Yoast 29.

### Probado
- `tests/motor.php` aplica los tres datos de un término (con el título editado a mano, marcado a propósito) y revisa que sobreviven los tres y la canónica que el término ya tenía; que aplicar otra vez no borra nada; y que el Yoast simulado borra como el real con un guardado suelto. Para probarlo sin el redirect, la pantalla aplica con la nueva función `<prefijo>_seo_aplicar_marcados()`.

## [1.1.0] - 2026-12-16

Se actualiza en cada proyecto con `install.mjs --overwrite inc/seo/motor.php,inc/seo/schema.php,inc/seo/pieza.php,inc/seo/descripcion.php,inc/seo/admin.php` (los cinco llevan la versión del motor; solo la pantalla cambia de verdad, y `install.mjs --check` da la línea). La auditoría se usa desde la skill, sin instalar nada.

### Agregado
- **Herramientas › SEO del tema aplica los términos de taxonomía.** Una fila aprobada con la URL de un término (`/<taxonomía>/<término>/`) ya no sale "un término se edita a mano · No aplica": la pantalla encuentra el término (por su slug en cada taxonomía pública, comparando su enlace) y muestra y aplica su frase clave, título y descripción de Yoast con `WPSEO_Taxonomy_Meta::set_value()`. Después le pide a Yoast que rehaga el índice de ese término (`Indexable_Term_Watcher::build_indexable()`), porque guardar la opción sola no lo actualiza. Igual que con las páginas: no pisa lo editado a mano. Un término de una taxonomía con noindex (o no pública) dice "la taxonomía … no se indexa (noindex)" en vez de "no encontré". Revisado contra el código de Yoast 28.7.

### Corregido
- **La página de entradas** (Ajustes › Lectura › "Página de entradas", por ejemplo `/blog/`) se reconoce en Herramientas › SEO del tema: `url_to_postid()` devuelve 0 para esa página, así que salía "No aplica" y se quedaba con el título por defecto de Yoast. Ahora se compara antes con el enlace de esa página.
- **Falso error de CollectionPage** en `audit.mjs`: en un archivo de tipo de contenido Yoast imprime el nodo de la página con `"@type": "CollectionPage"` solo, sin `WebPage`, y la regla buscaba un nodo con `WebPage`. Ahora toma como nodo de la página el de tipo `…Page` cuyo `@id` es la URL (o su canonical).
- **502 pasajeros en Local WP**: una pasada completa de `audit.mjs` puede saturar PHP y nginx responde 502 ("no live upstreams") unos segundos. Ahora lo que responde 502, 503 o 504 se vuelve a pedir dos veces (después de 1 s y 3 s). Si sigue fallando, el mensaje lo dice y sugiere bajar `--concurrencia`. Un enlace interno que no responde (5xx o sin conexión) sale como aviso aparte, no entre los "enlaces internos rotos" (esos son los 4xx y los bucles de redirección).
- **Falso aviso "xmlrpc.php responde"**: un GET siempre da 405, aunque XML-RPC esté desactivado. Ahora la auditoría le pide la lista de métodos con un POST (`system.listMethods`, no inicia sesión ni cambia nada) y avisa solo si responde una lista. El fault -32601 (desactivado por un filtro o un plugin), 403 o 404 cuentan como desactivado.

### Probado
- `tests/check.mjs`: la página de entradas, un término vacío, editado a mano y ya aplicado, y un término de una taxonomía noindex (motor con WordPress simulado). En la auditoría: un nodo solo `CollectionPage`, una URL que da 502 y después 200, una que da 502 siempre y XML-RPC con fault -32601.

## [1.0.0] - 2026-11-29

### Agregado

- Skill nueva con tres modos: configurar, migrar y auditar. Nace de una entrega real (Wix → WordPress) con títulos por defecto de Yoast («X archivo»), títulos fijos en los perfiles, schema genérico, H1 con frases y correos `@www.` que dejó el reemplazo de dominio.
- **Configurar:** `generate.mjs` arma `inc/seo/config.php` desde la línea **SEO** de cada spec, la sección **SEO** de `_shared.md`, `acf-json/` y el inventario aprobado: plantillas de título de Yoast por contenido, archivo y taxonomía (nunca «Archivo»), con variables de campos ACF (`%%cf_<grupo>_<campo>%%`); noindex y sin caja de Yoast para las taxonomías sin listado propio; archivos de autor y fecha desactivados; llms.txt activado.
- **Herramientas › SEO del tema** (`inc/seo/admin.php`): tabla actual → propuesto de los ajustes de Yoast y de la frase clave, título y descripción de cada página; aplica solo lo marcado con `WPSEO_Options::set()` y `update_post_meta`. Nunca pisa lo editado a mano: solo viene marcado lo que está vacío, con el valor predeterminado de Yoast o con lo último que aplicó la pantalla. Con Rank Math es una lista para hacerlo a mano.
- **Schema genérico** (`inc/seo/schema.php`, `pieza.php`): se suma al grafo de Yoast (y de Rank Math) sin reemplazarlo. El negocio suma el tipo del spec (cualquier subtipo de LocalBusiness u Organization) con teléfono, correo, dirección separada, horario y ubicación desde las opciones del sitio; cada página suma su tipo (ProfilePage, MedicalWebPage, CollectionPage…) y su entidad (Person, MedicalCondition, Service…) con `@id` estable unido al negocio. FAQPage solo con preguntas y respuestas visibles en esa página. Nada en las páginas de producto de WooCommerce. Un campo vacío no se imprime.
- Meta descripción de respaldo desde campos ACF (`inc/seo/descripcion.php`) cuando la caja del plugin está vacía, también para la vista previa al compartir.
- `keywords.mjs`: sugerencias del autocompletado de Google y Bing como apoyo opcional de la investigación de palabras clave; si fallan, avisa y el flujo sigue con la búsqueda web.
- **Migrar** (`redirects.mjs`): `--capturar` guarda los sitemaps y las URLs del sitio viejo antes del cambio (más Search Console, registro de 404 y archive.org si se piden); `--mapear` propone viejo → nuevo y conserva lo que el usuario decidió; `--exportar` arma el JSON para importar en Redirection (301, ignorar y pasar parámetros) y la lista de pendientes de cuentas; `--verificar` prueba cada redirección con y sin `?utm_…` y `?fbclid=…`.
- **Auditar** (`audit.mjs`): recorre el sitemap y revisa estado, redirecciones, enlaces rotos, títulos, descripciones, H1, canonical, robots, `lang`, Open Graph, imágenes, schema (JSON válido, tipos esperados, `@id` repetidos), URLs especiales de WordPress, sitemap, robots.txt con los bots de IA, llms.txt, seguridad básica y restos del reemplazo de dominio (correos `@www.` o `@….local` y el dominio viejo; las URLs `.local` del sitio local no cuentan). Solo GET y HEAD.
- `report.mjs`: informe opcional para el cliente en HTML y PDF con los 4 bloques (títulos y metadatos, estrategia y contenidos, migración, SEO técnico y datos estructurados).
- `status.mjs`, `install.mjs` y `check.mjs` como en las demás skills; pruebas en `tests/check.mjs` (con `php`, también el motor con WordPress simulado).
- **Convivencia con un SEO hecho a mano:** `install.mjs` lista la capa propia del tema (`capaPropia`) y no instala si una de sus funciones tiene el mismo nombre que una del motor (el sitio se detendría con "Cannot redeclare"); `check.mjs` marca como error cualquier función declarada dos veces en archivos que se cargan. `references/schema.md` explica cómo reemplazar la capa vieja en el mismo cambio.
- `Sin indexar` en la sección SEO de `_shared.md` (taxonomías fuera de Google aunque tengan plantilla) y `` `extracto` `` como respaldo de la descripción.

### Probado
- Tres casos reales sobre el sitio que originó la skill: auditoría de solo lectura del sitio local (detecta el correo `@….local` en las 54 páginas y el título «ACT archivos» de las etiquetas), configuración sobre una copia del tema (el schema del motor coincide con el escrito a mano: negocio, Person con credenciales, MedicalCondition y FAQPage) y migración desde un sitio viejo simulado (el JSON lo acepta el importador de Redirection 5.10.1). Con lo encontrado: el correo se informa en todas sus páginas, el H1 se compara sin la marca, se revisan los archivos de taxonomía (solo los públicos), descripciones cortas, fechas locales, el grupo "Migración (wp-seo)" ya no cae en el grupo por defecto de Redirection, la verificación agrupa las fallas por causa y dice qué hacer, y el spec global no pide línea SEO. La auditoría en producción se identifica como `wp-seo-audit/1.0`: el hosting de prueba (SiteGround) cortaba la conexión a un agente que imitaba un navegador; se puede cambiar con `WP_SEO_USER_AGENT`.
