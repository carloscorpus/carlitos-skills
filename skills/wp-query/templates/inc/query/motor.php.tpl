<?php
defined('ABSPATH') || exit;

/*
 * Listados, filtros combinados, orden, conteos y paginación (skill wp-query).
 * Versión del motor: {{ENGINE_VERSION}}
 *
 * Genérico: no se edita por proyecto. Lo propio de cada listado vive en inc/query/<contenido>.php (lo genera
 * wp-query desde los specs). El motor:
 *   - trabaja sobre la consulta principal (pre_get_posts) del archivo del contenido, sus taxonomías y, para
 *     el blog, la página de entradas: nunca query_posts ni una segunda consulta que la reemplace;
 *   - acepta solo los filtros definidos y solo valores conocidos (lista blanca);
 *   - combina filtros distintos con Y; dentro de un filtro con varios valores, O o Y según el spec;
 *   - cuenta resultados por opción (fijo o dinámico) con caché que se invalida al editar contenido;
 *   - entrega datos a la vista ({{PREFIX}}_query_filters, _active, _total, _pagination, _related): el HTML
 *     es del diseño;
 *   - marca noindex las páginas filtradas y apunta su canonical a la página sin filtros;
 *   - responde el pedido parcial del JS (parámetro reservado _wpq) con un JSON que ninguna caché guarda; el
 *     parámetro no es un filtro y no aparece en ninguna URL que el motor entregue;
 *   - en una tienda de WooCommerce (def `woo`) se engancha a la consulta que WooCommerce ya armó: suma el precio
 *     contra su tabla wc_product_meta_lookup y el orden con get_catalog_ordering_args, y cuenta solo lo visible.
 */

// ---------- Definiciones ----------

function {{PREFIX}}_query_defs(): array
{
    static $defs = null;
    if ($defs === null) {
        $defs = [];
        foreach (glob(get_theme_file_path('inc/query/*.php')) ?: [] as $file) {
            if (basename($file) === 'motor.php') {
                continue;
            }
            $def = require $file;
            if (is_array($def) && !empty($def['contenido'])) {
                $defs[(string) $def['contenido']] = $def;
            }
        }
    }
    return $defs;
}

function {{PREFIX}}_query_def(string $contenido): ?array
{
    return {{PREFIX}}_query_defs()[$contenido] ?? null;
}

// La definición que aplica a una consulta: el archivo del contenido, el de una de sus taxonomías o, para
// `post`, la página de entradas. null fuera de un listado.
function {{PREFIX}}_query_def_for(WP_Query $query): ?array
{
    foreach ({{PREFIX}}_query_defs() as $def) {
        $taxonomias = (array) ($def['taxonomias'] ?? []);
        if ($def['post_type'] === 'post') {
            if ($query->is_home()
                || ($query->is_category() && in_array('category', $taxonomias, true))
                || ($query->is_tag() && in_array('post_tag', $taxonomias, true))) {
                return $def;
            }
        } elseif ($query->is_post_type_archive($def['post_type'])) {
            return $def;
        }
        $custom = array_values(array_diff($taxonomias, ['category', 'post_tag']));
        if ($custom && $query->is_tax($custom)) {
            return $def;
        }
    }
    return null;
}

// La definición del listado que se está viendo (consulta principal).
function {{PREFIX}}_query_current(): ?array
{
    global $wp_query;
    return $wp_query instanceof WP_Query ? {{PREFIX}}_query_def_for($wp_query) : null;
}

// ---------- Leer el pedido (lista blanca) ----------

// Un valor de la URL a lista: `a[]=x&a[]=y` o `a=x,y`. Texto limpio, sin vacíos ni repetidos.
function {{PREFIX}}_query_list($raw): array
{
    $items = is_array($raw) ? $raw : explode(',', (string) $raw);
    $out = [];
    foreach ($items as $item) {
        if (!is_scalar($item)) {
            continue;
        }
        $item = trim(sanitize_text_field(wp_unslash((string) $item)));
        if ($item !== '' && !in_array($item, $out, true)) {
            $out[] = $item;
        }
    }
    return array_slice($out, 0, 50);
}

function {{PREFIX}}_query_number($raw): ?float
{
    if (!is_scalar($raw)) {
        return null;
    }
    $raw = trim((string) $raw);
    return $raw !== '' && is_numeric($raw) ? (float) $raw : null;
}

function {{PREFIX}}_query_date($raw): ?string
{
    if (!is_scalar($raw) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', (string) $raw, $m)) {
        return null;
    }
    return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? $m[0] : null;
}

/*
 * Valores activos de un listado a partir de $get (normalmente $_GET). Solo pasa lo que el spec define:
 *   taxonomia  slugs de términos que existen               ['sillas', 'mesas']
 *   opciones   claves de las opciones del campo ACF         ['madera']
 *   rango      números, limitados al mínimo y máximo reales ['min' => 100.0, 'max' => 300.0]
 *   fecha      año, año-mes o desde/hasta                   ['anio' => 2024, 'mes' => 5] | ['desde' => '2024-01-01', 'hasta' => null]
 *   busqueda   texto de hasta 100 caracteres
 *   orden      una clave de sus opciones
 * $term_ok($taxonomia, $slug) y $bounds($nombre, $filtro) se pueden reemplazar (pruebas).
 */
function {{PREFIX}}_query_request(array $def, array $get, ?callable $term_ok = null, ?callable $bounds = null): array
{
    $term_ok = $term_ok ?? static function ($taxonomy, $slug) {
        return (bool) get_term_by('slug', $slug, $taxonomy);
    };
    $activos = [];

    foreach ((array) ($def['filtros'] ?? []) as $name => $filtro) {
        $name = (string) $name;
        switch ($filtro['tipo']) {
            case 'taxonomia':
            case 'opciones':
                $values = {{PREFIX}}_query_list($get[$name] ?? []);
                if ($filtro['tipo'] === 'taxonomia') {
                    $values = array_values(array_filter($values, static function ($slug) use ($term_ok, $filtro) {
                        return $term_ok($filtro['fuente'], $slug);
                    }));
                } else {
                    $keys = array_map('strval', array_keys((array) $filtro['opciones']));
                    $values = array_values(array_intersect($values, $keys));
                }
                if (($filtro['varios'] ?? 'no') === 'no') {
                    $values = array_slice($values, 0, 1);
                }
                if ($values) {
                    $activos[$name] = $values;
                }
                break;

            case 'rango':
                $min = {{PREFIX}}_query_number($get[$name . '_min'] ?? null);
                $max = {{PREFIX}}_query_number($get[$name . '_max'] ?? null);
                if ($min === null && $max === null && isset($get[$name]) && is_scalar($get[$name])
                    && preg_match('/^\s*([\d.]*)\s*-\s*([\d.]*)\s*$/', (string) $get[$name], $m)) {
                    $min = {{PREFIX}}_query_number($m[1]);
                    $max = {{PREFIX}}_query_number($m[2]);
                }
                if ($min !== null && $max !== null && $min > $max) {
                    [$min, $max] = [$max, $min];
                }
                $limits = $bounds ? $bounds($name, $filtro) : null;
                if ($limits && $limits['min'] !== null && $limits['max'] !== null) {
                    // Un extremo igual al límite real no filtra nada: se descarta para no marcar la página como filtrada.
                    $min = $min === null || $min <= $limits['min'] ? null : min($min, $limits['max']);
                    $max = $max === null || $max >= $limits['max'] ? null : max($max, $limits['min']);
                }
                if ($min !== null || $max !== null) {
                    $activos[$name] = ['min' => $min, 'max' => $max];
                }
                break;

            case 'fecha':
                $raw = isset($get[$name]) && is_scalar($get[$name]) ? trim((string) $get[$name]) : '';
                if (preg_match('/^(\d{4})(?:-(\d{2}))?$/', $raw, $m) && (int) $m[1] >= 1900 && (int) $m[1] <= 2100
                    && (!isset($m[2]) || ((int) $m[2] >= 1 && (int) $m[2] <= 12))) {
                    $activos[$name] = ['anio' => (int) $m[1], 'mes' => isset($m[2]) ? (int) $m[2] : null];
                    break;
                }
                $desde = {{PREFIX}}_query_date($get[$name . '_desde'] ?? null);
                $hasta = {{PREFIX}}_query_date($get[$name . '_hasta'] ?? null);
                if ($desde && $hasta && $desde > $hasta) {
                    [$desde, $hasta] = [$hasta, $desde];
                }
                if ($desde || $hasta) {
                    $activos[$name] = ['desde' => $desde, 'hasta' => $hasta];
                }
                break;

            case 'busqueda':
                $text = isset($get[$name]) && is_scalar($get[$name]) ? trim(sanitize_text_field(wp_unslash((string) $get[$name]))) : '';
                $text = function_exists('mb_substr') ? mb_substr($text, 0, 100) : substr($text, 0, 100);
                if ($text !== '') {
                    $activos[$name] = $text;
                }
                break;

            case 'orden':
                $key = isset($get[$name]) && is_scalar($get[$name]) ? (string) $get[$name] : '';
                if ($key !== '' && isset($filtro['opciones'][$key])) {
                    $activos[$name] = $key;
                }
                break;
        }
    }

    // Relevancia solo tiene sentido con una búsqueda.
    foreach ((array) ($def['filtros'] ?? []) as $name => $filtro) {
        if ($filtro['tipo'] === 'orden' && isset($activos[$name])
            && ($filtro['opciones'][$activos[$name]]['orderby'] ?? '') === 'relevance'
            && !{{PREFIX}}_query_search($def, $activos)) {
            unset($activos[$name]);
        }
    }
    return $activos;
}

// Texto buscado entre los activos, o ''.
function {{PREFIX}}_query_search(array $def, array $activos): string
{
    foreach ((array) ($def['filtros'] ?? []) as $name => $filtro) {
        if ($filtro['tipo'] === 'busqueda' && isset($activos[$name])) {
            return (string) $activos[$name];
        }
    }
    return '';
}

// Valores activos del listado que se está viendo (de $_GET, una vez por petición).
function {{PREFIX}}_query_active_values(?array $def = null): array
{
    static $cache = [];
    $def = $def ?? {{PREFIX}}_query_current();
    if (!$def) {
        return [];
    }
    $key = (string) $def['contenido'];
    if (!isset($cache[$key])) {
        $cache[$key] = {{PREFIX}}_query_request($def, $_GET, null, static function ($name, $filtro) use ($def) {
            return {{PREFIX}}_query_bounds($def, (string) $name);
        });
    }
    return $cache[$key];
}

// ---------- Armar la consulta ----------

/*
 * Argumentos de WP_Query para los valores activos. Entre filtros: Y. $except deja fuera un filtro (los
 * conteos dinámicos cuentan cada filtro con los demás activos). No toca post_type ni la paginación.
 */
function {{PREFIX}}_query_args(array $def, array $activos, ?string $except = null): array
{
    $tax = [];
    $meta = [];
    $date = [];
    $args = [];

    foreach ((array) ($def['filtros'] ?? []) as $name => $filtro) {
        $name = (string) $name;
        if ($name === $except || !isset($activos[$name])) {
            continue;
        }
        $value = $activos[$name];
        $and = ($filtro['varios'] ?? 'no') === 'y';

        switch ($filtro['tipo']) {
            case 'taxonomia':
                $tax[] = [
                    'taxonomy' => $filtro['fuente'],
                    'field'    => 'slug',
                    'terms'    => array_values($value),
                    'operator' => $and ? 'AND' : 'IN',
                ];
                break;

            case 'opciones':
                $key = $filtro['fuente'];
                if (($filtro['acf'] ?? '') === 'true_false') {
                    $meta[] = ['key' => $key, 'value' => '1', 'compare' => '='];
                } elseif (($filtro['acf'] ?? '') === 'checkbox') {
                    // ACF guarda el checkbox como arreglo serializado: a:2:{i:0;s:6:"madera";...}
                    $clauses = ['relation' => $and ? 'AND' : 'OR'];
                    foreach ($value as $item) {
                        $clauses[] = ['key' => $key, 'value' => '"' . $item . '"', 'compare' => 'LIKE'];
                    }
                    $meta[] = $clauses;
                } elseif ($and && count($value) > 1) {
                    // Un select de un solo valor no puede tener dos a la vez: no hay resultados.
                    $meta[] = ['key' => $key, 'value' => array_values($value), 'compare' => 'IN'];
                    $args['post__in'] = [0];
                } else {
                    $meta[] = count($value) > 1
                        ? ['key' => $key, 'value' => array_values($value), 'compare' => 'IN']
                        : ['key' => $key, 'value' => $value[0], 'compare' => '='];
                }
                break;

            case 'rango':
                if (!empty($def['woo']) && $filtro['fuente'] === 'precio') {
                    // El precio de WooCommerce vive en su tabla de búsqueda (wc_product_meta_lookup), no en un campo:
                    // lo aplica el filtro posts_clauses de más abajo.
                    $args['{{PREFIX}}_precio'] = ['min' => $value['min'], 'max' => $value['max']];
                    break;
                }
                $key = $filtro['fuente'];
                if ($value['min'] !== null && $value['max'] !== null) {
                    $meta[] = ['key' => $key, 'value' => [$value['min'], $value['max']], 'compare' => 'BETWEEN', 'type' => 'DECIMAL(20,4)'];
                } elseif ($value['min'] !== null) {
                    $meta[] = ['key' => $key, 'value' => $value['min'], 'compare' => '>=', 'type' => 'DECIMAL(20,4)'];
                } else {
                    $meta[] = ['key' => $key, 'value' => $value['max'], 'compare' => '<=', 'type' => 'DECIMAL(20,4)'];
                }
                break;

            case 'fecha':
                [$desde, $hasta] = {{PREFIX}}_query_date_span($value);
                if ($filtro['fuente'] === 'post_date') {
                    $clause = ['inclusive' => true];
                    if ($desde) {
                        $clause['after'] = $desde;
                    }
                    if ($hasta) {
                        $clause['before'] = $hasta . ' 23:59:59';
                    }
                    $date[] = $clause;
                } elseif (($filtro['acf'] ?? '') === 'date_time_picker') {
                    // ACF guarda la fecha y hora como Y-m-d H:i:s.
                    if ($desde) {
                        $meta[] = ['key' => $filtro['fuente'], 'value' => $desde . ' 00:00:00', 'compare' => '>=', 'type' => 'DATETIME'];
                    }
                    if ($hasta) {
                        $meta[] = ['key' => $filtro['fuente'], 'value' => $hasta . ' 23:59:59', 'compare' => '<=', 'type' => 'DATETIME'];
                    }
                } else {
                    // ACF guarda la fecha como Ymd.
                    if ($desde) {
                        $meta[] = ['key' => $filtro['fuente'], 'value' => str_replace('-', '', $desde), 'compare' => '>=', 'type' => 'NUMERIC'];
                    }
                    if ($hasta) {
                        $meta[] = ['key' => $filtro['fuente'], 'value' => str_replace('-', '', $hasta), 'compare' => '<=', 'type' => 'NUMERIC'];
                    }
                }
                break;

            case 'busqueda':
                $args['s'] = $value;
                break;
        }
    }

    // Orden: el elegido o el primero del spec.
    foreach ((array) ($def['filtros'] ?? []) as $name => $filtro) {
        if ($filtro['tipo'] !== 'orden' || (string) $name === $except) {
            continue;
        }
        $key = $activos[$name] ?? null;
        if ($key === null) {
            // Por defecto, el primero que no sea relevancia (o relevancia si hay búsqueda).
            foreach ((array) $filtro['opciones'] as $option => $spec) {
                if ($spec['orderby'] !== 'relevance' || isset($args['s'])) {
                    $key = $option;
                    break;
                }
            }
        }
        $orden = $key !== null ? ($filtro['opciones'][$key] ?? null) : null;
        if (!$orden) {
            break;
        }
        if (!empty($orden['woo'])) {
            // Precio, popularidad y valoración los ordena WooCommerce (get_catalog_ordering_args, en pre_get_posts).
            $args['{{PREFIX}}_orden_woo'] = ['orderby' => $orden['orderby'], 'order' => $orden['order']];
            break;
        }
        if (!empty($orden['campo'])) {
            // Los elementos sin el campo no desaparecen: van al final.
            $meta['orden_campo'] = [
                'relation'    => 'OR',
                'orden_valor' => ['key' => $orden['campo'], 'compare' => 'EXISTS', 'type' => $orden['orderby'] === 'meta_value_num' ? 'DECIMAL(20,4)' : 'CHAR'],
                ['key' => $orden['campo'], 'compare' => 'NOT EXISTS'],
            ];
            $args['orderby'] = ['orden_valor' => $orden['order'], 'date' => 'DESC'];
        } else {
            $args['orderby'] = $orden['orderby'] === 'date' ? ['date' => $orden['order']] : [$orden['orderby'] => $orden['order'], 'date' => 'DESC'];
        }
        break;
    }

    if ($tax) {
        $args['tax_query'] = array_merge(['relation' => 'AND'], $tax);
    }
    if ($meta) {
        $args['meta_query'] = array_merge(['relation' => 'AND'], $meta);
    }
    if ($date) {
        $args['date_query'] = $date;
    }
    return $args;
}

// [desde, hasta] (Y-m-d o null) de un valor de fecha activo.
function {{PREFIX}}_query_date_span(array $value): array
{
    if (isset($value['anio'])) {
        $anio = (int) $value['anio'];
        if (!empty($value['mes'])) {
            $mes = (int) $value['mes'];
            $ultimo = (int) gmdate('t', gmmktime(0, 0, 0, $mes, 1, $anio));
            return [sprintf('%04d-%02d-01', $anio, $mes), sprintf('%04d-%02d-%02d', $anio, $mes, $ultimo)];
        }
        return [sprintf('%04d-01-01', $anio), sprintf('%04d-12-31', $anio)];
    }
    return [$value['desde'] ?? null, $value['hasta'] ?? null];
}

// Une dos grupos de cláusulas (tax_query o meta_query) con Y, sin perder los que ya traía la consulta.
function {{PREFIX}}_query_merge($current, array $extra): array
{
    $current = is_array($current) ? $current : [];
    if (!$current) {
        return $extra;
    }
    return ['relation' => 'AND', $current, $extra];
}

add_action('pre_get_posts', function (WP_Query $query) {
    if (is_admin() || !$query->is_main_query()) {
        return;
    }
    $def = {{PREFIX}}_query_def_for($query);
    if (!$def) {
        return;
    }

    $activos = {{PREFIX}}_query_active_values($def);
    $args = {{PREFIX}}_query_args($def, $activos);

    $query->set('post_type', $def['post_type']);
    $query->set('posts_per_page', ($def['paginacion'] ?? '') === 'ninguna' ? -1 : max(1, (int) $def['por_pagina']));
    if ($activos) {
        $query->set('ignore_sticky_posts', true);
    }
    // En el archivo de un término, WordPress suma ese término a esta tax_query: queda fijo y los filtros se agregan.
    if (isset($args['tax_query'])) {
        $query->set('tax_query', {{PREFIX}}_query_merge($query->get('tax_query'), $args['tax_query']));
    }
    if (isset($args['meta_query'])) {
        $query->set('meta_query', {{PREFIX}}_query_merge($query->get('meta_query'), $args['meta_query']));
    }
    foreach (['date_query', 's', 'orderby', 'post__in'] as $key) {
        if (isset($args[$key])) {
            $query->set($key, $args[$key]);
        }
    }
    // Tienda de WooCommerce: WooCommerce ya armó su consulta (prioridad 10: visibilidad, existencias…) y aquí solo se
    // le suman el precio y el orden propios de la tienda.
    if (!empty($def['woo']) && function_exists('WC') && WC()->query) {
        if (isset($args['{{PREFIX}}_precio'])) {
            $query->set('{{PREFIX}}_precio', $args['{{PREFIX}}_precio']);
        }
        if (isset($args['{{PREFIX}}_orden_woo'])) {
            $ordering = WC()->query->get_catalog_ordering_args($args['{{PREFIX}}_orden_woo']['orderby'], $args['{{PREFIX}}_orden_woo']['order']);
            $query->set('orderby', $ordering['orderby']);
            $query->set('order', $ordering['order']);
            if (!empty($ordering['meta_key'])) {
                $query->set('meta_key', $ordering['meta_key']);
            }
        }
    }
}, 20);

/*
 * Precio de una tienda de WooCommerce. WooCommerce filtra el precio contra su tabla de búsqueda
 * (wc_product_meta_lookup) leyendo min_price y max_price de la URL, y cuida los impuestos: no se copia esa lógica,
 * se llama a la suya presentándole nuestros valores un instante. Sin ese método (otra versión de WooCommerce), la
 * misma condición escrita aquí, sin el ajuste de impuestos.
 */
add_filter('posts_clauses', function (array $clauses, WP_Query $query) {
    $precio = $query->get('{{PREFIX}}_precio');
    if (!is_array($precio) || !function_exists('WC') || !WC()->query) {
        return $clauses;
    }
    $min = $precio['min'] ?? null;
    $max = $precio['max'] ?? null;

    if (!method_exists(WC()->query, 'price_filter_post_clauses')) {
        global $wpdb;
        if (strpos($clauses['join'], 'wc_product_meta_lookup') === false) {
            $clauses['join'] .= " LEFT JOIN {$wpdb->prefix}wc_product_meta_lookup wc_product_meta_lookup ON {$wpdb->posts}.ID = wc_product_meta_lookup.product_id ";
        }
        $clauses['where'] .= $wpdb->prepare(
            ' AND NOT (%f<wc_product_meta_lookup.min_price OR %f>wc_product_meta_lookup.max_price) ',
            $max ?? PHP_INT_MAX,
            $min ?? 0
        );
        return $clauses;
    }

    $before = [$_GET['min_price'] ?? null, $_GET['max_price'] ?? null];
    unset($_GET['min_price'], $_GET['max_price']);
    if ($min !== null) {
        $_GET['min_price'] = (string) $min;
    }
    if ($max !== null) {
        $_GET['max_price'] = (string) $max;
    }
    $enable = static function () {
        return true;
    };
    add_filter('woocommerce_enable_post_clause_filtering', $enable, 99);
    $clauses = WC()->query->price_filter_post_clauses($clauses, $query);
    remove_filter('woocommerce_enable_post_clause_filtering', $enable, 99);
    unset($_GET['min_price'], $_GET['max_price']);
    if ($before[0] !== null) {
        $_GET['min_price'] = $before[0];
    }
    if ($before[1] !== null) {
        $_GET['max_price'] = $before[1];
    }
    return $clauses;
}, 11, 2);

// ---------- Caché ----------

// Versión del contenido: cambia al guardar, borrar o reasignar un elemento. Las claves de caché la incluyen,
// así lo guardado nunca queda viejo. Se guarda en una opción porque sin caché persistente
// wp_cache_get_last_changed cambia en cada petición.
function {{PREFIX}}_query_version(): string
{
    return (string) get_option('{{PREFIX}}_query_version', '1');
}

function {{PREFIX}}_query_bump(): void
{
    static $done = false;
    if (!$done) {
        $done = true;
        update_option('{{PREFIX}}_query_version', (string) microtime(true), true);
    }
}

foreach (['save_post', 'deleted_post', 'trashed_post', 'untrashed_post', 'set_object_terms', 'edited_term', 'delete_term'] as $hook) {
    add_action($hook, '{{PREFIX}}_query_bump');
}
// Los campos ACF se guardan después de save_post. Las marcas de edición del admin (_edit_lock) no cuentan.
foreach (['added_post_meta', 'updated_post_meta', 'deleted_post_meta'] as $hook) {
    add_action($hook, function ($meta_id, $object_id, $meta_key) {
        if (strpos((string) $meta_key, '_edit_') !== 0) {
            {{PREFIX}}_query_bump();
        }
    }, 10, 3);
}

function {{PREFIX}}_query_cache(string $key, callable $compute)
{
    $key = '{{PREFIX}}_q_' . md5($key . '|' . {{PREFIX}}_query_version());
    $value = wp_cache_get($key, '{{PREFIX}}_query');
    if ($value !== false) {
        return $value;
    }
    $value = get_transient($key);
    if ($value === false) {
        $value = $compute();
        set_transient($key, $value, 12 * HOUR_IN_SECONDS);
    }
    wp_cache_set($key, $value, '{{PREFIX}}_query');
    return $value;
}

// ---------- Límites y conteos ----------

// Mínimo y máximo reales de un filtro de rango entre los publicados: ['min' => float|null, 'max' => float|null].
function {{PREFIX}}_query_bounds(array $def, string $name): array
{
    $filtro = $def['filtros'][$name] ?? null;
    if (!$filtro || $filtro['tipo'] !== 'rango') {
        return ['min' => null, 'max' => null];
    }
    if (!empty($def['woo']) && $filtro['fuente'] === 'precio') {
        // El precio de WooCommerce está en su tabla de búsqueda: el más barato y el más caro de lo visible en el catálogo.
        return {{PREFIX}}_query_cache('bounds|woo|precio', function () use ($def) {
            global $wpdb;
            $ids = {{PREFIX}}_query_ids($def, [], null, false);
            if (!$ids) {
                return ['min' => null, 'max' => null];
            }
            $row = $wpdb->get_row(
                "SELECT MIN(min_price) AS min_value, MAX(max_price) AS max_value
                 FROM {$wpdb->prefix}wc_product_meta_lookup WHERE product_id IN (" . implode(',', array_map('intval', $ids)) . ')',
                ARRAY_A
            );
            return [
                'min' => isset($row['min_value']) ? (float) $row['min_value'] : null,
                'max' => isset($row['max_value']) ? (float) $row['max_value'] : null,
            ];
        });
    }
    return {{PREFIX}}_query_cache('bounds|' . $def['post_type'] . '|' . $filtro['fuente'], function () use ($def, $filtro) {
        global $wpdb;
        $row = $wpdb->get_row($wpdb->prepare(
            "SELECT MIN(CAST(pm.meta_value AS DECIMAL(20,4))) AS min_value, MAX(CAST(pm.meta_value AS DECIMAL(20,4))) AS max_value
             FROM {$wpdb->postmeta} pm INNER JOIN {$wpdb->posts} p ON p.ID = pm.post_id
             WHERE pm.meta_key = %s AND p.post_type = %s AND p.post_status = 'publish' AND pm.meta_value <> ''",
            $filtro['fuente'],
            $def['post_type']
        ), ARRAY_A);
        return [
            'min' => isset($row['min_value']) ? (float) $row['min_value'] : null,
            'max' => isset($row['max_value']) ? (float) $row['max_value'] : null,
        ];
    });
}

// Cláusula del término del archivo que se está viendo (para que los conteos respeten la categoría abierta).
function {{PREFIX}}_query_context_tax(): array
{
    if (!(is_tax() || is_category() || is_tag())) {
        return [];
    }
    $term = get_queried_object();
    return $term instanceof WP_Term ? [['taxonomy' => $term->taxonomy, 'field' => 'term_id', 'terms' => [$term->term_id]]] : [];
}

// IDs publicados del contenido con los filtros activos menos $except. `$context` respeta la categoría que se está
// viendo; en una tienda de WooCommerce solo cuenta lo visible en el catálogo (WooCommerce oculta lo marcado como
// oculto y, si así se configuró, lo agotado).
function {{PREFIX}}_query_ids(array $def, array $activos, ?string $except, bool $context = true): array
{
    $args = {{PREFIX}}_query_args($def, $activos, $except);
    $context = $context ? {{PREFIX}}_query_context_tax() : [];
    if ($context) {
        $args['tax_query'] = {{PREFIX}}_query_merge($args['tax_query'] ?? [], array_merge(['relation' => 'AND'], $context));
    }
    if (!empty($def['woo']) && function_exists('WC') && WC()->query) {
        $visible = WC()->query->get_tax_query([], false);
        if ($visible) {
            $args['tax_query'] = {{PREFIX}}_query_merge($args['tax_query'] ?? [], array_merge(['relation' => 'AND'], array_values($visible)));
        }
    }
    unset($args['orderby'], $args['{{PREFIX}}_orden_woo']);
    $query = new WP_Query(array_merge($args, [
        'post_type'              => $def['post_type'],
        'post_status'            => 'publish',
        'posts_per_page'         => -1,
        'fields'                 => 'ids',
        'no_found_rows'          => true,
        'ignore_sticky_posts'    => true,
        'update_post_meta_cache' => false,
        'update_post_term_cache' => false,
    ]));
    return array_map('intval', $query->posts);
}

/*
 * Conteo por opción de un filtro (taxonomia u opciones): [valor => número]. `fijo` cuenta todo el contenido;
 * `dinamico` cuenta con los demás filtros activos. Un término padre suma a sus hijos (como el filtro, que los incluye).
 */
function {{PREFIX}}_query_counts(array $def, string $name, array $activos): array
{
    $filtro = $def['filtros'][$name] ?? null;
    $modo = $filtro['conteo'] ?? 'ninguno';
    if (!$filtro || $modo === 'ninguno' || !in_array($filtro['tipo'], ['taxonomia', 'opciones'], true)) {
        return [];
    }
    $dinamico = $modo === 'dinamico';
    $context = $dinamico ? {{PREFIX}}_query_context_tax() : [];
    $key = 'counts|' . $def['contenido'] . '|' . $name . '|' . ($dinamico ? wp_json_encode([array_diff_key($activos, [$name => 1]), $context]) : 'fijo');

    return {{PREFIX}}_query_cache($key, function () use ($def, $name, $filtro, $activos, $dinamico) {
        global $wpdb;
        // Una tienda de WooCommerce cuenta siempre sobre lo visible, también con el conteo fijo.
        $ids = $dinamico ? {{PREFIX}}_query_ids($def, $activos, $name) : (!empty($def['woo']) ? {{PREFIX}}_query_ids($def, [], null, false) : null);
        if ($ids === []) {
            return [];
        }
        $in = $ids === null ? '' : ' AND p.ID IN (' . implode(',', $ids) . ')';

        if ($filtro['tipo'] === 'taxonomia') {
            $rows = $wpdb->get_results($wpdb->prepare(
                "SELECT tt.term_id, tr.object_id FROM {$wpdb->term_relationships} tr
                 INNER JOIN {$wpdb->term_taxonomy} tt ON tt.term_taxonomy_id = tr.term_taxonomy_id
                 INNER JOIN {$wpdb->posts} p ON p.ID = tr.object_id
                 WHERE tt.taxonomy = %s AND p.post_type = %s AND p.post_status = 'publish'" . $in,
                $filtro['fuente'],
                $def['post_type']
            ), ARRAY_A);
            $objects = [];
            $parents = [];
            if (is_taxonomy_hierarchical($filtro['fuente'])) {
                foreach (get_terms(['taxonomy' => $filtro['fuente'], 'hide_empty' => false, 'fields' => 'id=>parent']) ?: [] as $id => $parent) {
                    $parents[(int) $id] = (int) $parent;
                }
            }
            foreach ($rows as $row) {
                $term = (int) $row['term_id'];
                $seen = [];
                while ($term && !isset($seen[$term])) {
                    $seen[$term] = true;
                    $objects[$term][(int) $row['object_id']] = true;
                    $term = $parents[$term] ?? 0;
                }
            }
            $counts = [];
            foreach ($objects as $term_id => $set) {
                $term = get_term($term_id, $filtro['fuente']);
                if ($term instanceof WP_Term) {
                    $counts[$term->slug] = count($set);
                }
            }
            return $counts;
        }

        $counts = [];
        $base = "FROM {$wpdb->postmeta} pm INNER JOIN {$wpdb->posts} p ON p.ID = pm.post_id
                 WHERE pm.meta_key = %s AND p.post_type = %s AND p.post_status = 'publish'" . $in;
        if (($filtro['acf'] ?? '') === 'checkbox') {
            foreach (array_keys((array) $filtro['opciones']) as $option) {
                $counts[(string) $option] = (int) $wpdb->get_var($wpdb->prepare(
                    "SELECT COUNT(DISTINCT p.ID) $base AND pm.meta_value LIKE %s",
                    $filtro['fuente'],
                    $def['post_type'],
                    '%' . $wpdb->esc_like('"' . $option . '"') . '%'
                ));
            }
            return $counts;
        }
        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT pm.meta_value AS value, COUNT(DISTINCT p.ID) AS total $base GROUP BY pm.meta_value",
            $filtro['fuente'],
            $def['post_type']
        ), ARRAY_A);
        foreach ($rows as $row) {
            $counts[(string) $row['value']] = (int) $row['total'];
        }
        return $counts;
    });
}

// Años (y meses) con contenido, para un filtro de fecha: [2024, 2023, ...].
function {{PREFIX}}_query_years(array $def, array $filtro): array
{
    return {{PREFIX}}_query_cache('years|' . $def['post_type'] . '|' . $filtro['fuente'], function () use ($def, $filtro) {
        global $wpdb;
        if ($filtro['fuente'] === 'post_date') {
            $years = $wpdb->get_col($wpdb->prepare(
                "SELECT DISTINCT YEAR(post_date) FROM {$wpdb->posts} WHERE post_type = %s AND post_status = 'publish' ORDER BY 1 DESC",
                $def['post_type']
            ));
        } else {
            $years = $wpdb->get_col($wpdb->prepare(
                "SELECT DISTINCT LEFT(pm.meta_value, 4) FROM {$wpdb->postmeta} pm INNER JOIN {$wpdb->posts} p ON p.ID = pm.post_id
                 WHERE pm.meta_key = %s AND p.post_type = %s AND p.post_status = 'publish' AND pm.meta_value <> '' ORDER BY 1 DESC",
                $filtro['fuente'],
                $def['post_type']
            ));
        }
        return array_values(array_filter(array_map('intval', $years)));
    });
}

// ---------- URLs ----------

// La URL del listado sin filtros ni página.
function {{PREFIX}}_query_reset_url(): string
{
    $def = {{PREFIX}}_query_current();
    $object = get_queried_object();
    if ($object instanceof WP_Term) {
        $url = get_term_link($object);
    } elseif ($def && $def['post_type'] === 'post') {
        $page = (int) get_option('page_for_posts');
        $url = $page ? get_permalink($page) : home_url('/');
    } elseif ($def) {
        $url = get_post_type_archive_link($def['post_type']);
    } else {
        $url = home_url('/');
    }
    return is_string($url) ? strtok($url, '?') : home_url('/');
}

// Parámetros de la URL para unos valores activos: varios valores van separados por coma (?categoria=sillas,mesas).
function {{PREFIX}}_query_url_args(array $def, array $activos): array
{
    $out = [];
    foreach ((array) ($def['filtros'] ?? []) as $name => $filtro) {
        if (!isset($activos[$name])) {
            continue;
        }
        $value = $activos[$name];
        switch ($filtro['tipo']) {
            case 'taxonomia':
            case 'opciones':
                $out[$name] = implode(',', $value);
                break;
            case 'rango':
                if ($value['min'] !== null) {
                    $out[$name . '_min'] = rtrim(rtrim(sprintf('%.4F', $value['min']), '0'), '.');
                }
                if ($value['max'] !== null) {
                    $out[$name . '_max'] = rtrim(rtrim(sprintf('%.4F', $value['max']), '0'), '.');
                }
                break;
            case 'fecha':
                if (isset($value['anio'])) {
                    $out[$name] = $value['mes'] ? sprintf('%04d-%02d', $value['anio'], $value['mes']) : (string) $value['anio'];
                } else {
                    if ($value['desde']) {
                        $out[$name . '_desde'] = $value['desde'];
                    }
                    if ($value['hasta']) {
                        $out[$name . '_hasta'] = $value['hasta'];
                    }
                }
                break;
            default:
                $out[$name] = (string) $value;
        }
    }
    return $out;
}

// URL del listado con unos valores activos (sin página: cambiar un filtro vuelve a la primera).
function {{PREFIX}}_query_url(array $activos, ?array $def = null): string
{
    $def = $def ?? {{PREFIX}}_query_current();
    $url = {{PREFIX}}_query_reset_url();
    if (!$def) {
        return $url;
    }
    $args = array_map(static function ($value) {
        return str_replace('%2C', ',', rawurlencode((string) $value));
    }, {{PREFIX}}_query_url_args($def, $activos));
    return $args ? add_query_arg($args, $url) : $url;
}

// URL que marca o desmarca una opción de un filtro, con los demás filtros como están.
function {{PREFIX}}_query_toggle_url(string $name, string $value): string
{
    $def = {{PREFIX}}_query_current();
    $activos = {{PREFIX}}_query_active_values($def);
    $current = (array) ($activos[$name] ?? []);
    if (in_array($value, $current, true)) {
        $current = array_values(array_diff($current, [$value]));
    } elseif (($def['filtros'][$name]['varios'] ?? 'no') === 'no') {
        $current = [$value];
    } else {
        $current[] = $value;
    }
    if ($current) {
        $activos[$name] = $current;
    } else {
        unset($activos[$name]);
    }
    return {{PREFIX}}_query_url($activos, $def);
}

// ---------- Datos para la vista ----------

function {{PREFIX}}_query_order_label(string $key, array $spec): string
{
    $labels = ['reciente' => 'Más recientes', 'antiguo' => 'Más antiguos', 'az' => 'Nombre (A-Z)', 'za' => 'Nombre (Z-A)', 'relevancia' => 'Relevancia'];
    if (isset($labels[$key])) {
        return $labels[$key];
    }
    $campo = ucfirst(str_replace('-', ' ', preg_replace('/-(asc|desc)$/', '', $key)));
    return $campo . ($spec['order'] === 'ASC' ? ' (menor a mayor)' : ' (mayor a menor)');
}

// Opciones de una taxonomía con su conteo, anidadas si es jerárquica.
function {{PREFIX}}_query_term_options(array $filtro, string $name, array $selected, ?array $counts, int $parent = 0): array
{
    $hierarchical = is_taxonomy_hierarchical($filtro['fuente']);
    $terms = get_terms([
        'taxonomy'   => $filtro['fuente'],
        'hide_empty' => true,
        'parent'     => $hierarchical ? $parent : '',
        'orderby'    => 'name',
    ]);
    $options = [];
    foreach (is_array($terms) ? $terms : [] as $term) {
        $count = $counts === null ? null : (int) ($counts[$term->slug] ?? 0);
        $marked = in_array($term->slug, $selected, true);
        $options[] = [
            'valor'       => $term->slug,
            'etiqueta'    => $term->name,
            'conteo'      => $count,
            'marcada'     => $marked,
            'desactivada' => $count === 0 && !$marked,
            'url'         => {{PREFIX}}_query_toggle_url($name, $term->slug),
            'hijos'       => $hierarchical ? {{PREFIX}}_query_term_options($filtro, $name, $selected, $counts, (int) $term->term_id) : [],
        ];
    }
    return $options;
}

/*
 * Los filtros del listado actual, listos para pintar con el HTML del diseño. Cada uno:
 *   clave, name (el name del control: `categoria[]` si admite varios), tipo, vista, etiqueta, varios,
 *   valor (lo activo), opciones [valor, etiqueta, conteo|null, marcada, desactivada, url, hijos],
 *   y en un rango min/max reales y names [min, max]; en una fecha, names [desde, hasta].
 */
function {{PREFIX}}_query_filters(?string $contenido = null): array
{
    $def = $contenido ? {{PREFIX}}_query_def($contenido) : {{PREFIX}}_query_current();
    if (!$def) {
        return [];
    }
    $activos = {{PREFIX}}_query_active_values($def);
    $out = [];

    foreach ((array) $def['filtros'] as $name => $filtro) {
        $name = (string) $name;
        $multiple = ($filtro['varios'] ?? 'no') !== 'no';
        $item = [
            'clave'    => $name,
            'name'     => $name . ($multiple ? '[]' : ''),
            'tipo'     => $filtro['tipo'],
            'vista'    => $filtro['vista'] ?? '',
            'etiqueta' => $filtro['etiqueta'] ?? '',
            'varios'   => $multiple,
            'valor'    => $activos[$name] ?? null,
            'opciones' => [],
        ];
        $selected = array_map('strval', (array) ($activos[$name] ?? []));

        switch ($filtro['tipo']) {
            case 'taxonomia':
                $counts = ($filtro['conteo'] ?? 'ninguno') === 'ninguno' ? null : {{PREFIX}}_query_counts($def, $name, $activos);
                if ($item['etiqueta'] === '' && ($taxonomy = get_taxonomy($filtro['fuente']))) {
                    $item['etiqueta'] = $taxonomy->labels->singular_name;
                }
                $item['opciones'] = {{PREFIX}}_query_term_options($filtro, $name, $selected, $counts);
                break;

            case 'opciones':
                $counts = ($filtro['conteo'] ?? 'ninguno') === 'ninguno' ? null : {{PREFIX}}_query_counts($def, $name, $activos);
                foreach ((array) $filtro['opciones'] as $value => $label) {
                    $value = (string) $value;
                    $count = $counts === null ? null : (int) ($counts[$value] ?? 0);
                    $marked = in_array($value, $selected, true);
                    $item['opciones'][] = [
                        'valor'       => $value,
                        'etiqueta'    => (string) $label,
                        'conteo'      => $count,
                        'marcada'     => $marked,
                        'desactivada' => $count === 0 && !$marked,
                        'url'         => {{PREFIX}}_query_toggle_url($name, $value),
                        'hijos'       => [],
                    ];
                }
                break;

            case 'rango':
                $bounds = {{PREFIX}}_query_bounds($def, $name);
                $item['min'] = $bounds['min'];
                $item['max'] = $bounds['max'];
                $item['names'] = ['min' => $name . '_min', 'max' => $name . '_max'];
                $item['valor'] = $activos[$name] ?? ['min' => null, 'max' => null];
                break;

            case 'fecha':
                $item['names'] = ['desde' => $name . '_desde', 'hasta' => $name . '_hasta'];
                $current = isset($activos[$name]['anio']) ? (string) $activos[$name]['anio'] : '';
                foreach ({{PREFIX}}_query_years($def, $filtro) as $year) {
                    $item['opciones'][] = [
                        'valor'       => (string) $year,
                        'etiqueta'    => (string) $year,
                        'conteo'      => null,
                        'marcada'     => $current === (string) $year,
                        'desactivada' => false,
                        'url'         => '',
                        'hijos'       => [],
                    ];
                }
                break;

            case 'busqueda':
                $item['valor'] = (string) ($activos[$name] ?? '');
                break;

            case 'orden':
                $current = $activos[$name] ?? null;
                $first = true;
                foreach ((array) $filtro['opciones'] as $key => $spec) {
                    if ($spec['orderby'] === 'relevance' && !{{PREFIX}}_query_search($def, $activos)) {
                        continue;
                    }
                    $item['opciones'][] = [
                        'valor'       => (string) $key,
                        'etiqueta'    => {{PREFIX}}_query_order_label((string) $key, $spec),
                        'conteo'      => null,
                        'marcada'     => $current === null ? $first : $current === (string) $key,
                        'desactivada' => false,
                        'url'         => '',
                        'hijos'       => [],
                    ];
                    $first = false;
                }
                break;
        }
        $out[$name] = $item;
    }
    return $out;
}

// Un filtro del listado actual por su clave (o null).
function {{PREFIX}}_query_filter(string $name): ?array
{
    return {{PREFIX}}_query_filters()[$name] ?? null;
}

// Los filtros activos como chips: [filtro, etiqueta, url para quitarlo]. El orden no es un chip.
function {{PREFIX}}_query_active(): array
{
    $def = {{PREFIX}}_query_current();
    if (!$def) {
        return [];
    }
    $activos = {{PREFIX}}_query_active_values($def);
    $chips = [];
    foreach ((array) $def['filtros'] as $name => $filtro) {
        if (!isset($activos[$name]) || $filtro['tipo'] === 'orden') {
            continue;
        }
        $value = $activos[$name];
        $without = $activos;
        unset($without[$name]);

        if (in_array($filtro['tipo'], ['taxonomia', 'opciones'], true)) {
            foreach ($value as $item) {
                $label = $item;
                if ($filtro['tipo'] === 'taxonomia') {
                    $term = get_term_by('slug', $item, $filtro['fuente']);
                    $label = $term ? $term->name : $item;
                } else {
                    $label = (string) ($filtro['opciones'][$item] ?? $item);
                }
                $chips[] = ['filtro' => (string) $name, 'etiqueta' => $label, 'url' => {{PREFIX}}_query_toggle_url((string) $name, (string) $item)];
            }
            continue;
        }
        if ($filtro['tipo'] === 'rango') {
            $min = $value['min'] !== null ? number_format_i18n($value['min']) : '…';
            $max = $value['max'] !== null ? number_format_i18n($value['max']) : '…';
            $label = $min . ' – ' . $max;
        } elseif ($filtro['tipo'] === 'fecha') {
            [$desde, $hasta] = {{PREFIX}}_query_date_span($value);
            $label = isset($value['anio']) ? ($value['mes'] ? sprintf('%02d/%04d', $value['mes'], $value['anio']) : (string) $value['anio']) : trim(($desde ?? '…') . ' – ' . ($hasta ?? '…'));
        } else {
            $label = '“' . $value . '”';
        }
        $chips[] = ['filtro' => (string) $name, 'etiqueta' => $label, 'url' => {{PREFIX}}_query_url($without, $def)];
    }
    return $chips;
}

// ¿La página tiene algún filtro, búsqueda u orden activo? (la paginación sola no cuenta)
function {{PREFIX}}_query_is_filtered(): bool
{
    return (bool) {{PREFIX}}_query_active_values();
}

// Total de resultados de la consulta principal: ['numero' => 12, 'texto' => '12 resultados'].
function {{PREFIX}}_query_total(): array
{
    global $wp_query;
    $total = $wp_query instanceof WP_Query ? (int) $wp_query->found_posts : 0;
    $text = $total === 0
        ? 'Sin resultados'
        : sprintf(_n('%s resultado', '%s resultados', $total), number_format_i18n($total));
    return ['numero' => $total, 'texto' => $text];
}

/*
 * Paginación de la consulta principal, con los filtros activos en cada enlace. Imprime:
 *   numeros     <nav aria-label="Paginación"> con los enlaces de paginate_links
 *   cargar_mas  un enlace "Cargar más" a la página siguiente (data-query-mas; sin JS, abre esa página)
 *   infinito    igual que cargar_mas (el JS lo carga al llegar al final)
 *   ninguna     nada
 * $args: prev_text, next_text, more_text, class.
 */
function {{PREFIX}}_query_pagination(array $args = []): void
{
    global $wp_query;
    $def = {{PREFIX}}_query_current();
    if (!$def || !($wp_query instanceof WP_Query) || ($def['paginacion'] ?? '') === 'ninguna') {
        return;
    }
    $pages = (int) $wp_query->max_num_pages;
    if ($pages < 2) {
        return;
    }
    $args = wp_parse_args($args, ['prev_text' => 'Anterior', 'next_text' => 'Siguiente', 'more_text' => 'Cargar más', 'class' => 'pagination']);
    $current = max(1, (int) get_query_var('paged'));
    $filters = array_map('rawurlencode', {{PREFIX}}_query_url_args($def, {{PREFIX}}_query_active_values($def)));
    $base = {{PREFIX}}_query_reset_url();
    $pretty = (bool) get_option('permalink_structure');

    if (($def['paginacion'] ?? '') !== 'numeros') {
        if ($current >= $pages) {
            return;
        }
        $next = $pretty ? trailingslashit($base) . user_trailingslashit('page/' . ($current + 1), 'paged') : add_query_arg('paged', $current + 1, $base);
        printf(
            '<nav class="%1$s" aria-label="Paginación"><a href="%2$s" rel="next" data-query-mas>%3$s</a></nav>',
            esc_attr($args['class']),
            esc_url(add_query_arg($filters, $next)),
            esc_html($args['more_text'])
        );
        return;
    }

    $links = paginate_links([
        'base'      => $pretty ? trailingslashit($base) . '%_%' : add_query_arg('paged', '%#%', $base),
        'format'    => $pretty ? user_trailingslashit('page/%#%', 'paged') : '',
        'current'   => $current,
        'total'     => $pages,
        'add_args'  => $filters,
        'prev_text' => esc_html($args['prev_text']),
        'next_text' => esc_html($args['next_text']),
    ]);
    if ($links) {
        printf('<nav class="%1$s" aria-label="Paginación">%2$s</nav>', esc_attr($args['class']), wp_kses_post($links));
    }
}

/*
 * Relacionados de un elemento: mismos términos de la taxonomía de `relacionadas`, sin el actual (los más
 * recientes si no tiene términos). Devuelve un WP_Query: quien lo recorre llama a wp_reset_postdata() al terminar.
 */
function {{PREFIX}}_query_related($post = null, int $count = 3): WP_Query
{
    $post = get_post($post);
    $def = $post ? {{PREFIX}}_query_def($post->post_type === 'post' ? 'post' : $post->post_type) : null;
    $args = [
        'post_type'           => $post ? $post->post_type : 'post',
        'post_status'         => 'publish',
        'posts_per_page'      => max(1, $count),
        'post__not_in'        => $post ? [$post->ID] : [],
        'ignore_sticky_posts' => true,
        'no_found_rows'       => true,
    ];
    $taxonomy = $def['relacionadas'] ?? '';
    if ($post && $taxonomy) {
        $terms = wp_get_post_terms($post->ID, $taxonomy, ['fields' => 'ids']);
        if (is_array($terms) && $terms) {
            $args['tax_query'] = [['taxonomy' => $taxonomy, 'field' => 'term_id', 'terms' => $terms]];
        }
    }
    return new WP_Query($args);
}

// ---------- Respuesta parcial (filtrar sin recargar) ----------

/*
 * Zonas de un HTML: cada elemento con data-query="<zona>" -> su HTML completo (outerHTML). Recorre las etiquetas
 * del mismo nombre para hallar su cierre, así una zona puede tener otras etiquetas iguales dentro. Sin DOMDocument:
 * no reescribe el HTML del diseño.
 */
function {{PREFIX}}_query_zones(string $html): array
{
    $zones = [];
    if (!preg_match_all('/<([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*\sdata-query=(["\'])([a-z0-9_-]+)\2[^>]*>/', $html, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE)) {
        return $zones;
    }
    foreach ($matches as $match) {
        $tag = strtolower($match[1][0]);
        $zone = $match[3][0];
        $start = $match[0][1];
        if (isset($zones[$zone])) {
            continue;
        }
        $depth = 0;
        $offset = $start;
        $pattern = '/<(\/?)' . preg_quote($tag, '/') . '\b[^>]*>/i';
        while (preg_match($pattern, $html, $tagMatch, PREG_OFFSET_CAPTURE, $offset)) {
            $depth += $tagMatch[1][0] === '/' ? -1 : 1;
            $offset = $tagMatch[0][1] + strlen($tagMatch[0][0]);
            if ($depth === 0) {
                $zones[$zone] = substr($html, $start, $offset - $start);
                break;
            }
        }
    }
    return $zones;
}

/*
 * Parámetro reservado del pedido parcial. El JS pide `<url del listado>&_wpq=1`: una URL propia, así una caché de
 * páginas (de servidor, CDN o plugin) que guarda una copia por URL e ignora el Vary nunca mezcla el JSON con el
 * HTML. No es un filtro (los nombres de filtro empiezan con letra y la lista blanca lo ignora) y nunca se ve: el
 * JS no lo pone en la barra y el motor lo quita de los enlaces que arma WordPress desde la URL del pedido.
 */
function {{PREFIX}}_query_param(): string
{
    return '_wpq';
}

/*
 * ¿El pedido viene del JS del motor? Solo por el parámetro: la URL normal del listado responde HTML siempre. El
 * encabezado X-WP-Query: 1 solo no basta (ya no se acepta "por compatibilidad"): con él cualquiera podía pedir la
 * URL normal y recibir el JSON, y una caché que ignore Vary y Cache-Control lo guardaría para todas las visitas.
 */
function {{PREFIX}}_query_is_partial(): bool
{
    return isset($_GET[{{PREFIX}}_query_param()]);
}

/*
 * ¿Este par clave=valor de una query string es el parámetro reservado? Compara la clave exacta, decodificada una
 * vez como hace PHP al llenar $_GET (`%5Fwpq` y `_wpq[]` también cuentan). Una clave que solo contiene "_wpq"
 * (por ejemplo `x_wpq`) no es el parámetro.
 */
function {{PREFIX}}_query_is_param_pair(string $pair): bool
{
    $name = urldecode(explode('=', $pair, 2)[0]);
    $bracket = strpos($name, '[');
    return ($bracket === false ? $name : substr($name, 0, $bracket)) === {{PREFIX}}_query_param();
}

/*
 * Una URL sin el parámetro reservado. Solo actúa si la query trae el parámetro exacto, y quita solo esos pares: el
 * resto de la URL queda igual, byte a byte. No usa remove_query_arg(), que decodifica cada clave y la vuelve a
 * escribir sin codificar (una clave codificada varias veces llegaba a una comilla cruda pasando por los filtros de
 * la paginación). Devuelve la URL sin escapar: quien la imprime la escapa (paginate_links() aplica esc_url()).
 */
function {{PREFIX}}_query_clean_url($url)
{
    if (!is_string($url)) {
        return $url;
    }
    [$rest, $frag] = array_pad(explode('#', $url, 2), 2, null);
    [$base, $query] = array_pad(explode('?', $rest, 2), 2, null);
    if ($query === null || $query === '') {
        return $url;
    }
    $pairs = explode('&', $query);
    $keep = array_filter($pairs, static function ($pair) {
        return !{{PREFIX}}_query_is_param_pair($pair);
    });
    if (count($keep) === count($pairs)) {
        return $url;
    }
    $keep = array_filter($keep, static function ($pair) {
        return $pair !== '';
    });
    return $base . ($keep ? '?' . implode('&', $keep) : '') . ($frag !== null ? '#' . $frag : '');
}

// Quita el parámetro de los href y action de un HTML: red de seguridad para enlaces que la plantilla arme desde
// la URL del pedido (por ejemplo add_query_arg() sin URL). Solo reescribe las URLs que traen el parámetro exacto,
// y siempre con esc_url(); las demás quedan como estaban.
function {{PREFIX}}_query_clean_html(string $html): string
{
    $param = {{PREFIX}}_query_param();
    if (strpos($html, $param) === false) {
        return $html; // salida rápida: sin el texto no hay nada que revisar (no decide qué URL se limpia)
    }
    return (string) preg_replace_callback('/\b(href|action)=(["\'])([^"\']*' . preg_quote($param, '/') . '[^"\']*)\2/i', static function ($m) {
        $url = str_replace(['&#038;', '&amp;'], '&', $m[3]);
        $clean = {{PREFIX}}_query_clean_url($url);
        if ($clean === $url) {
            return $m[0];
        }
        return $m[1] . '=' . $m[2] . esc_url($clean) . $m[2];
    }, $html);
}

// paginate_links() y los enlaces de página copian la query string del pedido: sin el parámetro.
add_filter('get_pagenum_link', '{{PREFIX}}_query_clean_url');
add_filter('paginate_links', '{{PREFIX}}_query_clean_url');

/*
 * Datos del <head> que cambian con el listado (canonical, robots, descripción y los de compartir), leídos del HTML ya
 * generado: sirve con cualquier plugin de SEO o sin ninguno. Devuelve solo las etiquetas que trae la página, sin
 * entidades HTML y con las URLs sin el parámetro reservado; null si el HTML no tiene <head>. La lista es la misma que
 * HEAD_META de query.js. La meta robots es la de la página, no el X-Robots-Tag de la respuesta parcial.
 */
function {{PREFIX}}_query_head(string $html): ?array
{
    $html = preg_replace('/<!--.*?-->|<(script|style|noscript)\b.*?<\/\1\s*>/is', '', $html);
    $end = is_string($html) ? stripos($html, '</head') : false;
    if ($end === false) {
        return null;
    }
    $names = [
        'robots', 'description', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:secure_url', 'og:image:width',
        'og:image:height', 'og:image:type', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image',
    ];
    $urls = ['canonical', 'og:url', 'og:image', 'og:image:secure_url', 'twitter:image'];
    $head = [];
    preg_match_all('/<(meta|link)\b((?:[^>"\']++|"[^"]*"|\'[^\']*\')*+)>/i', substr($html, 0, $end), $tags, PREG_SET_ORDER);
    foreach ($tags as $tag) {
        $attrs = [];
        preg_match_all('/([^\s"\'>\/=]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'>]+))/', $tag[2], $pairs, PREG_SET_ORDER);
        foreach ($pairs as $pair) {
            $attrs[strtolower($pair[1])] = end($pair);
        }
        if (strtolower($tag[1]) === 'link') {
            $rel = preg_split('/\s+/', strtolower($attrs['rel'] ?? ''));
            $key = in_array('canonical', $rel, true) ? 'canonical' : '';
            $value = $attrs['href'] ?? null;
        } else {
            $key = strtolower($attrs['property'] ?? $attrs['name'] ?? '');
            $key = in_array($key, $names, true) ? $key : '';
            $value = $attrs['content'] ?? null;
        }
        if ($key === '' || $value === null || isset($head[$key])) {
            continue;
        }
        $value = html_entity_decode($value, ENT_QUOTES | ENT_HTML5, get_option('blog_charset'));
        $head[$key] = in_array($key, $urls, true) ? {{PREFIX}}_query_clean_url($value) : $value;
    }
    return $head;
}

/*
 * Con _wpq el listado se arma con su plantilla de siempre (una sola fuente de HTML) y se responde
 * un JSON con sus zonas: { ok, url, zonas: { filtros, resultados, paginacion, total, ... }, total, pagina, paginas,
 * titulo, head }. `url` es la del listado, sin el parámetro; `head`, los datos del <head> de la página. Si la plantilla no tiene zonas, ok es false y el JS abre la
 * página completa.
 *
 * La respuesta no se guarda en ninguna caché (no-store, private y DONOTCACHEPAGE para los plugins de caché) y no
 * se indexa. Quien abra a mano una URL con _wpq ve ese mismo JSON con noindex: no se redirige, porque el motor
 * no puede distinguir al JS de una persona sin confiar en el encabezado, que es justo lo que algunas cachés y
 * proxies quitan; y ningún enlace del sitio lleva el parámetro.
 */
add_action('template_redirect', function () {
    if (!{{PREFIX}}_query_is_partial() || !{{PREFIX}}_query_current()) {
        return;
    }
    global $wp_query;
    $meta = [
        'url'     => {{PREFIX}}_query_url({{PREFIX}}_query_active_values()),
        'total'   => (int) $wp_query->found_posts,
        'pagina'  => max(1, (int) get_query_var('paged')),
        'paginas' => (int) $wp_query->max_num_pages,
        // wp_get_document_title() viene escapado para HTML (&#8211;): el JS lo pone en document.title, que no lo convierte.
        'titulo'  => html_entity_decode(wp_get_document_title(), ENT_QUOTES, get_option('blog_charset')),
    ];
    if (!defined('DONOTCACHEPAGE')) {
        define('DONOTCACHEPAGE', true);
    }
    if (!headers_sent()) {
        nocache_headers();
        // Antes de WordPress 6.3 nocache_headers() no trae no-store ni private.
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0, private');
        header('Content-Type: application/json; charset=' . get_option('blog_charset'));
        header('X-Robots-Tag: noindex');
        header('Vary: X-WP-Query', false);
    }
    ob_start(function ($html) use ($meta) {
        $zones = array_map('{{PREFIX}}_query_clean_html', {{PREFIX}}_query_zones((string) $html));
        $head = {{PREFIX}}_query_head((string) $html);
        if ($head !== null) {
            $meta['head'] = (object) $head; // vacío también es un dato: el JS quita las etiquetas de la página anterior
        }
        return wp_json_encode(array_merge(['ok' => (bool) $zones, 'zonas' => (object) $zones], $meta));
    });
}, 99);

// Ajustes del listado para el JS del motor (cómo filtra y cómo pagina).
add_action('wp_footer', function () {
    $def = {{PREFIX}}_query_current();
    if (!$def) {
        return;
    }
    printf(
        '<script type="application/json" id="wp-query-config">%s</script>' . "\n",
        wp_json_encode(['modo' => $def['al_filtrar'] ?? 'auto', 'paginacion' => $def['paginacion'] ?? 'numeros'], JSON_HEX_TAG | JSON_HEX_AMP)
    );
});

// ---------- SEO ----------

// Las combinaciones de filtros no se indexan (serían miles de páginas casi iguales); la paginación sola sí.
add_filter('wp_robots', function (array $robots) {
    if ({{PREFIX}}_query_current() && {{PREFIX}}_query_is_filtered()) {
        $robots['noindex'] = true;
        $robots['follow'] = true;
        unset($robots['index']);
    }
    return $robots;
});

add_filter('wpseo_robots', function ($robots) {
    return {{PREFIX}}_query_current() && {{PREFIX}}_query_is_filtered() ? 'noindex, follow' : $robots;
});

add_filter('rank_math/frontend/robots', function ($robots) {
    if ({{PREFIX}}_query_current() && {{PREFIX}}_query_is_filtered()) {
        $robots['index'] = 'noindex';
        $robots['follow'] = 'follow';
    }
    return $robots;
});

// El canonical de una página filtrada es el listado sin filtros.
function {{PREFIX}}_query_canonical($canonical)
{
    return {{PREFIX}}_query_current() && {{PREFIX}}_query_is_filtered() ? {{PREFIX}}_query_reset_url() : $canonical;
}
add_filter('wpseo_canonical', '{{PREFIX}}_query_canonical');
add_filter('rank_math/frontend/canonical', '{{PREFIX}}_query_canonical');

add_action('wp_head', function () {
    if (defined('WPSEO_VERSION') || class_exists('RankMath')) {
        return; // el plugin de SEO imprime su canonical (con el filtro de arriba)
    }
    if ({{PREFIX}}_query_current() && {{PREFIX}}_query_is_filtered()) {
        printf('<link rel="canonical" href="%s">' . "\n", esc_url({{PREFIX}}_query_reset_url()));
    }
}, 1);
