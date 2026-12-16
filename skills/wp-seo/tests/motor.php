<?php
/*
 * Prueba del motor de wp-seo sin WordPress: carga inc/seo/motor.php (con su config.php) con funciones de WordPress
 * y clases de Yoast simuladas, y revisa lo que suma al schema y la meta descripción de respaldo.
 * El caso del profesional reproduce la salida del schema escrito a mano en la entrega que originó la skill.
 *
 * Uso: php motor.php <raíz del tema con inc/seo instalado y generado> <prefijo>
 * Imprime JSON { passed, failures } y sale con 1 si algo falla. La corre tests/check.mjs.
 */

define('ABSPATH', __DIR__ . '/');

// Un aviso de PHP (clave que falta, variable indefinida) es una falla de la prueba.
$failures = [];
set_error_handler(static function ($no, $message, $file, $line) {
    $GLOBALS['failures'][] = ['test' => 'aviso de PHP', 'expected' => null, 'actual' => $message . ' (' . basename($file) . ':' . $line . ')'];
    return true;
});
[, $theme, $prefix] = $argv;

require __DIR__ . '/yoast-stubs.php';

$GLOBALS['filters'] = [];
$GLOBALS['page'] = [];   // condiciones de la página actual
$GLOBALS['fields'] = []; // [objeto][campo] => valor
function add_filter($hook, $callback, $priority = 10, $args = 1) { $GLOBALS['filters'][$hook][] = $callback; }
function add_action(...$args) {}
function apply($hook, $value) { foreach ($GLOBALS['filters'][$hook] ?? [] as $cb) { $value = $cb($value); } return $value; }
function get_theme_file_path($path = '') { return $GLOBALS['theme'] . $path; }
function is_admin() { return false; }
function is_front_page() { return ($GLOBALS['page']['tipo'] ?? '') === 'portada'; }
function is_home() { return false; }
function is_singular($pt = '') { $p = $GLOBALS['page']; return ($p['tipo'] ?? '') === 'single' && ($pt === '' || in_array($p['pt'], (array) $pt, true)) || ($pt === '' && ($p['tipo'] ?? '') === 'pagina'); }
function is_post_type_archive($pt = '') { return ($GLOBALS['page']['tipo'] ?? '') === 'archivo' && $GLOBALS['page']['pt'] === $pt; }
function is_category() { return false; }
function is_tag() { return false; }
function is_tax($t = '') { return false; }
function is_page_template($t = '') { return ($GLOBALS['page']['plantilla'] ?? '') === $t; }
function is_product() { return false; }
$GLOBALS['options'] = [];
function get_option($k, $d = false) { return $GLOBALS['options'][$k] ?? $d; }
function get_queried_object_id() { return $GLOBALS['page']['id'] ?? 0; }
function get_queried_object() { return null; }
function get_permalink($id = 0) { return $id === 20 ? 'https://demo.test/blog/' : 'https://demo.test/profesionales/ana-perez/'; }
function get_the_title($id = 0) { return 'Dra. Ana Pérez &amp; Asociados'; }
function has_post_thumbnail($id = 0) { return true; }
function get_the_post_thumbnail_url($id = 0, $size = '') { return 'https://demo.test/ana.webp'; }
function get_the_terms($id, $tax) { return $tax === 'area' ? [(object) ['name' => 'Depresión'], (object) ['name' => 'Ansiedad']] : false; }
function get_field($name, $objeto = false) { return $GLOBALS['fields'][$objeto === 'option' ? 'option' : 'post'][$name] ?? null; }
function wp_strip_all_tags($t, $breaks = false) { return trim(strip_tags((string) $t)); }
function sanitize_email($e) { return filter_var(trim((string) $e), FILTER_SANITIZE_EMAIL); }
function is_email($e) { return (bool) filter_var($e, FILTER_VALIDATE_EMAIL); }
function remove_accents($t) { return strtr($t, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u']); }
function esc_url_raw($u) { return $u; }
function wp_get_attachment_image_url($id, $size) { return 'https://demo.test/img-' . $id . '.webp'; }
function home_url($p = '') { return 'https://demo.test' . $p; }
function trailingslashit($u) { return rtrim($u, '/') . '/'; }
// WordPress trae estos dos aunque falte mbstring (wp-includes/compat.php).
if (!function_exists('mb_strlen')) {
    function mb_strlen($t) { return preg_match_all('/./us', (string) $t); }
}
if (!function_exists('mb_substr')) {
    function mb_substr($t, $start, $length = null) { preg_match_all('/./us', (string) $t, $m); return implode('', array_slice($m[0], $start, $length)); }
}

$GLOBALS['theme'] = $theme;
require $theme . '/inc/seo/motor.php';
$f = static fn(string $name) => $prefix . '_seo_' . $name;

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

// ---------- Lectura de campos ----------

check('recorrer: grupo y subcampo', $f('recorrer')(['cargo' => 'Psiquiatra'], ['cargo']), 'Psiquiatra');
check('recorrer: una lista por fila', $f('recorrer')(['colegiaturas' => [['registro' => 'CMP 1'], ['registro' => ''], ['registro' => 'RNE 2']]], ['colegiaturas', '*', 'registro']), ['CMP 1', 'RNE 2']);
check('recorrer: repeaters anidados se aplanan', $f('recorrer')(['grupos' => [['preguntas' => [['p' => 1]]], ['preguntas' => [['p' => 2], ['p' => 3]]]]], ['grupos', '*', 'preguntas', '*']), [['p' => 1], ['p' => 2], ['p' => 3]]);
check('recorrer: clave que falta', $f('recorrer')(['a' => 1], ['b']), null);
check('texto: sin HTML ni entidades', $f('texto')('<p>Hola&nbsp; <b>mundo</b> &amp; más</p>'), 'Hola mundo & más');
check('recortar: corta en un espacio con …', $f('recortar')(str_repeat('palabra ', 30), 30), 'palabra palabra palabra…');

// ---------- Negocio (Organization de Yoast) ----------

$GLOBALS['fields']['option']['opciones_contacto'] = [
    'telefono' => '+51 999 888 777',
    'correo' => 'contacto@demo.test',
    'direccion' => 'Av. Principal 123, Santiago de Surco 15038',
    'horario' => [['dias' => ['lunes', 'Martes', 'miércoles'], 'abre' => '09:00:00', 'cierra' => '18:00'], ['dias' => [], 'abre' => '1', 'cierra' => '2']],
];
$org = apply('wpseo_schema_organization', ['@type' => 'Organization', '@id' => 'https://demo.test/#organization', 'name' => 'Demo']);
check('negocio: suma el tipo sin quitar Organization', $org['@type'], ['Organization', 'MedicalClinic']);
check('negocio: conserva lo de Yoast', $org['name'], 'Demo');
check('negocio: teléfono', $org['telephone'], '+51 999 888 777');
check('negocio: correo', $org['email'], 'contacto@demo.test');
check('negocio: dirección separada + zona', $org['address'], ['@type' => 'PostalAddress', 'streetAddress' => 'Av. Principal 123', 'addressLocality' => 'Santiago de Surco', 'postalCode' => '15038', 'addressRegion' => 'Lima', 'addressCountry' => 'PE']);
check('negocio: horario válido solamente', $org['openingHoursSpecification'], [['@type' => 'OpeningHoursSpecification', 'dayOfWeek' => ['Monday', 'Tuesday', 'Wednesday'], 'opens' => '09:00', 'closes' => '18:00']]);
check('negocio: propiedades fijas', $org['medicalSpecialty'], 'Psychiatric');

$GLOBALS['fields']['option']['opciones_contacto'] = ['telefono' => '', 'correo' => 'no-es-correo', 'direccion' => ''];
$vacio = apply('wpseo_schema_organization', ['@type' => 'Organization']);
check('negocio: un campo vacío no se imprime', array_keys($vacio), ['@type', 'medicalSpecialty']);

// ---------- Perfil (ProfilePage + Person) ----------

$GLOBALS['page'] = ['tipo' => 'single', 'pt' => 'profesional', 'id' => 7];
$GLOBALS['fields']['post'] = [
    'profesional_perfil' => ['cargo' => 'Médica psiquiatra', 'colegiaturas' => [['registro' => 'CMP 12345'], ['registro' => 'RNE 678']]],
    'profesional_sobre' => ['biografia' => '<p>Especialista en <strong>adultos</strong>.</p>'],
];
$web = apply('wpseo_schema_webpage', ['@type' => 'WebPage', '@id' => 'https://demo.test/profesionales/ana-perez/']);
check('perfil: WebPage suma ProfilePage', $web['@type'], ['WebPage', 'ProfilePage']);
check('perfil: mainEntity apunta a la persona', $web['mainEntity'], ['@id' => 'https://demo.test/profesionales/ana-perez/#person']);

$pieces = apply('wpseo_schema_graph_pieces', []);
$pieza = $pieces[0];
$pieza->context = (object) ['site_url' => 'https://demo.test/'];
check('perfil: la pieza se necesita', $pieza->is_needed(), true);
check('perfil: nodo Person como el de la entrega original', $pieza->generate(), [
    '@type' => 'Person',
    '@id' => 'https://demo.test/profesionales/ana-perez/#person',
    'name' => 'Dra. Ana Pérez & Asociados',
    'url' => 'https://demo.test/profesionales/ana-perez/',
    'image' => 'https://demo.test/ana.webp',
    'description' => 'Especialista en adultos.',
    'worksFor' => ['@id' => 'https://demo.test/#organization'],
    'jobTitle' => 'Médica psiquiatra',
    'knowsAbout' => ['Depresión', 'Ansiedad'],
    'hasCredential' => [
        ['@type' => 'EducationalOccupationalCredential', 'credentialCategory' => 'license', 'name' => 'CMP 12345'],
        ['@type' => 'EducationalOccupationalCredential', 'credentialCategory' => 'license', 'name' => 'RNE 678'],
    ],
]);
check('perfil: descripción de respaldo si la caja está vacía', apply('wpseo_metadesc', ''), 'Especialista en adultos.');
check('perfil: lo escrito a mano gana', apply('wpseo_metadesc', 'Escrita a mano'), 'Escrita a mano');
check('perfil: también para Open Graph', apply('wpseo_opengraph_desc', ''), 'Especialista en adultos.');

// ---------- FAQ ----------

$GLOBALS['page'] = ['tipo' => 'pagina', 'plantilla' => 'pages/template-faq.php', 'id' => 9];
$GLOBALS['fields']['post'] = ['faq_preguntas' => ['grupos' => [
    ['titulo' => 'Citas', 'preguntas' => [['pregunta' => '¿Cómo agendo?', 'respuesta' => 'Por <b>WhatsApp</b>.'], ['pregunta' => 'Sin respuesta', 'respuesta' => '']]],
    ['titulo' => 'Pagos', 'preguntas' => [['pregunta' => '¿Aceptan tarjeta?', 'respuesta' => 'Sí.']]],
]]];
$faq = apply('wpseo_schema_webpage', ['@type' => 'WebPage']);
check('faq: suma FAQPage', $faq['@type'], ['WebPage', 'FAQPage']);
check('faq: solo preguntas con respuesta', array_column($faq['mainEntity'], 'name'), ['¿Cómo agendo?', '¿Aceptan tarjeta?']);
check('faq: respuesta en texto plano', $faq['mainEntity'][0]['acceptedAnswer'], ['@type' => 'Answer', 'text' => 'Por WhatsApp.']);
$GLOBALS['fields']['post'] = ['faq_preguntas' => ['grupos' => []]];
check('faq: sin preguntas no hay FAQPage', apply('wpseo_schema_webpage', ['@type' => 'WebPage']), ['@type' => 'WebPage']);

// ---------- Página sin config ----------

$GLOBALS['page'] = ['tipo' => 'pagina', 'plantilla' => 'pages/otra.php', 'id' => 3];
check('otra página: el WebPage queda igual', apply('wpseo_schema_webpage', ['@type' => 'WebPage', 'name' => 'x']), ['@type' => 'WebPage', 'name' => 'x']);
check('otra página: sin descripción de respaldo', apply('wpseo_metadesc', ''), '');

// ---------- Herramientas › SEO del tema: nunca pisa lo editado a mano ----------

define('WPSEO_VERSION', '28.9');
class WPSEO_Options
{
    public static $valores = [];
    public static $defaults = ['title-profesional' => '%%title%% %%page%% %%sep%% %%sitename%%', 'title-ptarchive-servicio' => '%%pt_plural%% Archivo %%page%% %%sep%% %%sitename%%'];
    public static function get($k, $d = null) { return self::$valores[$k] ?? $d; }
    public static function get_default($grupo, $k) { return self::$defaults[$k] ?? null; }
    public static function set($k, $v) { self::$valores[$k] = $v; }
}
function add_management_page(...$a) {}
function __($t, $d = '') { return $t; }
function post_type_exists($pt) { return in_array($pt, ['post', 'page', 'profesional', 'servicio'], true); }
function get_post_type_object($pt) { return post_type_exists($pt) ? (object) ['has_archive' => in_array($pt, ['profesional', 'servicio'], true)] : null; }
function is_post_type_viewable($o) { return true; }
function taxonomy_exists($t) { return in_array($t, ['category', 'post_tag', 'area', 'categoria_servicio'], true); }
function is_taxonomy_viewable($t) { return $t !== 'area'; } // como un override publicly_queryable => false
function wp_parse_url($u, $c = -1) { return parse_url($u, $c); }
function url_to_postid($u) { return str_ends_with($u, '/contacto/') ? 12 : 0; }
function get_post_types($a = []) { return ['profesional' => 'profesional', 'servicio' => 'servicio']; }
function get_post_type_archive_link($pt) { return 'https://demo.test/' . ($pt === 'profesional' ? 'profesionales' : 'servicios') . '/'; }
function untrailingslashit($u) { return rtrim($u, '/'); }
function sanitize_title($t) { return trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($t)), '-'); }
$GLOBALS['meta'] = [12 => ['_yoast_wpseo_focuskw' => 'escrita a mano']];
function get_post_meta($id, $k, $single = false) { return $GLOBALS['meta'][$id][$k] ?? ''; }
// Términos: ansiedad (categoria_servicio, se indexa) y depresion (area, noindex y sin página propia).
$GLOBALS['terminos'] = [
    'categoria_servicio' => ['ansiedad' => (object) ['term_id' => 31, 'taxonomy' => 'categoria_servicio', 'slug' => 'ansiedad']],
    'area' => ['depresion' => (object) ['term_id' => 41, 'taxonomy' => 'area', 'slug' => 'depresion']],
];
function get_taxonomies($a = [], $o = 'names') { return ['category' => 'category', 'post_tag' => 'post_tag', 'area' => 'area', 'categoria_servicio' => 'categoria_servicio']; }
function get_term_by($campo, $valor, $tax) { return $GLOBALS['terminos'][$tax][$valor] ?? false; }
function get_term_link($t) { return 'https://demo.test/' . str_replace('_', '-', $t->taxonomy) . '/' . $t->slug . '/'; }
function is_wp_error($x) { return false; }
// Como Yoast 29 (inc/options/class-wpseo-taxonomy-meta.php): cada guardado rearma la ficha entera del término con solo
// lo que recibe (validate_term_meta_data no conserva título, descripción, frase clave ni canónica) y guarda lo que no es
// el valor por defecto. get_term_meta sin $meta devuelve la ficha completa con los valores por defecto.
class WPSEO_Taxonomy_Meta
{
    public static $defaults = ['wpseo_title' => '', 'wpseo_desc' => '', 'wpseo_canonical' => '', 'wpseo_focuskw' => '', 'wpseo_focuskeywords' => '[]'];
    public static $meta = ['categoria_servicio' => [31 => ['wpseo_title' => 'Ansiedad a mano - Demo', 'wpseo_canonical' => 'https://demo.test/canonica-a-mano/']]];
    public static function get_term_meta($term, $tax, $meta = null)
    {
        $ficha = array_merge(self::$defaults, self::$meta[$tax][(int) $term] ?? []);
        return $meta === null ? $ficha : ($ficha['wpseo_' . $meta] ?? false);
    }
    public static function set_values($id, $tax, array $valores)
    {
        $limpio = [];
        foreach (self::$defaults as $k => $d) {
            $limpio[$k] = isset($valores[$k]) && is_string($valores[$k]) ? $valores[$k] : $d;
        }
        self::$meta[$tax][$id] = array_diff_assoc($limpio, self::$defaults);
    }
    public static function set_value($id, $tax, $clave, $valor) { self::set_values($id, $tax, [$clave => $valor]); }
}
function update_post_meta($id, $k, $v) { $GLOBALS['meta'][$id][$k] = $v; }
function wp_slash($v) { return $v; }
function update_option($k, $v, $autoload = null) { $GLOBALS['options'][$k] = $v; return true; }
require $theme . '/inc/seo/admin.php';

WPSEO_Options::$valores = [
    'title-profesional' => '%%title%% %%page%% %%sep%% %%sitename%%',  // predeterminado de Yoast
    'title-ptarchive-servicio' => 'Servicios a mano - Demo',            // editado a mano
    'disable-author' => true,                                            // ya está
    'title-ptarchive-profesional' => 'Lo que aplicó la pantalla antes',  // aplicado antes
];
$GLOBALS['options'][$prefix . '_seo_aplicado'] = ['opcion:wpseo_titles:title-ptarchive-profesional' => 'Lo que aplicó la pantalla antes'];
$GLOBALS['options']['page_on_front'] = 0;
$GLOBALS['options']['page_for_posts'] = 20; // Ajustes › Lectura › Página de entradas: /blog/
$config = &$GLOBALS['options']; // (sin uso: la config sale del archivo generado)
$plan = array_column($f('plan')(), 'estado', 'id');
check('admin: el valor predeterminado de Yoast se cambia', $plan['opcion:wpseo_titles:title-profesional'] ?? null, 'cambia');
check('admin: lo editado a mano no viene marcado', $plan['opcion:wpseo_titles:title-ptarchive-servicio'] ?? null, 'editado');
check('admin: lo que ya está queda igual', $plan['opcion:wpseo_titles:disable-author'] ?? null, 'igual');
check('admin: lo que aplicó la pantalla antes se puede actualizar', $plan['opcion:wpseo_titles:title-ptarchive-profesional'] ?? null, 'cambia');
check('admin: taxonomía sin página propia no aplica', $plan['opcion:wpseo_titles:noindex-tax-area'] ?? null, 'no aplica');
check('admin: una opción vacía se cambia', $plan['opcion:wpseo:enable_llms_txt'] ?? null, 'cambia');
check('admin: una URL que no existe no aplica', $plan['ninguno:no-existe'] ?? null, 'no aplica');
check('admin: un archivo del inventario va a la plantilla del archivo', isset($plan['opcion:wpseo_titles:metadesc-ptarchive-profesional']), true);
check('admin: la página de entradas se reconoce (url_to_postid da 0)', $plan['meta:20:_yoast_wpseo_focuskw'] ?? null, 'cambia');
check('admin: la página de entradas recibe título y descripción', [$plan['meta:20:_yoast_wpseo_title'] ?? null, $plan['meta:20:_yoast_wpseo_metadesc'] ?? null], ['cambia', 'cambia']);
check('admin: un término vacío se cambia', $plan['termino:categoria_servicio:31:focuskw'] ?? null, 'cambia');
check('admin: el título del término editado a mano no viene marcado', $plan['termino:categoria_servicio:31:title'] ?? null, 'editado');
check('admin: la descripción del término se cambia', $plan['termino:categoria_servicio:31:desc'] ?? null, 'cambia');
check('admin: un término de una taxonomía noindex no aplica', $plan['ninguno:area-depresion'] ?? null, 'no aplica');
// El Yoast simulado borra como el real: guardar un dato suelto vacía los demás (así falló la 1.1.0).
$antes = WPSEO_Taxonomy_Meta::$meta;
WPSEO_Taxonomy_Meta::set_value(99, 'categoria_servicio', 'wpseo_focuskw', 'uno');
WPSEO_Taxonomy_Meta::set_value(99, 'categoria_servicio', 'wpseo_desc', 'dos');
check('yoast simulado: un guardado suelto borra lo anterior, como Yoast', WPSEO_Taxonomy_Meta::get_term_meta(99, 'categoria_servicio', 'focuskw'), '');
WPSEO_Taxonomy_Meta::$meta = $antes;

// Aplicar los tres datos del término (el título editado a mano, marcado a propósito) en una sola pasada.
$total = $f('aplicar_marcados')(['termino:categoria_servicio:31:focuskw', 'termino:categoria_servicio:31:title', 'termino:categoria_servicio:31:desc']);
check('aplicar: cuenta los tres datos del término', $total, 3);
check('aplicar: sobreviven la frase clave, el título y la descripción', [
    WPSEO_Taxonomy_Meta::get_term_meta(31, 'categoria_servicio', 'focuskw'),
    WPSEO_Taxonomy_Meta::get_term_meta(31, 'categoria_servicio', 'title'),
    WPSEO_Taxonomy_Meta::get_term_meta(31, 'categoria_servicio', 'desc'),
], ['tratamiento de ansiedad en lima', 'Tratamiento de ansiedad en Lima - Demo', 'Servicios para la ansiedad.']);
check('aplicar: no borra lo que el término ya tenía (canónica)', WPSEO_Taxonomy_Meta::get_term_meta(31, 'categoria_servicio', 'canonical'), 'https://demo.test/canonica-a-mano/');
check('aplicar: no toca lo que no se marcó', $GLOBALS['meta'][20] ?? [], []);
$plan = array_column($f('plan')(), 'estado', 'id');
check('admin: el término ya aplicado queda igual', [$plan['termino:categoria_servicio:31:focuskw'] ?? null, $plan['termino:categoria_servicio:31:title'] ?? null, $plan['termino:categoria_servicio:31:desc'] ?? null], ['igual', 'igual', 'igual']);
$f('aplicar_marcados')(['termino:categoria_servicio:31:desc']);
check('aplicar otra vez no borra nada', WPSEO_Taxonomy_Meta::get_term_meta(31, 'categoria_servicio', 'focuskw'), 'tratamiento de ansiedad en lima');
$texto = array_column($f('plan')(), 'nombre', 'id');
check('admin: la fila noindex dice por qué', $texto['ninguno:area-depresion'] ?? null, '/area/depresion/ · la taxonomía area no se indexa (noindex)');

echo json_encode(['passed' => $passed, 'failures' => $failures], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
exit($failures ? 1 : 0);
