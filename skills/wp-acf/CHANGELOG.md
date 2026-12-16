# Changelog: wp-acf

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado semántico por skill; la versión vive en `metadata.version` de `SKILL.md`.

## [1.14.2] - 2026-12-16

### Corregido
- `check.mjs`: el aviso "el texto … sigue fijo en la plantilla" no salía si el "valor actual" llevaba marcadores de color (`Hacemos *crecer* tu negocio`) y la plantilla todavía imprimía ese texto fijo con `<prefix>_highlight('Hacemos *crecer* tu negocio')`. Era el mismo fallo de design-import 1.20.1, pero al revés: `phpLiterals()` quita los marcadores de la plantilla y el valor se buscaba con ellos. Ahora, si no aparece tal cual, se busca también sin marcadores en los dos lados.
- La comparación con la carga (`inc/acf/seed/`) quita los marcadores con `stripMarkers()` en lugar de `/[|*]/g`. Así cubre todos los que acepta `wp-helper` (`* | ~ ^ =`), con la misma lista de `lib/specs.mjs`. Quita los mismos marcadores en los dos lados, así que no aparece ningún error nuevo.
- Pruebas: el aviso de texto fijo con `*…*` y con `~…~`, y la carga con `~…~`.

## [1.14.1] - 2026-12-08

### Corregido
- **Lo que el cliente quita no vuelve al presionar otra vez "Cargar contenido inicial"** (motor `inc/acf/runner.php` 1.14.1). Antes, el motor buscaba cada cosa por su nombre o su slug y volvía a crear lo que no encontraba. Así volvían una página que el cliente había mandado a la papelera o borrado (con su contenido inicial), un elemento de ejemplo en la papelera o borrado, una categoría de ejemplo renombrada (con su nombre original), un menú quitado de su ubicación y un logo quitado. Ahora el motor guarda un registro de lo que creó o usó una vez (opción `_<prefijo>_seed_registro`, sin autoload) y no lo vuelve a crear ni a asignar. Los términos se siguen por su ID: renombrado sigue siendo el mismo. El informe dice `omitido (borrada o en la papelera)`, `omitido (ya se configuró antes…)` u `omitido (ya se puso antes…)`.
- Lo editado sigue sin pisarse, igual que antes, y una sección nueva se sigue cargando. Para recuperar algo: restaurarlo desde la papelera de WordPress.
- Un proyecto cargado con un motor anterior no tiene registro. La primera carga con el motor nuevo anota lo que existe y además reconoce una página o un ejemplo en la papelera y una categoría renombrada (por su slug). Lo que se borró del todo antes de actualizar no se puede reconocer. Actualízalo en cada proyecto con `install.mjs --overwrite inc/acf/runner.php`.
- Prueba nueva del motor sobre un WordPress simulado (`tests/php/`): carga, cambios del cliente y segunda carga. Necesita `php`; sin él la prueba se salta y lo avisa.

## [1.14.0] - 2026-12-08

### Agregado
- **Pantalla con pestañas, como Rank Math.** En una página con 2 o más secciones, cada sección va en su pestaña a la izquierda (campo `tab`, `placement: left`), y dentro la etiqueta queda a la izquierda y el campo a la derecha (`layout: row` en el `group` de la sección, con la clase `wpacf-seccion`). Una página con una sola sección no lleva pestaña, solo las etiquetas a la izquierda. Solo cambia la pantalla: los nombres, las claves, `get_field()`, las cargas y lo guardado son los mismos.
- **`- **Pantalla ACF:** pestañas | clásica`** en `specs/_shared.md`. Sin la etiqueta, un tema que ya tiene grupos en `acf-json/` se queda como está (un proyecto anterior sigue en clásica aunque se regenere, con un aviso de cómo cambiarlo) y un proyecto nuevo usa pestañas. Un valor desconocido es código `4`. Cambiar de pantalla reescribe los grupos: salen como conflicto y se pasan con `--overwrite`.
- `generate.mjs` devuelve `screen` y `screenSource` (`etiqueta`, `acf-json`, `nuevo`); `status.mjs` devuelve `screen`; `check.mjs` no cuenta las pestañas como secciones y avisa si un grupo tiene la otra pantalla.
- Motor `inc/acf/runner.php` 1.14.0: CSS del admin (`acf/input/admin_head`) que esconde el título de la sección cuando ya está en la pestaña. Solo toca las secciones con la clase `wpacf-seccion`; la pantalla clásica no cambia. Con el motor anterior las pestañas funcionan igual, solo se ve el título repetido. Actualízalo con `install.mjs --overwrite inc/acf/runner.php`.

## [1.13.0] - 2026-11-17

Correcciones que pidió un proyecto con cursos, cuenta de usuario, administrador y WooCommerce, que usaba atajos a mano mientras tanto.

### Agregado
- **Páginas sin campos.** `Grupo ACF: ninguno` o `Ubicación: ninguna` (acceso, cuenta, carrito, checkout) ya no son error: la página no tiene `group_*.json`, pero sigue siendo página de WordPress. Decir `ninguna` con secciones que tienen grupo sí es error, para no perder esos campos.
- **`Página WP` en el spec.** `ninguna`: la vista no es página de WordPress (pestañas de `/cuenta/`, `/administrador/`). `<slug>`: la página se crea con ese slug; la clave en `paginas.php` sigue siendo el slug del spec, así las cargas y los menús no cambian. Dos specs con el mismo slug, o una hija de una página que no se crea, son código `4`.
- **`Origen: plugin`** en "Contenido dinámico": un tipo que registra un plugin (`curso`, `leccion`). Sirve en `relationship`, `post_object` y `Ubicación` con su nombre como `post_type`, pero no genera `post_type_*.json` ni sus taxonomías.
- **`URL` en el listado y el detalle.** `URL: /soluciones-de-sueno/` va a `has_archive_slug` y `URL: /soluciones-de-sueno/<slug>/` a `rewrite.slug` del tipo de contenido. Se lee de los specs de cualquier estado; `check.mjs` avisa si el JSON tiene otras URL.

### Corregido
- **Páginas de WooCommerce en `paginas.php`.** Una página con plantilla en `woocommerce/` (carrito, checkout, gracias) ya no se crea con esa plantilla como plantilla de página: esas páginas las crea WooCommerce.
- **Conflictos falsos por CRLF.** `generate.mjs` toma como igual un archivo que solo cambia en los saltos de línea (git en Windows con `core.autocrlf`): no es conflicto ni se reescribe.
- **El logo pisaba las medidas del tema.** El motor ya no vuelve a declarar `custom-logo` si el tema lo hizo (corre con prioridad 20, después del setup). En un proyecto: `install.mjs --overwrite inc/acf/runner.php`.
- `Ubicación: tipo de contenido = <contenido>` de origen `woo` apunta a `product` (antes `post`).

## [1.12.2] - 2026-11-08

### Cambiado
- Pruebas, fixtures y `references/mapeo-tipos.md` con la regla de design-import 1.17.0: sin cantidad de caracteres y, en imágenes, `Recomendado: hasta 2000 px en el lado más largo, …`. El generador no cambia: copia la descripción del spec a la ayuda del campo. En un proyecto que ya tiene el formato anterior, basta corregir los specs y volver a correr `generate.mjs`.

## [1.12.1] - 2026-11-08

### Corregido
- **El listado del blog no entraba en `inc/acf/paginas.php`.** `generate.mjs` solo pasaba las páginas estáticas, y el Blog es un listado (`Tipo: listado` con `Ubicación: página de entradas` o plantilla `home.php`, como lo escribe design-import 1.16.0). Por eso el motor no creaba la página Blog, no la fijaba en Ajustes > Lectura y su carga no tenía dónde guardarse. Ahora la página de entradas entra en la lista con `'entradas' => true`, sin plantilla de página y sin padre.
- La prueba usa un listado real del blog (antes usaba la portada con otra ubicación y no detectaba el error).
- El motor no cambia: en cada proyecto basta volver a correr `generate.mjs` y "Cargar contenido inicial".

## [1.12.0] - 2026-11-08

### Agregado
- **Ubicación `página de entradas`.** Un spec con `Ubicación: página de entradas (posts page)` o con la plantilla `home.php` es la página que WordPress usa para la lista de posts del blog. El grupo de campos se ubica con la regla `page_type = posts_page`; `paginas.php` la marca con `'entradas' => true` (sin plantilla de página: `home.php` la usa WordPress sola); y el motor la crea y la fija en Ajustes > Lectura > "Tu página de entradas" (`page_for_posts`). Si el sitio ya tiene una página de entradas publicada, la usa y no la cambia; sus campos se cargan ahí.
- Prueba de la ubicación, de `paginas.php` y del motor.

### Cambiado
- Motor `inc/acf/runner.php` 1.12.0: actualízalo en cada proyecto con `install.mjs --overwrite inc/acf/runner.php`.

## [1.11.0] - 2026-11-08

### Agregado
- **Marcador `_term` en las cargas.** `['_term' => 'especiales', 'taxonomy' => 'category', 'nombre' => 'Especiales']` es el ID de ese término; si no existe, el motor lo crea (`nombre` es opcional, si no usa el slug). Sirve para llenar un campo `taxonomy` o un repeater de categorías con la elección inicial (por ejemplo las categorías de la portada del Blog, en orden). `check.mjs` avisa como error un `_term` sin `taxonomy`.
- **Marcadores `_post` y `_user`.** `['_post' => 'contacto', 'type' => 'page']` es el ID de una página o entrada por su slug; `['_user' => 'admin']`, el de un usuario por login o correo.
- **Tipos de campo nuevos** (ya no paran `generate.mjs`): `post_object` y `page_link` (`Contenido: producto`, también `page` y `post`; sin `Contenido:` eligen entre páginas; `Múltiple` deja elegir varios), `user` (`Rol: editor, author`), `google_map`, `range` (`Mínimo`/`Máximo`), `password`, `time_picker`, `date_time_picker`, `message`, `tab`, `accordion`, `clone` (`Clonar: <campo o grupo de los specs>`) y `flexible_content` (cada layout es una fila `campo.layout` de tipo `group` y sus subcampos `campo.layout.sub`; `Mínimo`/`Máximo` de bloques). Un tipo que ACF no tiene sigue siendo un error.
- `check.mjs` compara los layouts de un `flexible_content` (cada uno es un campo del spec), sus límites y el campo que clona un `clone`, y revisa que las claves de los layouts no se repitan.
- `references/mapeo-tipos.md`, `carga-contenido.md` (tabla con todos los marcadores y cómo se cargan los tipos nuevos) y `plantillas.md` (cómo imprimir cada uno).

### Cambiado
- Motor `inc/acf/runner.php` 1.11.0: los marcadores se resuelven en una sola función que recorre la carga a cualquier profundidad (campo suelto, repeater, group, layout de un flexible); el comportamiento de `_file`, `_page` e `_item` no cambia. Actualízalo en cada proyecto con `install.mjs --overwrite inc/acf/runner.php`.

## [1.10.0] - 2026-11-08

### Agregado
- Campos `taxonomy`: `generate.mjs` ya no los rechaza. La descripción del spec dice qué taxonomía es (`Taxonomía: category`): una nativa (`category`, `post_tag`, `product_cat`, `product_tag`) o una de "Contenido dinámico". El campo solo elige un término que ya existe (devuelve su ID, sin crear términos ni asignarlos a ninguna entrada) y no registra ninguna taxonomía. Para elegir varias en un orden (por ejemplo las categorías de la portada del Blog) el spec usa un `repeater` con un `taxonomy` dentro. Sin `Taxonomía:` o con una que no existe es un error (código 4). Si la taxonomía es de un contenido de "Contenido dinámico", ese contenido cuenta como usado.
- `check.mjs` compara la taxonomía del campo con la del JSON.
- `references/mapeo-tipos.md` documenta el tipo; pruebas de generación, errores y `check`.

## [1.9.0] - 2026-11-08

### Agregado
- **Aviso de contenido sin usar.** Un contenido de "Contenido dinámico" que ningún spec de los estados pedidos usa (ni en `Contenido`, ni en `Ubicación`, ni con `Contenido:` en un relationship) no se genera, y antes se saltaba sin decir nada. Ahora `generate.mjs` (también con `--dry-run`) devuelve `warnings` y `check.mjs` los suma a los suyos: dicen qué contenido es, que no se genera su tipo de contenido ni sus taxonomías (con sus nombres) y qué revisar (su listado o detalle y su estado). Un contenido de WooCommerce y uno de blog sin taxonomías propias no avisan, porque no tienen nada que generar.
- Prueba: el tema de ejemplo sin avisos y, con `--page home`, el aviso de `producto` y su taxonomía.

## [1.8.0] - 2026-11-06

### Agregado
- Campos `relationship`: `generate.mjs` ya no los rechaza. La descripción del spec dice de qué contenido se eligen las entradas (`Contenido: producto` o `Contenidos: producto, post`, cada uno de la tabla "Contenido dinámico" de `_shared.md`; `cpt` = su clave, `post` = `post`, `woo` = `product`). El JSON devuelve IDs, solo entradas publicadas, con buscador (y filtro por taxonomía si el contenido tiene una, o por tipo si nombra varios). `Máximo: n` / `Mínimo: n` limitan cuántas se eligen. Sin `Contenido:` o con un contenido que no existe es un error (código 4). Un contenido `cpt` usado solo por un relationship también genera su tipo de contenido.
- Carga inicial: `['_item' => '<id>']` en un relationship es el ID del elemento de ejemplo con ese `id`. El motor carga primero los archivos con `items` para que existan; un `_item` que no aparece se quita de la lista.
- `check.mjs` compara el contenido y los límites del relationship con el JSON, y avisa como error un `_item` que no es el `id` de ningún elemento de ejemplo.
- `references/plantillas.md`: cómo imprimir un relationship (IDs, saltar los no publicados, título, enlace e imagen destacada, sin `WP_Query`).

### Cambiado
- Motor `inc/acf/runner.php` 1.8.0: actualízalo en cada proyecto con `install.mjs --overwrite inc/acf/runner.php`.

## [1.7.1] - 2026-11-03

### Cambiado
- `SKILL.md`: una corrección después de conectar (campo nuevo, quitado o de otro tipo, texto corregido en la carga, sección movida, componente con otros argumentos) actualiza el spec en el mismo paso; si es un campo, primero el spec y después `generate.mjs`.

## [1.7.0] - 2026-11-03

### Agregado
- `check.mjs` también revisa los componentes que llama cada sección conectada (`get_template_part()`, con o sin segundo nombre). Avisa cuando un componente trata los saltos o los colores por su cuenta (`nl2br`, partir el texto por líneas, cambiar los marcadores con `str_replace` o una regex) en vez de `<prefix>_highlight()`, y cuando imprime con `esc_html()` un textarea que la sección le pasa por `$args`. Antes solo miraba el archivo de la sección, y un componente con regla propia hacía que el color saliera en un textarea solo si tenía salto de línea.

### Cambiado
- `references/plantillas.md`, `paralelo.md` y `SKILL.md`: el texto pasa al componente tal cual (marcadores y saltos incluidos) y el componente lo imprime con `<prefix>_highlight()`, sin reglas propias. Un componente compartido con reglas propias lo corrige el hilo principal una vez; el subagente solo lo reporta.

## [1.6.0] - 2026-10-31

### Agregado
- Límite de filas de un repetidor desde el spec: si la descripción de la fila del repetidor dice `Máximo: 6` y/o `Mínimo: 2` (también `Máx. 6`, `Mínimo de 2`), el JSON sale con `max: 6` / `min: 2` (0 = sin límite); el texto sigue en las instrucciones del campo. Un máximo `0` o un mínimo mayor que el máximo es un error de `generate.mjs`; la palabra "máximo" sin número, o en una fila que no es repeater, no es un límite.
- `check.mjs` compara `min`/`max` del JSON con el spec: un límite escrito en el spec después de generar pide correr `generate.mjs` otra vez.
- `SKILL.md`: paso "Changing the rows limit of a repeater" para cuando el usuario lo pide ya con todo generado (se escribe en el spec, se regenera y se comprueba; el JSON no se toca a mano).

### Cambiado
- La regla "no se impone ningún límite al editor" ahora exceptúa las filas de un repetidor cuando el spec lo dice. `maxlength` y los tamaños de imagen siguen sin límite.

## [1.5.0] - 2026-10-30

### Cambiado
- Las plantillas pasan `alt_fallback` a `<prefix>_image()` (`wp-helper` 1.3.0): si el cliente cambia una imagen y no escribe el alt, se usa el título de su sección (una imagen), título más posición (varias iguales) o el título de su tarjeta (cada imagen es una sub-sección). Las decorativas siguen con `'alt' => ''`. El campo alt vacío se pasa como `null`, no como `''`, para que el respaldo aplique.
- `references/plantillas.md`: regla nueva "Alt text of images" y ejemplo corregido; la regla de "sin texto de respaldo" admite el `alt_fallback` porque sale de un campo de contenido.

## [1.4.0] - 2026-10-30

### Cambiado
- Un título o párrafo de varias líneas es un solo campo `textarea`, no un campo por línea. Si el cliente escribe con Enter, la web muestra el salto: la plantilla lo imprime con `<prefix>_highlight()` de `wp-helper` 1.2.0, que también pone los colores. El campo de ACF queda sin formato de saltos (`new_lines` vacío) a propósito.
- `generate.mjs`: un textarea con `<br>` en "valor actual" suma a sus instrucciones "Usa Enter para pasar a otra línea."
- `references/plantillas.md`, `carga-contenido.md` (el salto va como `"…\n…"` en la carga), `mapeo-tipos.md`, el brief de subagentes y el bloque de `CLAUDE.md`.

### Agregado
- `status.mjs` lista en `lineas` los textos partidos en un campo por línea (`…_linea_1`, `…_linea_2`) y `next` pide unirlos en un textarea antes de generar, sin preguntar: el código de la plantilla ya muestra los saltos y los colores. Un salto que el diseño solo mostraba en escritorio queda en todas las pantallas; un color sin estilo en `wp-helper` se agrega solo (la clase del diseño, el nombre sin `text-` y el primer marcador libre). Al final se le dice al usuario qué se unió. `check.mjs` avisa lo mismo.
- `status.mjs` dice si el helper de texto del tema ya respeta los saltos (`textLineBreaks`) y pide actualizar `wp-helper` cuando hay textareas y no lo hace.
- `check.mjs` avisa cuando un textarea de una sección conectada se imprime con `esc_html()` (pierde los saltos), y lee bien un texto de la carga con `\n` entre comillas dobles.
- Motor 1.4.0: no cambia; solo sube su número de versión (reinstalarlo es opcional).

## [1.3.2] - 2026-10-22

### Cambiado
- `SKILL.md` y el bloque de `CLAUDE.md` nombran a `wp-query` como el paso siguiente para los listados, sus filtros y su paginación (antes decían `wp-contenido`). El motor no cambia.

## [1.3.1] - 2026-10-22

### Corregido
- `check.mjs`: un "valor actual" con `*` o `|` (por ejemplo "Los campos con * son obligatorios.") ya no da el error falso "no está en la carga". La carga se leía sin esos marcadores y el spec se comparaba con ellos; ahora se quitan de los dos lados.

### Cambiado
- `slugify` y las claves de las opciones de un campo (`fieldChoices`) pasan a `shared/specs.mjs`, para que `wp-query` arme las mismas claves que guarda ACF. El JSON generado no cambia.
- El motor no cambia; solo sube su número de versión (reinstalarlo con `install.mjs --overwrite inc/acf/runner.php` es opcional).

## [1.3.0] - 2026-10-22

### Agregado
- Páginas hijas: la etiqueta `Padre` del spec (design-import 1.5.0) llega a `inc/acf/paginas.php` como `'padre'`, cada padre va antes que sus hijas y el motor crea la hija debajo de él (`/servicios/diseno-web/`). Una página que una versión anterior del motor dejó en el primer nivel se cuelga del padre sin tocar su contenido. `generate.mjs` sale con `4` si el padre no se genera con los mismos estados o hay un ciclo.
- Motor 1.3.0: reinstala `inc/acf/runner.php` (`install.mjs`) en los temas que ya lo tienen.

## [1.2.0] - 2026-10-22

### Agregado
- `status.mjs`: una sola lectura del tema (solo lee) que dice si el motor está instalado y al día (versión), si existen los helpers de `wp-helper`, si el JSON está generado, el estado de cada página con sus secciones `conectado` y su carga, y la lista `next` de lo que falta. El paso 1 de `SKILL.md` lo corre primero y salta lo ya hecho (por ejemplo no repite `install.mjs`), en vez de explorar el tema.

## [1.1.0] - 2026-10-22

### Corregido
- `['_page' => 'slug']` de una carga ya no guarda la URL absoluta (`http://copam.local/…`) en la base de datos: guarda la ruta relativa (`/slug/`, `/` para la portada). Así el contenido no depende de si el sitio está en local o en producción.

### Agregado
- `check.mjs` da error si una carga de `inc/acf/seed/` trae una dirección de desarrollo (`localhost`, `127.0.0.1`, `*.local`, `*.test`) y pide una ruta relativa o `_page`.

### Nota
- Lo ya cargado con URL absoluta no se corrige solo (el motor nunca pisa lo cargado): cambia esas URLs una vez, por ejemplo con `wp search-replace 'http://copam.local' '' --all-tables`.

## [1.0.0] - 2026-10-21

### Agregado
- Primera versión. Pasa los specs de `design-import` a ACF Pro administrable: campos, tipos de contenido, taxonomías y páginas de opciones como ACF JSON (`acf-json/`), importados a la base de datos para poder editarlos desde el admin, y el contenido del diseño cargado como contenido real.
- `generate.mjs`: un `group_*.json` por página (cada sección es un campo `group`; repeaters y subcampos anidados; instrucciones y requerido desde la tabla), `post_type_*.json` y `taxonomy_*.json` de la tabla "Contenido dinámico" (origen `cpt`), `ui_options_page_*.json` por cada página de opciones nombrada en una `Ubicación`, e `inc/acf/paginas.php` con las páginas de WordPress. Claves estables a partir del nombre; `modified` solo cambia si cambia el contenido. `--dry-run`, `--overwrite` / `--skip` para los archivos que ya existen y son distintos (por ejemplo guardados desde el admin), `--page`, `--states`.
- Sin límites para el editor: ni `maxlength`, ni mínimos o máximos de filas, ni tamaños de imagen; la recomendación queda en las instrucciones del campo.
- `inc/acf/runner.php` (motor genérico, con el prefijo del tema): importa el JSON a la base como el botón "Sync" de ACF, crea las páginas con su plantilla, carga el contenido de `inc/acf/seed/*.php` (textos, imágenes y archivos subidos una sola vez a la biblioteca de medios, enlaces a páginas por slug, elementos de ejemplo de un contenido con sus términos), crea los menús, asigna el logo de Personalizar y registra las ubicaciones. Corre al activar el tema y desde Herramientas > Cargar contenido inicial; es idempotente y no pisa lo que el cliente ya editó.
- `install.mjs`: copia el motor, `inc/acf/sitio.php` (menús y logo) y `inc/acf/seed/`, conecta `functions.php` y agrega su bloque al `CLAUDE.md` del tema.
- `check.mjs`: el JSON coincide con los specs (campos, tipos, requerido, ubicación, claves únicas); cada sección con `ACF: conectado` lee su grupo con `get_field` (con `'option'` en las páginas de opciones), ya no trae el texto fijo y tiene su carga con el grupo, los textos y los archivos; el motor está instalado.
- Pasos por página en paralelo con un subagente por página (solo su carpeta y su carga).
- Referencias: JSON de ACF, mapeo de tipos, formato de la carga, plantillas, menús y logo, y paralelo.
- `tests/check.mjs` con un tema de ejemplo. El PHP del motor no se ejecuta en la prueba.

### Límites
- Tipos que aún no genera: `post_object`, `relationship`, `taxonomy`, `page_link`, `user`, `google_map`, `tab`, `accordion`, `flexible_content`, `clone`, `message`, `password` y los selectores de hora. Sin lógica condicional entre campos.
- No hace consultas, filtros, buscador ni paginación (`wp-contenido`) ni WooCommerce (`wp-woo`), ni multilenguaje.
