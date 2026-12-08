<?php
// WordPress y ACF simulados en memoria, solo lo que usa inc/acf/runner.php. Para la prueba del motor
// (tests/php/motor.php); no es WordPress real: cada función hace lo mínimo con el mismo contrato.

define('ABSPATH', __DIR__ . '/');
define('OBJECT', 'OBJECT');

$GLOBALS['wp'] = ['posts' => [], 'meta' => [], 'options' => [], 'terms' => [], 'mods' => [], 'menus' => [], 'campos' => [], 'next' => 1, 'tema' => ''];

class WP_Error
{
    private $data;
    public function __construct($code = '', $message = '', $data = null) { $this->data = $data; }
    public function get_error_message() { return 'error'; }
    public function get_error_data($code = '') { return $this->data; }
}

function wp_nuevo_id(): int { return $GLOBALS['wp']['next']++; }
function add_action(...$args) {}
function __($text, $domain = '') { return $text; }
function is_wp_error($thing) { return $thing instanceof WP_Error; }
function sanitize_title($text) { return trim(preg_replace('/[^a-z0-9]+/', '-', strtolower((string) $text)), '-'); }
function get_theme_file_path($rel = '') { return $GLOBALS['wp']['tema'] . '/' . ltrim($rel, '/'); }
function current_theme_supports($feature) { return false; }
function add_theme_support($feature) {}
function register_nav_menus($locations) {}

// Opciones y personalizar
function get_option($key, $default = false) { return $GLOBALS['wp']['options'][$key] ?? $default; }
function update_option($key, $value, $autoload = null) { $GLOBALS['wp']['options'][$key] = $value; return true; }
function delete_option($key) { unset($GLOBALS['wp']['options'][$key]); return true; }
function get_theme_mod($key, $default = false) { return $GLOBALS['wp']['mods'][$key] ?? $default; }
function set_theme_mod($key, $value) { $GLOBALS['wp']['mods'][$key] = $value; }

// Entradas y páginas
function wp_insert_post($args, $wp_error = false)
{
    $id = wp_nuevo_id();
    $GLOBALS['wp']['posts'][$id] = [
        'ID' => $id,
        'post_type' => $args['post_type'] ?? 'post',
        'post_status' => $args['post_status'] ?? 'draft',
        'post_title' => $args['post_title'] ?? '',
        'post_name' => $args['post_name'] ?? sanitize_title($args['post_title'] ?? ''),
        'post_parent' => (int) ($args['post_parent'] ?? 0),
    ];
    return $id;
}
function wp_update_post($args, $wp_error = false)
{
    foreach ($args as $k => $v) {
        if ($k !== 'ID') { $GLOBALS['wp']['posts'][$args['ID']][$k] = $v; }
    }
    return $args['ID'];
}
function get_post_status($id) { return $GLOBALS['wp']['posts'][$id]['post_status'] ?? false; }
function get_page_uri($id)
{
    $post = $GLOBALS['wp']['posts'][$id] ?? null;
    if (!$post) { return ''; }
    return ($post['post_parent'] ? get_page_uri($post['post_parent']) . '/' : '') . $post['post_name'];
}
function get_page_by_path($path, $output = OBJECT, $type = 'page')
{
    foreach ($GLOBALS['wp']['posts'] as $id => $post) {
        if ($post['post_type'] === $type && get_page_uri($id) === trim($path, '/')) { return (object) $post; }
    }
    return null;
}
function get_post_stati() { return array_combine($s = ['publish', 'future', 'draft', 'pending', 'private', 'trash', 'auto-draft', 'inherit'], $s); }
function get_posts($args)
{
    $status = $args['post_status'] ?? 'publish';
    $out = [];
    foreach ($GLOBALS['wp']['posts'] as $id => $post) {
        if (($args['post_type'] ?? 'post') !== 'any' && $post['post_type'] !== $args['post_type']) { continue; }
        $ok = $status === 'any' ? !in_array($post['post_status'], ['trash', 'auto-draft'], true) : in_array($post['post_status'], (array) $status, true);
        if (!$ok) { continue; }
        if (isset($args['meta_key']) && get_post_meta($id, $args['meta_key'], true) !== $args['meta_value']) { continue; }
        $out[] = $id;
    }
    return array_slice($out, 0, max(1, (int) ($args['posts_per_page'] ?? 5)));
}
function get_post_meta($id, $key, $single = false) { return $GLOBALS['wp']['meta'][$id][$key] ?? ''; }
function update_post_meta($id, $key, $value) { $GLOBALS['wp']['meta'][$id][$key] = $value; return true; }
// Simulan lo que hace el cliente.
function wp_trash_post($id) { $GLOBALS['wp']['posts'][$id]['post_status'] = 'trash'; $GLOBALS['wp']['posts'][$id]['post_name'] .= '__trashed'; }
function wp_delete_post($id) { unset($GLOBALS['wp']['posts'][$id], $GLOBALS['wp']['meta'][$id]); }

// Términos
function taxonomy_exists($taxonomy) { return true; }
function term_exists($name, $taxonomy)
{
    foreach ($GLOBALS['wp']['terms'] as $id => $t) {
        if ($t['taxonomy'] === $taxonomy && $t['name'] === $name) { return ['term_id' => $id]; }
    }
    return null;
}
function get_term($id, $taxonomy = '') { $t = $GLOBALS['wp']['terms'][$id] ?? null; return $t ? (object) $t : null; }
function get_term_by($field, $value, $taxonomy)
{
    foreach ($GLOBALS['wp']['terms'] as $t) {
        if ($t['taxonomy'] === $taxonomy && $t[$field] === $value) { return (object) $t; }
    }
    return false;
}
function wp_insert_term($name, $taxonomy, $args = [])
{
    if ($found = term_exists($name, $taxonomy)) { return new WP_Error('term_exists', '', $found['term_id']); }
    $id = wp_nuevo_id();
    $GLOBALS['wp']['terms'][$id] = ['term_id' => $id, 'name' => $name, 'slug' => $args['slug'] ?? sanitize_title($name), 'taxonomy' => $taxonomy];
    return ['term_id' => $id];
}
function wp_set_object_terms($id, $terms, $taxonomy)
{
    $ids = [];
    foreach ((array) $terms as $term) {
        $ids[] = is_int($term) ? $term : ((term_exists($term, $taxonomy)['term_id'] ?? null) ?: wp_insert_term($term, $taxonomy)['term_id']);
    }
    $GLOBALS['wp']['meta'][$id]['_terms_' . $taxonomy] = $ids;
    return $ids;
}

// Menús
function get_nav_menu_locations() { return (array) get_theme_mod('nav_menu_locations', []); }
function wp_get_nav_menu_object($menu)
{
    foreach ($GLOBALS['wp']['menus'] as $id => $name) {
        if ($id === $menu || $name === $menu) { return (object) ['term_id' => $id, 'name' => $name]; }
    }
    return false;
}
function wp_create_nav_menu($name) { $id = wp_nuevo_id(); $GLOBALS['wp']['menus'][$id] = $name; return $id; }
function wp_update_nav_menu_item($menu, $item, $args) { return wp_nuevo_id(); }

// ACF
function acf_get_local_json_files($type) { return []; }
function acf_import_internal_post_type($post, $type) {}
function acf_get_internal_post_type_posts($type) { return []; }
function acf_get_setting($name) { return null; }
function acf_update_setting($name, $value) {}
function update_field($key, $value, $target) { $GLOBALS['wp']['campos'][$target][$key] = $value; return true; }
