<?php
/*
 * Prueba de inc/seguridad.php sin WordPress: funciones de WP simuladas y cada medida revisada.
 * Uso: php seguridad.php <inc/seguridad.php generado> <prefijo>
 * Imprime JSON { passed, failures } y sale con 1 si algo falla. La corre tests/check.mjs.
 */

define('ABSPATH', __DIR__ . '/');
[, $file, $prefix] = $argv;

$failures = [];
set_error_handler(static function ($no, $message, $f, $line) {
    $GLOBALS['failures'][] = ['test' => 'aviso de PHP', 'actual' => "$message (" . basename($f) . ":$line)"];
    return true;
});

$GLOBALS['hooks'] = [];
function add_filter($hook, $cb, $priority = 10, $args = 1) { $GLOBALS['hooks'][$hook][] = [$cb, $args]; return true; }
function add_action($hook, $cb, $priority = 10, $args = 1) { return add_filter($hook, $cb, $priority, $args); }
function apply_filters($hook, $value, ...$more)
{
    foreach ($GLOBALS['hooks'][$hook] ?? [] as [$cb, $n]) {
        $value = $cb(...array_slice([$value, ...$more], 0, max(1, $n)));
    }
    return $value;
}
function do_action($hook, ...$args) { foreach ($GLOBALS['hooks'][$hook] ?? [] as [$cb]) { $cb(...$args); } }
function __return_true() { return true; }
function __return_empty_string() { return ''; }
$GLOBALS['logged'] = false;
function is_user_logged_in() { return $GLOBALS['logged']; }
function get_bloginfo($k) { return 'Demo'; }
function home_url($p = '') { return 'https://demo.test' . $p; }
class Redirigido extends Exception {}
function wp_safe_redirect($url, $code) { throw new Redirigido("$code $url"); }

require $file;

$passed = 0;
function check(string $name, $actual, $expected): void
{
    global $failures, $passed;
    if ($actual === $expected) {
        $passed++;
        return;
    }
    $failures[] = ['test' => $name, 'expected' => $expected, 'actual' => $actual];
}

$routes = ['/wp/v2/posts' => 1, '/wp/v2/users' => 1, '/wp/v2/users/(?P<id>[\d]+)' => 1, '/wp/v2/users/me' => 1];
check('usuarios: sin sesión no se listan', array_keys(apply_filters('rest_endpoints', $routes)), ['/wp/v2/posts', '/wp/v2/users/me']);
$GLOBALS['logged'] = true;
check('usuarios: con sesión (editor, admin) siguen', array_keys(apply_filters('rest_endpoints', $routes)), array_keys($routes));
$GLOBALS['logged'] = false;

$_GET['author'] = '1';
try {
    do_action('template_redirect');
    check('?author=N sin sesión redirige', 'no redirigió', '301 https://demo.test/');
} catch (Redirigido $e) {
    check('?author=N sin sesión redirige', $e->getMessage(), '301 https://demo.test/');
}
$GLOBALS['logged'] = true;
try {
    do_action('template_redirect');
    check('?author=N con sesión no redirige', true, true);
} catch (Redirigido $e) {
    check('?author=N con sesión no redirige', $e->getMessage(), 'sin redirección');
}
unset($_GET['author']);
$GLOBALS['logged'] = false;

check('oEmbed: sin el autor', apply_filters('oembed_response_data', ['title' => 'x', 'author_name' => 'admin', 'author_url' => 'https://demo.test/author/admin/']), ['title' => 'x', 'author_name' => 'Demo', 'author_url' => 'https://demo.test/']);
check('sitemap: sin usuarios', apply_filters('wp_sitemaps_add_provider', 'proveedor', 'users'), false);
check('sitemap: lo demás sigue', apply_filters('wp_sitemaps_add_provider', 'proveedor', 'posts'), 'proveedor');
check('feeds: sin versión', apply_filters('the_generator', '<generator>WordPress 7.1</generator>'), '');

check('XML-RPC: apagado', apply_filters('xmlrpc_enabled', true), false);
check('XML-RPC: sin métodos (ni pingbacks)', apply_filters('xmlrpc_methods', ['pingback.ping' => 'x', 'wp.getPosts' => 'y']), []);
check('XML-RPC: sin cabecera X-Pingback', apply_filters('wp_headers', ['X-Pingback' => 'x', 'Vary' => 'y']), ['Vary' => 'y']);
add_filter($prefix . '_xmlrpc', '__return_true'); // como lo haría un proyecto con Jetpack, en otro archivo
check('XML-RPC: el filtro lo reactiva', apply_filters('xmlrpc_methods', ['wp.getPosts' => 'y']), ['wp.getPosts' => 'y']);
check('XML-RPC: reactivado responde', apply_filters('xmlrpc_enabled', true), true);

do_action('after_setup_theme');
check('editor de archivos: bloqueado', defined('DISALLOW_FILE_EDIT') && DISALLOW_FILE_EDIT === true, true);

echo json_encode(['passed' => $passed, 'failures' => $failures], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
exit($failures ? 1 : 0);
