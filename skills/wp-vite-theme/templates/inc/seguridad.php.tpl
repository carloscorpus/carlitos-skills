<?php
defined('ABSPATH') || exit;

/*
 * Endurecimiento base: cierra lo que expone datos o abre ataques sin cambiar nada de lo que ve la visita, el admin,
 * el editor ni la API pública de contenido (entradas, páginas y tipos de contenido siguen en /wp-json/wp/v2/).
 * Cada medida dice por qué. Si un plugin del proyecto necesita algo de esto, usa el filtro indicado.
 */

// 1. Usuarios en la API REST: /wp-json/wp/v2/users mostraba a cualquiera el usuario (slug) del administrador, la
//    mitad de un intento de acceso. Se quita solo sin sesión: el editor de bloques y el admin piden usuarios con
//    sesión (y nonce), así que siguen funcionando. /wp/v2/users/me exige sesión de todos modos.
add_filter('rest_endpoints', static function (array $endpoints): array {
    if (is_user_logged_in()) {
        return $endpoints;
    }
    unset($endpoints['/wp/v2/users'], $endpoints['/wp/v2/users/(?P<id>[\d]+)']);
    return $endpoints;
});

// 2. Enumeración por ?author=1, 2, 3…: WordPress redirige a /author/<usuario>/ y revela el usuario. Sin sesión, esa
//    consulta va a la portada. Los archivos de autor con su URL normal no se tocan (Yoast los desactiva si se pide).
add_action('template_redirect', static function (): void {
    if (!is_user_logged_in() && isset($_GET['author'])) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- solo se lee para redirigir.
        wp_safe_redirect(home_url('/'), 301);
        exit;
    }
}, 1);

// 3. oEmbed: al incrustar un enlace del sitio en otra web, WordPress publica el nombre y la URL de autor del post.
//    Se reemplazan por el nombre y la URL del sitio (lo mismo que WordPress usa cuando no hay autor).
add_filter('oembed_response_data', static function (array $data): array {
    if (isset($data['author_name'])) {
        $data['author_name'] = get_bloginfo('name');
        $data['author_url'] = home_url('/');
    }
    return $data;
});

// 4. El sitemap de WordPress (wp-sitemap.xml) lista los usuarios con sus URLs de autor. Sin ese listado; las páginas y
//    entradas siguen en el sitemap. Con Yoast activo, su sitemap reemplaza al de WordPress.
add_filter('wp_sitemaps_add_provider', static function ($provider, string $name) {
    return $name === 'users' ? false : $provider;
}, 10, 2);

// 5. Versión de WordPress: cleanup.php la quita del <head>; esto la quita también de los feeds RSS.
add_filter('the_generator', '__return_empty_string');

// 6. XML-RPC (xmlrpc.php): protocolo viejo que hoy casi solo se usa para adivinar contraseñas en lote
//    (system.multicall) y para pingbacks de spam. Desactivado: sin métodos, sin pingbacks y sin la cabecera
//    X-Pingback. Jetpack y la app móvil de WordPress lo usan: en ese proyecto, reactívalo con
//    add_filter('{{PREFIX}}_xmlrpc', '__return_true');   (en un archivo de inc/ o en un plugin)
//    Para que xmlrpc.php ni siquiera responda, bloquéalo también en el servidor (hosting, .htaccess o Nginx).
function {{PREFIX}}_xmlrpc_activo(): bool
{
    return (bool) apply_filters('{{PREFIX}}_xmlrpc', false);
}
add_filter('xmlrpc_enabled', static fn($activo) => {{PREFIX}}_xmlrpc_activo() ? $activo : false);
add_filter('xmlrpc_methods', static fn($metodos) => {{PREFIX}}_xmlrpc_activo() ? $metodos : []);
add_filter('wp_headers', static function ($headers) {
    if (is_array($headers) && !{{PREFIX}}_xmlrpc_activo()) {
        unset($headers['X-Pingback']);
    }
    return $headers;
});

// 7. Editor de archivos del admin (Apariencia › Editor de archivos de temas, Plugins › Editor): permite cambiar
//    PHP desde el navegador; si alguien entra al admin, ejecuta código. Lo recomienda la guía de seguridad de
//    WordPress. El tema se edita en el proyecto, nunca en producción. Para reactivarlo:
//    add_filter('{{PREFIX}}_editor_de_archivos', '__return_true'); (o DISALLOW_FILE_EDIT en wp-config.php).
add_action('after_setup_theme', static function (): void {
    if (!defined('DISALLOW_FILE_EDIT') && !apply_filters('{{PREFIX}}_editor_de_archivos', false)) {
        define('DISALLOW_FILE_EDIT', true);
    }
}, 99);
