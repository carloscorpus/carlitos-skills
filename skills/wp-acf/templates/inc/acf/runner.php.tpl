<?php
defined('ABSPATH') || exit;

/*
 * Sincronización de ACF y carga inicial de contenido (skill wp-acf).
 * Versión del motor: {{ENGINE_VERSION}}
 *
 * Genérico: no se edita por proyecto. Los datos del proyecto viven en:
 *   inc/acf/paginas.php   páginas de WordPress (lo genera wp-acf desde los specs)
 *   inc/acf/sitio.php     menús y logo
 *   inc/acf/seed/*.php    texto, imágenes y enlaces de cada página, de las opciones y de los contenidos de ejemplo
 *
 * Se ejecuta al activar el tema y desde Herramientas > Cargar contenido inicial. Es idempotente: cada grupo
 * de campos se carga una sola vez (queda una marca) y nunca pisa lo que el cliente ya editó. Lo que el cliente
 * borró, mandó a la papelera, renombró o quitó (páginas, ejemplos, términos, menús, logo) no se vuelve a crear.
 */

// ---------- Menús y logo (en cada petición) ----------

function {{PREFIX}}_acf_site(): array
{
    static $site = null;
    if ($site === null) {
        $file = get_theme_file_path('inc/acf/sitio.php');
        $site = is_readable($file) ? (array) require $file : [];
    }
    return $site;
}

function {{PREFIX}}_acf_setup_site()
{
    $site = {{PREFIX}}_acf_site();

    $locations = [];
    foreach ((array) ($site['menus'] ?? []) as $location => $menu) {
        $locations[(string) $location] = (string) ($menu['nombre'] ?? $location);
    }
    if ($locations) {
        register_nav_menus($locations);
    }

    // Si el tema ya declaró custom-logo (con sus medidas, en inc/setup.php) no se vuelve a declarar: lo pisaría.
    if (!empty($site['logo']) && !current_theme_supports('custom-logo')) {
        add_theme_support('custom-logo');
    }
}
// Prioridad 20: corre después del setup del tema (10), así ve su custom-logo.
add_action('after_setup_theme', '{{PREFIX}}_acf_setup_site', 20);

// ---------- Pantalla con pestañas (solo admin) ----------

// Con "Pantalla ACF: pestañas" cada sección lleva la clase wpacf-seccion y su nombre ya está en la pestaña de la
// izquierda: se esconde el título repetido y el borde del grupo. Sin esa clase (pantalla clásica) no cambia nada.
function {{PREFIX}}_acf_admin_css()
{
    echo '<style id="wpacf-seccion">'
        . '.acf-field.wpacf-seccion{padding:0;border:0}'
        . '.acf-field.wpacf-seccion>.acf-label{display:none}'
        . '.acf-field.wpacf-seccion>.acf-input>.acf-fields{border:0}'
        . '</style>';
}
add_action('acf/input/admin_head', '{{PREFIX}}_acf_admin_css');

// ---------- Utilidades ----------

// Misma clave que genera wp-acf (generate.mjs): depende solo del nombre del campo.
function {{PREFIX}}_acf_key(string $name): string
{
    return 'field_' . substr(sha1('wp-acf:field:' . $name), 0, 13);
}

// Registro de lo que el motor ya creó o usó una vez: páginas, elementos de ejemplo, términos, menús y logo.
// Lo que está en el registro no se vuelve a crear aunque el cliente lo haya borrado, mandado a la papelera,
// renombrado o desasignado: lo que el cliente quita no vuelve solo. Una sola opción, sin autoload.
//   'paginas'   => [clave de paginas.php => ID]
//   'elementos' => [post_type => [id de la carga => ID]]
//   'terminos'  => [taxonomía => [nombre de la carga => term_id]]
//   'menus'     => [ubicación => ID del menú]
//   'logo'      => ID del adjunto
function {{PREFIX}}_acf_registro(?array $nuevo = null): array
{
    static $registro = null;
    if ($registro === null) {
        $registro = (array) get_option('_{{PREFIX}}_seed_registro', []);
    }
    if ($nuevo !== null) {
        $registro = $nuevo;
        update_option('_{{PREFIX}}_seed_registro', $registro, false);
    }
    return $registro;
}

// Anota en el registro: {{PREFIX}}_acf_recordar(['paginas', 'home'], 12).
function {{PREFIX}}_acf_recordar(array $path, $value): void
{
    $registro = {{PREFIX}}_acf_registro();
    $node     = &$registro;
    foreach ($path as $part) {
        if (!isset($node[$part]) || !is_array($node[$part])) {
            $node[$part] = [];
        }
        $node = &$node[$part];
    }
    $node = $value;
    unset($node);
    {{PREFIX}}_acf_registro($registro);
}

// Lo anotado en el registro (null si nunca se anotó).
function {{PREFIX}}_acf_recordado(array $path)
{
    $node = {{PREFIX}}_acf_registro();
    foreach ($path as $part) {
        if (!is_array($node) || !array_key_exists($part, $node)) {
            return null;
        }
        $node = $node[$part];
    }
    return $node;
}

// ¿Esta entrada o página sigue viva? (no borrada del todo ni en la papelera)
function {{PREFIX}}_acf_vivo(int $id): bool
{
    $status = $id ? get_post_status($id) : false;
    return $status !== false && $status !== 'trash';
}

// Término de ejemplo de una carga: lo crea una sola vez y devuelve su ID (0 si no existe o se borró).
// Se sigue por su ID, así uno renombrado es el mismo término y uno borrado no se vuelve a crear.
function {{PREFIX}}_acf_term(string $name, string $taxonomy): int
{
    if ($name === '' || !taxonomy_exists($taxonomy)) {
        return 0;
    }

    $known = {{PREFIX}}_acf_recordado(['terminos', $taxonomy, $name]);
    if ($known !== null) {
        $term = get_term((int) $known, $taxonomy);
        return ($term && !is_wp_error($term)) ? (int) $term->term_id : 0;
    }

    // Sin registro (motor anterior a 1.14.1): por su nombre o por su slug (al renombrarlo el slug no cambia).
    $found = term_exists($name, $taxonomy);
    $id    = $found ? (int) (is_array($found) ? $found['term_id'] : $found) : 0;
    if (!$id) {
        $term = get_term_by('slug', sanitize_title($name), $taxonomy);
        $id   = $term ? (int) $term->term_id : 0;
    }
    if (!$id) {
        $made = wp_insert_term($name, $taxonomy);
        $id   = is_wp_error($made) ? (int) $made->get_error_data('term_exists') : (int) $made['term_id'];
    }
    if ($id) {
        {{PREFIX}}_acf_recordar(['terminos', $taxonomy, $name], $id);
    }
    return $id;
}

// Sube un archivo del tema (assets/...) a la biblioteca de medios una sola vez y devuelve su ID (0 si falla).
function {{PREFIX}}_acf_attachment(string $relative): int
{
    $path = get_theme_file_path($relative);
    if (!is_readable($path)) {
        return 0;
    }

    $existing = get_posts([
        'post_type'      => 'attachment',
        'post_status'    => 'inherit',
        'posts_per_page' => 1,
        'fields'         => 'ids',
        'meta_key'       => '_{{PREFIX}}_seed_file',
        'meta_value'     => $relative,
    ]);
    if ($existing) {
        return (int) $existing[0];
    }

    require_once ABSPATH . 'wp-admin/includes/file.php';
    require_once ABSPATH . 'wp-admin/includes/image.php';
    require_once ABSPATH . 'wp-admin/includes/media.php';

    $tmp = wp_tempnam($path);
    if (!$tmp || !copy($path, $tmp)) {
        return 0;
    }

    $id = media_handle_sideload(['name' => basename($path), 'tmp_name' => $tmp], 0);
    if (is_wp_error($id)) {
        @unlink($tmp);
        return 0;
    }

    update_post_meta($id, '_{{PREFIX}}_seed_file', $relative);
    return (int) $id;
}

// Resuelve un marcador de una carga a su valor. Devuelve null si lo que nombra no existe (el llamador lo quita).
//   ['_file' => 'assets/img/x.webp', 'alt' => '...']  ID del adjunto (image, file, gallery)
//   ['_page' => 'tarifario']                          ruta relativa de esa página ('/tarifario/'), sin dominio: así la
//                                                     base de datos no depende de si el sitio está en local o en producción
//   ['_item' => 'producto-1']                         ID del elemento de ejemplo con ese id (relationship, post_object, page_link)
//   ['_post' => 'contacto', 'type' => 'page']         ID de una página o entrada por su slug (type: 'page' por defecto)
//   ['_term' => 'especiales', 'taxonomy' => 'category', 'nombre' => 'Especiales']
//                                                     ID del término (taxonomy); si no existe lo crea (nombre opcional)
//   ['_user' => 'admin']                              ID del usuario por su login o su correo
function {{PREFIX}}_acf_marker(string $marker, array $value, array $pages)
{
    switch ($marker) {
        case '_file':
            $id = {{PREFIX}}_acf_attachment((string) $value['_file']);
            if ($id && !empty($value['alt']) && get_post_meta($id, '_wp_attachment_image_alt', true) === '') {
                update_post_meta($id, '_wp_attachment_image_alt', (string) $value['alt']);
            }
            return $id ?: '';

        case '_page':
            $slug = (string) $value['_page'];
            $link = isset($pages[$slug]) ? get_permalink($pages[$slug]) : '';
            return wp_make_link_relative($link ?: home_url('/' . trim($slug, '/') . '/'));

        case '_item':
            $found = get_posts([
                'post_type'      => 'any',
                'post_status'    => 'any',
                'posts_per_page' => 1,
                'fields'         => 'ids',
                'meta_key'       => '_{{PREFIX}}_seed_id',
                'meta_value'     => (string) $value['_item'],
            ]);
            return $found ? (int) $found[0] : null;

        case '_post':
            $slug = (string) $value['_post'];
            $type = (string) ($value['type'] ?? 'page');
            if ($type === 'page' && !empty($pages[$slug])) {
                return (int) $pages[$slug];
            }
            $post = get_page_by_path($slug, OBJECT, $type);
            return $post ? (int) $post->ID : null;

        case '_term':
            $taxonomy = (string) ($value['taxonomy'] ?? '');
            if ($taxonomy === '' || !taxonomy_exists($taxonomy)) {
                return null;
            }
            $slug = sanitize_title((string) $value['_term']);
            $term = get_term_by('slug', $slug, $taxonomy);
            if ($term) {
                return (int) $term->term_id;
            }
            $name = (string) ($value['nombre'] ?? ucfirst(str_replace('-', ' ', $slug)));
            $made = wp_insert_term($name, $taxonomy, ['slug' => $slug]);
            if (is_wp_error($made)) {
                $existing = $made->get_error_data('term_exists');
                return $existing ? (int) $existing : null;
            }
            return (int) $made['term_id'];

        case '_user':
            $user = get_user_by('login', (string) $value['_user']) ?: get_user_by('email', (string) $value['_user']);
            return $user ? (int) $user->ID : null;
    }

    return null;
}

// Recorre una carga a cualquier profundidad (campo suelto, repeater, group, layouts de un flexible_content) y
// reemplaza cada marcador. Un marcador que no se resuelve se quita de su lista o de sus claves.
function {{PREFIX}}_acf_resolve($value, array $pages)
{
    if (!is_array($value)) {
        return $value;
    }

    foreach (['_file', '_page', '_item', '_post', '_term', '_user'] as $marker) {
        if (isset($value[$marker])) {
            return {{PREFIX}}_acf_marker($marker, $value, $pages);
        }
    }

    $resolved = [];
    foreach ($value as $key => $item) {
        $item = {{PREFIX}}_acf_resolve($item, $pages);
        if ($item !== null) {
            $resolved[$key] = $item;
        }
    }
    return array_is_list($value) ? array_values($resolved) : $resolved;
}

// ---------- 1. Sincronizar el JSON con la base de datos ----------

// Igual que el botón "Sync" de ACF: importa los grupos, tipos de contenido, taxonomías y páginas de opciones
// del acf-json/ que faltan en la base o son más nuevos, para poder editarlos desde el admin.
function {{PREFIX}}_acf_sync(): array
{
    if (!function_exists('acf_get_local_json_files') || !function_exists('acf_import_internal_post_type') || !function_exists('acf_get_internal_post_type_posts')) {
        return ['error' => 'ACF Pro 6.1 o superior no está activo.'];
    }

    $report = [];
    $json = acf_get_setting('json');
    acf_update_setting('json', false);

    foreach (['acf-field-group', 'acf-post-type', 'acf-taxonomy', 'acf-ui-options-page'] as $type) {
        $files = acf_get_local_json_files($type);
        if (!$files) {
            continue;
        }

        foreach (acf_get_internal_post_type_posts($type) as $post) {
            if (($post['local'] ?? '') !== 'json' || !empty($post['private']) || empty($files[$post['key']])) {
                continue;
            }

            $in_db    = !empty($post['ID']);
            $modified = (int) ($post['modified'] ?? 0);
            if ($in_db && (!$modified || $modified <= (int) get_post_modified_time('U', true, $post['ID']))) {
                continue;
            }

            $local = json_decode((string) file_get_contents($files[$post['key']]), true);
            if (!is_array($local)) {
                continue;
            }

            $local['ID'] = $in_db ? (int) $post['ID'] : 0;
            acf_import_internal_post_type($local, $type);
            $report[] = ['tipo' => $type, 'clave' => $post['key'], 'accion' => $in_db ? 'actualizado' : 'importado'];
        }
    }

    acf_update_setting('json', $json);
    return $report;
}

// ---------- 2. Páginas de WordPress ----------

function {{PREFIX}}_acf_pages(): array
{
    $file  = get_theme_file_path('inc/acf/paginas.php');
    $pages = is_readable($file) ? (array) require $file : [];
    $ids   = [];
    $report = [];

    // paginas.php trae cada padre antes que sus hijas, así su ID ya está en $ids.
    foreach ($pages as $key => $page) {
        $slug  = (string) ($page['slug'] ?? $key);
        $front = !empty($page['frente']);
        $front_id = get_option('show_on_front') === 'page' ? (int) get_option('page_on_front') : 0;
        $front_ok = $front_id && get_post_status($front_id) === 'publish';

        // La página de entradas (Ajustes > Lectura > "Tu página de entradas"): la lista de posts del blog (home.php).
        $posts    = !$front && !empty($page['entradas']);
        $posts_id = $posts ? (int) get_option('page_for_posts') : 0;
        $posts_ok = $posts_id && get_post_status($posts_id) === 'publish';

        $parent_key = $front ? '' : (string) ($page['padre'] ?? '');
        $parent_id  = $parent_key === '' ? 0 : (int) ($ids[$parent_key] ?? 0);
        if ($parent_key !== '' && !$parent_id) {
            $report[$key] = ['estado' => 'omitido (falta la página padre ' . $parent_key . ')'];
            continue;
        }

        // Una página que el motor ya creó o usó y que el cliente borró o mandó a la papelera no se vuelve a crear.
        $known = (int) {{PREFIX}}_acf_recordado(['paginas', (string) $key]);
        if ($known && !{{PREFIX}}_acf_vivo($known)) {
            $report[$key] = ['estado' => 'omitido (borrada o en la papelera)'];
            continue;
        }

        $id    = 0;
        $state = 'existente';
        $path  = $parent_id ? get_page_uri($parent_id) . '/' . $slug : $slug;
        if ($front && $front_ok) {
            $id = $front_id;
        } elseif ($posts && $posts_ok) {
            $id = $posts_id;
        } elseif ($known) {
            $id = $known;
        } else {
            $existing = get_page_by_path($path);
            // Sin registro (motor anterior a 1.14.1): una página en la papelera también cuenta como borrada.
            // WordPress le agrega "__trashed" al slug al mandarla a la papelera.
            $trashed = ($existing && $existing->post_status === 'trash') ? $existing : get_page_by_path($path . '__trashed');
            if ($trashed && $trashed->post_status === 'trash') {
                {{PREFIX}}_acf_recordar(['paginas', (string) $key], (int) $trashed->ID);
                $report[$key] = ['estado' => 'omitido (borrada o en la papelera)'];
                continue;
            }
            if ($existing) {
                $id = (int) $existing->ID;
            } elseif ($parent_id) {
                // Una versión anterior del motor la creó en el primer nivel: se cuelga del padre sin tocar su contenido.
                $loose = get_page_by_path($slug);
                if ($loose && $loose->post_status !== 'trash' && !$loose->post_parent && (int) $loose->ID !== $parent_id) {
                    $moved = wp_update_post(['ID' => (int) $loose->ID, 'post_parent' => $parent_id], true);
                    if (!is_wp_error($moved)) {
                        $id    = (int) $loose->ID;
                        $state = 'existente (ahora cuelga de ' . $parent_key . ')';
                    }
                }
            }
        }

        if (!$id) {
            $id = wp_insert_post([
                'post_type'   => 'page',
                'post_status' => 'publish',
                'post_title'  => (string) ($page['titulo'] ?? $slug),
                'post_name'   => $slug,
                'post_parent' => $parent_id,
            ], true);
            if (is_wp_error($id)) {
                $report[$key] = ['estado' => 'error: ' . $id->get_error_message()];
                continue;
            }
            $state = 'creada';
        }

        if ($front && !$front_ok) {
            update_option('page_on_front', $id);
            update_option('show_on_front', 'page');
        } elseif ($posts && !$posts_ok) {
            update_option('page_for_posts', $id);
        } elseif (!$front && !empty($page['plantilla'])) {
            $current = (string) get_post_meta($id, '_wp_page_template', true);
            if ($current === '' || $current === 'default') {
                update_post_meta($id, '_wp_page_template', (string) $page['plantilla']);
            }
        }

        {{PREFIX}}_acf_recordar(['paginas', (string) $key], (int) $id);
        $ids[$key]    = (int) $id;
        $report[$key] = ['id' => (int) $id, 'estado' => $state];
    }

    return ['ids' => $ids, 'report' => $report];
}

// ---------- 3. Cargas de contenido ----------

// Carga los campos de un destino: un ID de página o entrada, o 'option' para una página de opciones.
function {{PREFIX}}_acf_seed_fields(array $fields, $target, array $pages): array
{
    $report = [];

    foreach ($fields as $group => $values) {
        $marker = '_{{PREFIX}}_seed_' . $group;
        $done   = $target === 'option' ? get_option($marker) : get_post_meta((int) $target, $marker, true);
        if ($done) {
            $report[$group] = 'omitido (ya cargado)';
            continue;
        }

        update_field({{PREFIX}}_acf_key((string) $group), {{PREFIX}}_acf_resolve($values, $pages), $target);

        if ($target === 'option') {
            update_option($marker, 1, false);
        } else {
            update_post_meta((int) $target, $marker, 1);
        }
        $report[$group] = 'cargado';
    }

    return $report;
}

// Un archivo de inc/acf/seed/: los campos de una página ('page'), de las opciones ('option') o los elementos de
// ejemplo de un contenido ('items', con 'post_type' y 'terms').
function {{PREFIX}}_acf_seed(array $seed, array $pages): array
{
    $report = [];

    foreach ((array) ($seed['terms'] ?? []) as $taxonomy => $names) {
        foreach ((array) $names as $name) {
            {{PREFIX}}_acf_term((string) $name, (string) $taxonomy);
        }
    }

    if (!empty($seed['page'])) {
        $id = $pages[(string) $seed['page']] ?? 0;
        $report['pagina'] = $id
            ? {{PREFIX}}_acf_seed_fields((array) ($seed['fields'] ?? []), $id, $pages)
            : 'omitido (la página aún no existe)';
    } elseif (!empty($seed['option'])) {
        $report['opciones'] = {{PREFIX}}_acf_seed_fields((array) ($seed['fields'] ?? []), 'option', $pages);
    }

    $post_type = (string) ($seed['post_type'] ?? 'post');
    foreach ((array) ($seed['items'] ?? []) as $item) {
        $seed_id = (string) ($item['id'] ?? '');
        if ($seed_id === '') {
            continue;
        }

        // Un elemento que el motor ya creó una vez no se vuelve a crear, aunque esté en la papelera o borrado.
        $known = (int) {{PREFIX}}_acf_recordado(['elementos', $post_type, $seed_id]);
        if ($known && !{{PREFIX}}_acf_vivo($known)) {
            $report['items'][$seed_id] = ['estado' => 'omitido (borrado o en la papelera)'];
            continue;
        }

        // Sin registro (motor anterior a 1.14.1) se busca por su marca, también en la papelera.
        $found = $known ? [$known] : get_posts([
            'post_type'      => $post_type,
            'post_status'    => array_values(array_diff(get_post_stati(), ['auto-draft'])),
            'posts_per_page' => 1,
            'fields'         => 'ids',
            'meta_key'       => '_{{PREFIX}}_seed_id',
            'meta_value'     => $seed_id,
        ]);

        if ($found && !{{PREFIX}}_acf_vivo((int) $found[0])) {
            {{PREFIX}}_acf_recordar(['elementos', $post_type, $seed_id], (int) $found[0]);
            $report['items'][$seed_id] = ['estado' => 'omitido (borrado o en la papelera)'];
            continue;
        }

        if ($found) {
            $post_id = (int) $found[0];
            $state   = 'existente';
        } else {
            $args = [
                'post_type'    => $post_type,
                'post_status'  => 'publish',
                'post_title'   => (string) ($item['titulo'] ?? $seed_id),
                'post_excerpt' => (string) ($item['extracto'] ?? ''),
                'post_content' => (string) ($item['contenido'] ?? ''),
            ];
            if (!empty($item['fecha'])) {
                $args['post_date'] = (string) $item['fecha'];
            }
            $post_id = wp_insert_post($args, true);
            if (is_wp_error($post_id)) {
                $report['items'][$seed_id] = 'error: ' . $post_id->get_error_message();
                continue;
            }
            update_post_meta($post_id, '_{{PREFIX}}_seed_id', $seed_id);
            foreach ((array) ($item['terms'] ?? []) as $taxonomy => $names) {
                // Por ID: un término renombrado sigue siendo el mismo; uno borrado no se vuelve a crear.
                $term_ids = array_values(array_filter(array_map(
                    fn($name) => {{PREFIX}}_acf_term((string) $name, (string) $taxonomy),
                    (array) $names
                )));
                wp_set_object_terms($post_id, $term_ids, (string) $taxonomy);
            }
            $state = 'creado';
        }
        {{PREFIX}}_acf_recordar(['elementos', $post_type, $seed_id], (int) $post_id);

        $report['items'][$seed_id] = [
            'estado' => $state,
            'campos' => {{PREFIX}}_acf_seed_fields((array) ($item['fields'] ?? []), (int) $post_id, $pages),
        ];
    }

    return $report;
}

// ---------- 4. Menús ----------

function {{PREFIX}}_acf_menus(array $pages): array
{
    $report = [];

    foreach ((array) ({{PREFIX}}_acf_site()['menus'] ?? []) as $location => $menu) {
        $assigned = get_nav_menu_locations();
        if (!empty($assigned[$location]) && wp_get_nav_menu_object($assigned[$location])) {
            {{PREFIX}}_acf_recordar(['menus', (string) $location], (int) $assigned[$location]);
            $report[$location] = 'omitido (la ubicación ya tiene un menú)';
            continue;
        }
        // Una ubicación que el motor ya configuró una vez no se vuelve a tocar: si el cliente quitó el menú
        // o lo borró, es su decisión.
        if ({{PREFIX}}_acf_recordado(['menus', (string) $location]) !== null) {
            $report[$location] = 'omitido (ya se configuró antes; el cliente lo cambió)';
            continue;
        }

        $name     = (string) ($menu['nombre'] ?? $location);
        $existing = wp_get_nav_menu_object($name);
        if ($existing) {
            set_theme_mod('nav_menu_locations', array_merge($assigned, [$location => (int) $existing->term_id]));
            {{PREFIX}}_acf_recordar(['menus', (string) $location], (int) $existing->term_id);
            $report[$location] = 'asignado el menú existente';
            continue;
        }

        $menu_id = wp_create_nav_menu($name);
        if (is_wp_error($menu_id)) {
            $report[$location] = 'error: ' . $menu_id->get_error_message();
            continue;
        }

        $skipped = [];
        $add = function (array $items, int $parent) use (&$add, $menu_id, $pages, &$skipped) {
            foreach ($items as $item) {
                $args = [
                    'menu-item-title'     => (string) ($item['titulo'] ?? ''),
                    'menu-item-status'    => 'publish',
                    'menu-item-parent-id' => $parent,
                ];
                if (!empty($item['clases'])) {
                    $args['menu-item-classes'] = (string) $item['clases'];
                }

                if (!empty($item['pagina'])) {
                    $page_id = $pages[(string) $item['pagina']] ?? 0;
                    if (!$page_id) {
                        $skipped[] = (string) $item['pagina'];
                        continue;
                    }
                    $args += ['menu-item-type' => 'post_type', 'menu-item-object' => 'page', 'menu-item-object-id' => $page_id];
                } else {
                    $args += ['menu-item-type' => 'custom', 'menu-item-url' => (string) ($item['url'] ?? '#')];
                }

                $id = wp_update_nav_menu_item($menu_id, 0, $args);
                if (!is_wp_error($id) && !empty($item['hijos'])) {
                    $add((array) $item['hijos'], (int) $id);
                }
            }
        };
        $add((array) ($menu['items'] ?? []), 0);

        set_theme_mod('nav_menu_locations', array_merge($assigned, [$location => (int) $menu_id]));
        {{PREFIX}}_acf_recordar(['menus', (string) $location], (int) $menu_id);
        $report[$location] = ['menu' => (int) $menu_id, 'paginas_omitidas' => array_values(array_unique($skipped))];
    }

    return $report;
}

// ---------- 5. Logo ----------

function {{PREFIX}}_acf_logo(): string
{
    $file = (string) ({{PREFIX}}_acf_site()['logo'] ?? '');
    if ($file === '') {
        return 'sin logo configurado';
    }
    if (get_theme_mod('custom_logo')) {
        if ({{PREFIX}}_acf_recordado(['logo']) === null) {
            {{PREFIX}}_acf_recordar(['logo'], (int) get_theme_mod('custom_logo'));
        }
        return 'omitido (ya hay un logo)';
    }
    // Si el motor ya puso el logo una vez y el cliente lo quitó, no se vuelve a poner.
    if ({{PREFIX}}_acf_recordado(['logo']) !== null) {
        return 'omitido (ya se puso antes; el cliente lo quitó)';
    }

    $id = {{PREFIX}}_acf_attachment($file);
    if (!$id) {
        return 'no se pudo subir ' . $file . ' (si es SVG, WordPress no lo permite sin un plugin: súbelo a mano en Personalizar)';
    }

    set_theme_mod('custom_logo', $id);
    {{PREFIX}}_acf_recordar(['logo'], $id);
    return 'logo asignado';
}

// ---------- Todo junto ----------

function {{PREFIX}}_acf_run(): array
{
    $report = ['sync' => {{PREFIX}}_acf_sync()];
    if (isset($report['sync']['error']) || !function_exists('update_field')) {
        $report['error'] = 'ACF Pro no está activo: activa el plugin y vuelve a cargar.';
        return $report;
    }

    $pages            = {{PREFIX}}_acf_pages();
    $report['paginas'] = $pages['report'];

    // Primero las cargas con elementos de ejemplo ('items'): así un relationship ('_item') ya los encuentra.
    $seeds = [];
    foreach (glob(get_theme_file_path('inc/acf/seed/*.php')) ?: [] as $file) {
        $seed = require $file;
        if (is_array($seed)) {
            $seeds[basename($file)] = $seed;
        }
    }
    uksort($seeds, fn($a, $b) => [empty($seeds[$a]['items']), $a] <=> [empty($seeds[$b]['items']), $b]);

    $report['cargas'] = [];
    foreach ($seeds as $name => $seed) {
        $report['cargas'][$name] = {{PREFIX}}_acf_seed($seed, $pages['ids']);
    }

    $report['menus'] = {{PREFIX}}_acf_menus($pages['ids']);
    $report['logo']  = {{PREFIX}}_acf_logo();

    return $report;
}

add_action('after_switch_theme', '{{PREFIX}}_acf_run');

// ---------- Herramientas > Cargar contenido inicial ----------

function {{PREFIX}}_acf_admin_menu()
{
    add_management_page(
        __('Cargar contenido inicial', '{{SLUG}}'),
        __('Cargar contenido inicial', '{{SLUG}}'),
        'manage_options',
        '{{SLUG}}-carga',
        '{{PREFIX}}_acf_render_tool'
    );
}
add_action('admin_menu', '{{PREFIX}}_acf_admin_menu');

function {{PREFIX}}_acf_render_tool()
{
    if (!current_user_can('manage_options')) {
        return;
    }

    $report = null;
    if (isset($_POST['{{PREFIX}}_acf_run'])) {
        check_admin_referer('{{PREFIX}}_acf_run');
        $report = {{PREFIX}}_acf_run();
    }
    ?>
    <div class="wrap">
        <h1><?= esc_html__('Cargar contenido inicial', '{{SLUG}}') ?></h1>
        <p><?= esc_html__('Sincroniza los campos de ACF y carga el texto, las imágenes y los menús del diseño. Lo que ya se cargó o se editó no se vuelve a pisar, y lo que se borró o se quitó no se vuelve a crear.', '{{SLUG}}') ?></p>
        <form method="post">
            <?php wp_nonce_field('{{PREFIX}}_acf_run'); ?>
            <?php submit_button(__('Cargar contenido', '{{SLUG}}'), 'primary', '{{PREFIX}}_acf_run'); ?>
        </form>
        <?php if ($report !== null) : ?>
            <h2><?= esc_html__('Resultado', '{{SLUG}}') ?></h2>
            <pre><?= esc_html(wp_json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) ?></pre>
        <?php endif; ?>
    </div>
    <?php
}
