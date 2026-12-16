<?php
/*
 * Herramientas › SEO del tema (wp-seo {{ENGINE_VERSION}}). Solo administradores.
 *
 * Compara lo que propone inc/seo/config.php con lo que hay en el sitio y aplica solo lo marcado:
 * - Ajustes de Yoast (wpseo_titles y wpseo): plantillas de título y descripción de cada contenido, su archivo y cada
 *   taxonomía, noindex de las taxonomías sin listado, archivos de autor y fecha desactivados y llms.txt.
 * - Inventario aprobado (specs/seo/palabras-clave.md): frase clave objetivo, título y descripción de cada página
 *   (también la página de entradas) y de cada término de una taxonomía que se indexa.
 * Nunca pisa lo editado a mano: un valor solo viene marcado si es el predeterminado de Yoast, está vacío o es el
 * último que aplicó esta pantalla (se guarda en la opción {{PREFIX}}_seo_aplicado). Lo demás sale como "editado a
 * mano" y solo se reemplaza si se marca a propósito. Con Rank Math la pantalla solo muestra la lista para hacerlo a mano.
 */
defined('ABSPATH') || exit;

const {{PREFIX_UPPER}}_SEO_PAGINA = '{{SLUG}}-seo';

add_action('admin_menu', static function () {
    add_management_page(
        __('SEO del tema', '{{SLUG}}'),
        __('SEO del tema', '{{SLUG}}'),
        'manage_options',
        {{PREFIX_UPPER}}_SEO_PAGINA,
        '{{PREFIX}}_seo_pantalla'
    );
});
add_action('admin_post_{{PREFIX}}_seo_aplicar', '{{PREFIX}}_seo_aplicar');

// ¿La clave de Yoast aplica a algo que existe en este sitio?
function {{PREFIX}}_seo_clave_aplica(string $clave): bool
{
    if (preg_match('/^(?:title|metadesc|noindex)-ptarchive-(.+)$/', $clave, $m)) {
        $tipo = get_post_type_object($m[1]);
        return $tipo && $tipo->has_archive && is_post_type_viewable($tipo);
    }
    if (preg_match('/^(?:title|metadesc|noindex|display-metabox)-tax-(.+)$/', $clave, $m)) {
        return taxonomy_exists($m[1]) && is_taxonomy_viewable($m[1]);
    }
    if (preg_match('/^(?:title|metadesc|noindex)-(.+)$/', $clave, $m) && !in_array($m[1], ['author-wpseo', 'archive-wpseo'], true)) {
        return post_type_exists($m[1]);
    }
    return true;
}

function {{PREFIX}}_seo_igual($a, $b): bool
{
    if (is_bool($b)) {
        return (bool) $a === $b;
    }
    return (string) $a === (string) $b;
}

// Estado de un valor: igual, cambia (predeterminado, vacío o aplicado antes por esta pantalla) o editado (a mano).
function {{PREFIX}}_seo_estado($actual, $propuesto, $predeterminado, $aplicado_antes): string
{
    if ({{PREFIX}}_seo_igual($actual, $propuesto)) {
        return 'igual';
    }
    if ($actual === null || $actual === '' || {{PREFIX}}_seo_igual($actual, $predeterminado)
        || ($aplicado_antes !== null && {{PREFIX}}_seo_igual($actual, $aplicado_antes))) {
        return 'cambia';
    }
    return 'editado';
}

// Todo lo que la configuración propone, con su estado frente al sitio.
function {{PREFIX}}_seo_plan(): array
{
    $config = {{PREFIX}}_seo_config();
    $yoast = {{PREFIX}}_seo_plugin() === 'yoast' && class_exists('WPSEO_Options');
    $aplicado = (array) get_option('{{PREFIX}}_seo_aplicado', []);
    $items = [];
    $paginas = {{PREFIX}}_seo_plan_paginas($config, $yoast, $aplicado);
    $propios = array_column($paginas, 'id');

    foreach ((array) ($config['yoast'] ?? []) as $grupo => $valores) {
        foreach ((array) $valores as $clave => $propuesto) {
            $clave = (string) $clave;
            $id = 'opcion:' . $grupo . ':' . $clave;
            if (in_array($id, $propios, true)) {
                continue; // el inventario trae el título o la descripción de ese archivo
            }
            $item = [
                'id' => $id,
                'seccion' => __('Ajustes de Yoast', '{{SLUG}}'),
                'nombre' => $clave,
                'propuesto' => $propuesto,
                'actual' => null,
                'estado' => 'manual',
                'destino' => ['tipo' => 'opcion', 'clave' => $clave],
            ];
            if (!{{PREFIX}}_seo_clave_aplica($clave)) {
                $item['estado'] = 'no aplica';
            } elseif ($yoast) {
                $item['actual'] = WPSEO_Options::get($clave, null);
                $item['estado'] = {{PREFIX}}_seo_estado($item['actual'], $propuesto, WPSEO_Options::get_default((string) $grupo, $clave), $aplicado[$id] ?? null);
            }
            $items[] = $item;
        }
    }
    return array_merge($items, $paginas);
}

// Las filas aprobadas del inventario, con su estado frente al sitio.
function {{PREFIX}}_seo_plan_paginas(array $config, bool $yoast, array $aplicado): array
{
    $items = [];
    foreach ((array) ($config['inventario'] ?? []) as $fila) {
        foreach ({{PREFIX}}_seo_destinos_url((string) ($fila['url'] ?? ''), $config) as $destino) {
            $valor = (string) ($fila[$destino['campo']] ?? '');
            if ($valor === '') {
                continue;
            }
            $id = [
                'meta' => 'meta:' . ($destino['post'] ?? '') . ':' . ($destino['clave'] ?? ''),
                'opcion' => 'opcion:wpseo_titles:' . ($destino['clave'] ?? ''),
                'termino' => 'termino:' . ($destino['taxonomia'] ?? '') . ':' . ($destino['termino'] ?? '') . ':' . ($destino['clave'] ?? ''),
            ][$destino['tipo']] ?? 'ninguno:' . sanitize_title((string) ($fila['url'] ?? ''));
            $item = [
                'id' => $id,
                'seccion' => __('Páginas (palabras-clave.md)', '{{SLUG}}'),
                'nombre' => $fila['url'] . ' · ' . $destino['etiqueta'],
                'propuesto' => $valor,
                'actual' => null,
                'estado' => 'manual',
                'destino' => $destino,
            ];
            if ($destino['tipo'] === 'ninguno') {
                $item['estado'] = 'no aplica';
            } elseif ($yoast && $destino['tipo'] === 'meta') {
                $item['actual'] = (string) get_post_meta((int) $destino['post'], $destino['clave'], true);
                $item['estado'] = {{PREFIX}}_seo_estado($item['actual'], $valor, '', $aplicado[$id] ?? null);
            } elseif ($yoast && $destino['tipo'] === 'termino') {
                $item['actual'] = class_exists('WPSEO_Taxonomy_Meta')
                    ? (string) (WPSEO_Taxonomy_Meta::get_term_meta((int) $destino['termino'], (string) $destino['taxonomia'], (string) $destino['clave']) ?: '')
                    : '';
                $item['estado'] = {{PREFIX}}_seo_estado($item['actual'], $valor, '', $aplicado[$id] ?? null);
            } elseif ($yoast) {
                $item['actual'] = WPSEO_Options::get($destino['clave'], null);
                $item['estado'] = {{PREFIX}}_seo_estado($item['actual'], $valor, WPSEO_Options::get_default('wpseo_titles', $destino['clave']), $aplicado[$id] ?? null);
            }
            $items[] = $item;
        }
    }
    return $items;
}

// ¿El enlace de WordPress apunta a esta ruta? (sin importar la barra final)
function {{PREFIX}}_seo_misma_ruta($enlace, string $ruta): bool
{
    return is_string($enlace) && $enlace !== ''
        && untrailingslashit((string) wp_parse_url($enlace, PHP_URL_PATH)) === untrailingslashit($ruta);
}

// Dónde se guarda cada dato de una fila del inventario: la meta del post (página, entrada, contenido, también la
// página de entradas), la plantilla del archivo de un tipo de contenido en Yoast o la meta de Yoast de un término.
function {{PREFIX}}_seo_destinos_url(string $url, array $config = []): array
{
    $ruta = '/' . ltrim((string) (wp_parse_url($url, PHP_URL_PATH) ?: '/'), '/');
    $post = $ruta === '/' ? (int) get_option('page_on_front') : 0;
    // url_to_postid() devuelve 0 para la página de entradas (Ajustes › Lectura), así que se mira antes.
    $blog = (int) get_option('page_for_posts');
    if (!$post && $blog && {{PREFIX}}_seo_misma_ruta(get_permalink($blog), $ruta)) {
        $post = $blog;
    }
    if (!$post && $ruta !== '/') {
        $post = url_to_postid(home_url($ruta));
    }
    if ($post) {
        return [
            ['tipo' => 'meta', 'post' => $post, 'clave' => '_yoast_wpseo_focuskw', 'campo' => 'frase', 'etiqueta' => __('frase clave', '{{SLUG}}')],
            ['tipo' => 'meta', 'post' => $post, 'clave' => '_yoast_wpseo_title', 'campo' => 'titulo', 'etiqueta' => __('título', '{{SLUG}}')],
            ['tipo' => 'meta', 'post' => $post, 'clave' => '_yoast_wpseo_metadesc', 'campo' => 'descripcion', 'etiqueta' => __('descripción', '{{SLUG}}')],
        ];
    }
    foreach (get_post_types(['has_archive' => true]) as $tipo) {
        $archivo = get_post_type_archive_link($tipo);
        if ($archivo && untrailingslashit((string) wp_parse_url($archivo, PHP_URL_PATH)) === untrailingslashit($ruta)) {
            return [
                ['tipo' => 'opcion', 'clave' => 'title-ptarchive-' . $tipo, 'campo' => 'titulo', 'etiqueta' => __('título del archivo', '{{SLUG}}')],
                ['tipo' => 'opcion', 'clave' => 'metadesc-ptarchive-' . $tipo, 'campo' => 'descripcion', 'etiqueta' => __('descripción del archivo', '{{SLUG}}')],
            ];
        }
    }
    $termino = {{PREFIX}}_seo_termino_de_ruta($ruta);
    if ($termino) {
        $tax = $termino->taxonomy;
        $noindex = $config['yoast']['wpseo_titles']['noindex-tax-' . $tax]
            ?? (class_exists('WPSEO_Options') ? WPSEO_Options::get('noindex-tax-' . $tax, false) : false);
        if ($noindex || !is_taxonomy_viewable($tax)) {
            return [['tipo' => 'ninguno', 'campo' => 'frase', 'etiqueta' => sprintf(__('la taxonomía %s no se indexa (noindex)', '{{SLUG}}'), $tax)]];
        }
        $base = ['tipo' => 'termino', 'termino' => (int) $termino->term_id, 'taxonomia' => $tax];
        return [
            $base + ['clave' => 'focuskw', 'campo' => 'frase', 'etiqueta' => __('frase clave del término', '{{SLUG}}')],
            $base + ['clave' => 'title', 'campo' => 'titulo', 'etiqueta' => __('título del término', '{{SLUG}}')],
            $base + ['clave' => 'desc', 'campo' => 'descripcion', 'etiqueta' => __('descripción del término', '{{SLUG}}')],
        ];
    }
    return [['tipo' => 'ninguno', 'campo' => 'frase', 'etiqueta' => __('no encontré la página ni el término', '{{SLUG}}')]];
}

// El término cuyo enlace es esta ruta: se busca el último tramo como slug en cada taxonomía pública y se compara
// el enlace completo (así un término hijo o una base de taxonomía cambiada también se reconocen).
function {{PREFIX}}_seo_termino_de_ruta(string $ruta)
{
    $tramos = array_values(array_filter(explode('/', trim($ruta, '/')), 'strlen'));
    if (!$tramos) {
        return null;
    }
    $slug = sanitize_title(urldecode((string) end($tramos)));
    foreach (get_taxonomies(['public' => true], 'names') as $tax) {
        $termino = get_term_by('slug', $slug, $tax);
        if ($termino && !is_wp_error($termino) && {{PREFIX}}_seo_misma_ruta(get_term_link($termino), $ruta)) {
            return $termino;
        }
    }
    return null;
}

function {{PREFIX}}_seo_mostrar($valor): string
{
    if ($valor === null) {
        return '—';
    }
    if (is_bool($valor)) {
        return $valor ? __('sí', '{{SLUG}}') : __('no', '{{SLUG}}');
    }
    return (string) $valor;
}

function {{PREFIX}}_seo_pantalla(): void
{
    if (!current_user_can('manage_options')) {
        return;
    }
    $config = {{PREFIX}}_seo_config();
    $plugin = {{PREFIX}}_seo_plugin();
    $estados = [
        'cambia' => __('Se aplica', '{{SLUG}}'),
        'editado' => __('Editado a mano: no se toca salvo que lo marques', '{{SLUG}}'),
        'igual' => __('Ya está', '{{SLUG}}'),
        'no aplica' => __('No aplica en este sitio', '{{SLUG}}'),
        'manual' => __('Hazlo a mano en el plugin', '{{SLUG}}'),
    ];
    echo '<div class="wrap"><h1>' . esc_html__('SEO del tema', '{{SLUG}}') . '</h1>';

    if (isset($_GET['aplicados'])) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- solo muestra un número.
        $total = absint(wp_unslash($_GET['aplicados'])); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
        echo '<div class="notice notice-success"><p>' . esc_html(sprintf(_n('Se aplicó %d cambio.', 'Se aplicaron %d cambios.', $total, '{{SLUG}}'), $total)) . '</p></div>';
    }
    if (!$config) {
        echo '<div class="notice notice-error"><p>' . esc_html__('Falta inc/seo/config.php: genera la configuración con wp-seo (generate.mjs).', '{{SLUG}}') . '</p></div></div>';
        return;
    }
    if ($plugin === '') {
        echo '<div class="notice notice-warning"><p>' . esc_html__('No hay un plugin de SEO activo (Yoast SEO o Rank Math).', '{{SLUG}}') . '</p></div>';
    } elseif ($plugin === 'rankmath') {
        echo '<div class="notice notice-info"><p>' . esc_html__('Rank Math está activo: esta pantalla no cambia sus ajustes. Úsala como lista para hacerlo a mano en Rank Math › Títulos y meta.', '{{SLUG}}') . '</p></div>';
    }

    {{PREFIX}}_seo_pantalla_negocio((array) ($config['negocio'] ?? []));

    $items = {{PREFIX}}_seo_plan();
    echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
    echo '<input type="hidden" name="action" value="{{PREFIX}}_seo_aplicar">';
    wp_nonce_field('{{PREFIX}}_seo_aplicar');
    $seccion = null;
    foreach ($items as $item) {
        if ($item['seccion'] !== $seccion) {
            if ($seccion !== null) {
                echo '</tbody></table>';
            }
            $seccion = $item['seccion'];
            echo '<h2>' . esc_html($seccion) . '</h2><table class="widefat striped"><thead><tr><th></th><th>'
                . esc_html__('Ajuste', '{{SLUG}}') . '</th><th>' . esc_html__('Actual', '{{SLUG}}') . '</th><th>'
                . esc_html__('Propuesto', '{{SLUG}}') . '</th><th>' . esc_html__('Estado', '{{SLUG}}') . '</th></tr></thead><tbody>';
        }
        $marcable = in_array($item['estado'], ['cambia', 'editado'], true);
        echo '<tr><td>';
        if ($marcable) {
            echo '<input type="checkbox" name="items[]" value="' . esc_attr($item['id']) . '"' . checked($item['estado'], 'cambia', false)
                . ' aria-label="' . esc_attr($item['nombre']) . '">';
        }
        echo '</td><td><code>' . esc_html($item['nombre']) . '</code></td><td>' . esc_html({{PREFIX}}_seo_mostrar($item['actual']))
            . '</td><td>' . esc_html({{PREFIX}}_seo_mostrar($item['propuesto'])) . '</td><td>' . esc_html($estados[$item['estado']] ?? $item['estado']) . '</td></tr>';
    }
    if ($seccion !== null) {
        echo '</tbody></table>';
    }
    if ($plugin === 'yoast') {
        submit_button(__('Aplicar lo marcado', '{{SLUG}}'));
    }
    echo '</form></div>';
}

// Datos del negocio que usa el schema: qué hay y qué falta en las opciones del sitio.
function {{PREFIX}}_seo_pantalla_negocio(array $negocio): void
{
    if (!$negocio || !function_exists('get_field')) {
        return;
    }
    $datos = (array) (get_field((string) ($negocio['grupo'] ?? ''), 'option') ?: []);
    echo '<h2>' . esc_html__('Datos del negocio (schema)', '{{SLUG}}') . '</h2>';
    echo '<p>' . esc_html(sprintf(__('Tipo: %s. Se leen de las opciones del sitio; lo vacío no se publica.', '{{SLUG}}'), implode(', ', (array) ($negocio['tipos'] ?? [])))) . '</p>';
    echo '<table class="widefat striped"><tbody>';
    foreach ((array) ($negocio['campos'] ?? []) as $prop => $campo) {
        $valor = $datos[$campo] ?? '';
        $lleno = is_array($valor) ? $valor !== [] : trim((string) $valor) !== '';
        echo '<tr><td><code>' . esc_html((string) $prop) . '</code></td><td><code>' . esc_html((string) $campo) . '</code></td><td>'
            . esc_html($lleno ? __('con dato', '{{SLUG}}') : __('vacío', '{{SLUG}}')) . '</td></tr>';
    }
    echo '</tbody></table>';
}

function {{PREFIX}}_seo_aplicar(): void
{
    if (!current_user_can('manage_options')) {
        wp_die(esc_html__('No tienes permiso para esto.', '{{SLUG}}'), 403);
    }
    check_admin_referer('{{PREFIX}}_seo_aplicar');
    $marcados = array_map('sanitize_text_field', (array) wp_unslash($_POST['items'] ?? []));
    $total = {{PREFIX}}_seo_aplicar_marcados($marcados);
    wp_safe_redirect(add_query_arg(['page' => {{PREFIX_UPPER}}_SEO_PAGINA, 'aplicados' => $total], admin_url('tools.php')));
    exit;
}

// Aplica las filas marcadas que se pueden aplicar. Devuelve cuántas.
function {{PREFIX}}_seo_aplicar_marcados(array $marcados): int
{
    if ({{PREFIX}}_seo_plugin() !== 'yoast' || !class_exists('WPSEO_Options')) {
        return 0;
    }
    $aplicado = (array) get_option('{{PREFIX}}_seo_aplicado', []);
    $total = 0;
    $terminos = []; // "taxonomía:id" => datos de Yoast a guardar juntos
    foreach ({{PREFIX}}_seo_plan() as $item) {
        if (!in_array($item['id'], $marcados, true) || !in_array($item['estado'], ['cambia', 'editado'], true)) {
            continue;
        }
        $destino = $item['destino'];
        if ($destino['tipo'] === 'meta') {
            // Yoast actualiza su índice solo al cambiar un meta _yoast_wpseo_*.
            update_post_meta((int) $destino['post'], $destino['clave'], wp_slash((string) $item['propuesto']));
        } elseif ($destino['tipo'] === 'termino') {
            if (!class_exists('WPSEO_Taxonomy_Meta')) {
                continue;
            }
            $llave = $destino['taxonomia'] . ':' . $destino['termino'];
            $terminos[$llave] ??= ['taxonomia' => (string) $destino['taxonomia'], 'termino' => (int) $destino['termino'], 'valores' => []];
            $terminos[$llave]['valores']['wpseo_' . $destino['clave']] = (string) $item['propuesto'];
        } else {
            WPSEO_Options::set((string) $destino['clave'], $item['propuesto']);
        }
        $aplicado[$item['id']] = $item['propuesto'];
        $total++;
    }
    // Yoast rearma la ficha entera del término en cada guardado con solo lo que recibe: título, descripción, frase
    // clave, canónica y redes que no vengan quedan vacíos (validate_term_meta_data no los conserva). Por eso se
    // guarda una sola vez por término, con todo lo que ya tiene más lo marcado, como hace el editor del término.
    foreach ($terminos as $t) {
        $actual = WPSEO_Taxonomy_Meta::get_term_meta($t['termino'], $t['taxonomia']);
        WPSEO_Taxonomy_Meta::set_values($t['termino'], $t['taxonomia'], array_merge(is_array($actual) ? $actual : [], $t['valores']));
        {{PREFIX}}_seo_reindexar_termino($t['termino']);
    }
    update_option('{{PREFIX}}_seo_aplicado', $aplicado, false);
    return $total;
}

// La meta de Yoast de un término vive en una opción y no pasa por la edición del término: se le pide a Yoast que
// rehaga su índice de ese término para que la página muestre lo nuevo. Si Yoast cambia la clase, no pasa nada.
function {{PREFIX}}_seo_reindexar_termino(int $termino): void
{
    $vigia = 'Yoast\WP\SEO\Integrations\Watchers\Indexable_Term_Watcher';
    if (!function_exists('YoastSEO') || !class_exists($vigia)) {
        return;
    }
    try {
        $instancia = YoastSEO()->classes->get($vigia);
        if (is_object($instancia) && method_exists($instancia, 'build_indexable')) {
            $instancia->build_indexable($termino);
        }
    } catch (\Throwable $e) {
        return;
    }
}
