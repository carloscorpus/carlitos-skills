<?php
/*
 * Prueba del motor de wp-query sin WordPress: carga inc/query/motor.php con funciones de WP simuladas y revisa
 * la lectura del pedido (lista blanca) y el armado de la consulta. Sin dependencias.
 *
 * Uso: php motor.php <motor.php instalado> <definición inc/query/producto.php> <definición inc/query/post.php>
 * Imprime JSON { passed, failures } y sale con 1 si algo falla. La corre tests/check.mjs.
 */

define('ABSPATH', __DIR__ . '/');
define('HOUR_IN_SECONDS', 3600);

function add_action(...$args) {}
function add_filter(...$args) {}
function get_option($name) { return $name === 'blog_charset' ? 'UTF-8' : false; }
function get_theme_file_path($path = '') { return sys_get_temp_dir() . '/wp-query-sin-definiciones/' . ltrim($path, '/'); }
function wp_unslash($value) { return is_string($value) ? stripslashes($value) : $value; }
function sanitize_text_field($value) { return trim(preg_replace('/[\r\n\t ]+/', ' ', strip_tags((string) $value))); }
// Como el de WordPress para una clave: quita el parámetro y el "?" que sobre, conserva el resto y el ancla. Igual
// que WordPress (wp_parse_str + build_query), decodifica cada clave una vez y la vuelve a escribir sin codificar.
function remove_query_arg($key, $url) {
    [$url, $frag] = array_pad(explode('#', $url, 2), 2, null);
    [$base, $query] = array_pad(explode('?', $url, 2), 2, '');
    $parts = [];
    foreach ($query === '' ? [] : explode('&', $query) as $pair) {
        $kv = explode('=', $pair, 2);
        $name = urldecode($kv[0]);
        if ($name !== $key) {
            $parts[] = $name . (isset($kv[1]) ? '=' . $kv[1] : '');
        }
    }
    return $base . ($parts ? '?' . implode('&', $parts) : '') . ($frag !== null ? '#' . $frag : '');
}
// Como el de WordPress para mostrar en HTML: sin caracteres fuera de la lista (comillas, espacios, tabuladores), & y '
// como entidades.
function esc_url($url) {
    if ($url === '') {
        return '';
    }
    $url = str_replace(' ', '%20', ltrim((string) $url));
    $url = preg_replace('|[^a-z0-9-~+_.?#=!&;,/:%@$\|*\'()\[\]\x80-\xff]|i', '', $url);
    $url = str_replace(['&#038;', '&amp;'], '&', $url);
    return str_replace(['&', "'"], ['&#038;', '&#039;'], $url);
}

[, $motorFile, $productoFile, $postFile] = $argv;
require $motorFile;
$producto = require $productoFile;
$post = require $postFile;

$failures = [];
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

$terms = ['categoria_producto' => ['sillas', 'mesas'], 'category' => ['noticias']];
$termOk = function ($taxonomy, $slug) use ($terms) {
    return in_array($slug, $terms[$taxonomy] ?? [], true);
};
$request = function (array $def, array $get, $bounds = null) use ($termOk) {
    return demo_query_request($def, $get, $termOk, $bounds);
};

// ---------- Lista blanca ----------

check('sin parámetros no hay filtros activos', $request($producto, []), []);
check('ignora parámetros que no son filtros', $request($producto, ['s' => 'x', 'p' => '3', 'foo' => 'bar']), []);
check('taxonomía con coma', $request($producto, ['categoria' => 'sillas,mesas'])['categoria'] ?? null, ['sillas', 'mesas']);
check('taxonomía con []', $request($producto, ['categoria' => ['sillas', 'mesas', 'sillas']])['categoria'] ?? null, ['sillas', 'mesas']);
check('taxonomía descarta términos que no existen', $request($producto, ['categoria' => 'sillas,<b>x</b>,sofas'])['categoria'] ?? null, ['sillas']);
check('taxonomía sin términos válidos no filtra', array_key_exists('categoria', $request($producto, ['categoria' => 'sofas'])), false);
check('taxonomía de un solo valor se queda con el primero', $request($post, ['tema' => 'noticias,otra'])['tema'] ?? null, ['noticias']);
check('opciones solo claves conocidas', $request($producto, ['material' => 'madera,plastico,metal'])['material'] ?? null, ['madera', 'metal']);
check('checkbox con clave de acento', $request($producto, ['colores' => 'cafe_claro'])['colores'] ?? null, ['cafe_claro']);
check('true_false solo acepta 1', $request($producto, ['destacado' => 'si']), []);
check('true_false con 1', $request($producto, ['destacado' => '1'])['destacado'] ?? null, ['1']);
check('rango min y max', $request($producto, ['precio_min' => '100', 'precio_max' => '300'])['precio'] ?? null, ['min' => 100.0, 'max' => 300.0]);
check('rango invertido se ordena', $request($producto, ['precio_min' => '300', 'precio_max' => '100'])['precio'] ?? null, ['min' => 100.0, 'max' => 300.0]);
check('rango en un solo parámetro', $request($producto, ['precio' => '50-80'])['precio'] ?? null, ['min' => 50.0, 'max' => 80.0]);
check('rango no numérico no filtra', $request($producto, ['precio_min' => 'abc', 'precio_max' => '1;DROP']), []);
$bounds = function () { return ['min' => 20.0, 'max' => 500.0]; };
check('rango igual a los límites no filtra', $request($producto, ['precio_min' => '0', 'precio_max' => '900'], $bounds), []);
check('rango se limita a los reales', $request($producto, ['precio_min' => '50', 'precio_max' => '900'], $bounds)['precio'] ?? null, ['min' => 50.0, 'max' => null]);
check('fecha por año', $request($post, ['anio' => '2024'])['anio'] ?? null, ['anio' => 2024, 'mes' => null]);
check('fecha por año y mes', $request($post, ['anio' => '2024-05'])['anio'] ?? null, ['anio' => 2024, 'mes' => 5]);
check('fecha inválida no filtra', $request($post, ['anio' => '2024-13']), []);
check('fecha desde/hasta', $request($post, ['anio_desde' => '2024-02-30', 'anio_hasta' => '2024-03-10'])['anio'] ?? null, ['desde' => null, 'hasta' => '2024-03-10']);
check('búsqueda limpia y corta', strlen($request($producto, ['q' => '  <script>x</script>' . str_repeat('a', 300)])['q'] ?? ''), 100);
check('búsqueda vacía no filtra', $request($producto, ['q' => '   ']), []);
check('orden conocido', $request($producto, ['orden' => 'precio-desc'])['orden'] ?? null, 'precio-desc');
check('orden desconocido no filtra', $request($producto, ['orden' => 'rand']), []);

// ---------- Consulta ----------

$args = demo_query_args($producto, $request($producto, ['categoria' => 'sillas,mesas', 'material' => 'madera', 'precio_min' => '100', 'precio_max' => '300']));
check('taxonomía con O', $args['tax_query'][0]['operator'] ?? null, 'IN');
check('taxonomía por slug', $args['tax_query'][0]['terms'] ?? null, ['sillas', 'mesas']);
check('select con un valor usa =', $args['meta_query'][1], ['key' => 'producto_ficha_material', 'value' => 'madera', 'compare' => '=']);
check('rango usa BETWEEN', $args['meta_query'][0]['compare'] ?? null, 'BETWEEN');
check('filtros distintos con Y', $args['meta_query']['relation'] ?? null, 'AND');

$args = demo_query_args($producto, $request($producto, ['material' => 'madera,metal']));
check('select con "sí (y)" y dos valores no da resultados', $args['post__in'] ?? null, [0]);

$args = demo_query_args($producto, $request($producto, ['colores' => 'negro,blanco']));
check('checkbox usa LIKE con comillas', $args['meta_query'][0][0], ['key' => 'producto_ficha_colores', 'value' => '"negro"', 'compare' => 'LIKE']);
check('checkbox con "sí (o)" une con OR', $args['meta_query'][0]['relation'] ?? null, 'OR');

$args = demo_query_args($producto, $request($producto, ['destacado' => '1']));
check('true_false = 1', $args['meta_query'][0], ['key' => 'producto_ficha_destacado', 'value' => '1', 'compare' => '=']);

$args = demo_query_args($producto, $request($producto, ['orden' => 'precio-asc']));
check('orden por campo con cláusula con nombre', array_keys($args['orderby']), ['orden_valor', 'date']);
check('orden por campo no excluye los que no lo tienen', $args['meta_query']['orden_campo']['relation'] ?? null, 'OR');

$args = demo_query_args($producto, []);
check('sin orden elegido usa el primero del spec', $args['orderby'] ?? null, ['date' => 'DESC']);

$args = demo_query_args($producto, $request($producto, ['q' => 'silla', 'orden' => 'az']));
check('búsqueda va en s', $args['s'] ?? null, 'silla');
check('orden az', $args['orderby'] ?? null, ['title' => 'ASC', 'date' => 'DESC']);

$args = demo_query_args($post, $request($post, ['anio' => '2024-02']));
check('fecha por mes en date_query', $args['date_query'][0] ?? null, ['inclusive' => true, 'after' => '2024-02-01', 'before' => '2024-02-29 23:59:59']);

$activos = $request($producto, ['categoria' => 'sillas', 'material' => 'madera']);
$args = demo_query_args($producto, $activos, 'categoria');
check('conteo dinámico deja fuera su propio filtro', isset($args['tax_query']), false);
check('conteo dinámico mantiene los demás', $args['meta_query'][0]['key'] ?? null, 'producto_ficha_material');

check('URL con varios valores separados por coma', demo_query_url_args($producto, $activos), ['categoria' => 'sillas', 'material' => 'madera']);
check('URL de rango', demo_query_url_args($producto, $request($producto, ['precio' => '10-20'])), ['precio_min' => '10', 'precio_max' => '20']);

// ---------- Pedido parcial: parámetro reservado ----------

check('el parámetro reservado es _wpq', demo_query_param(), '_wpq');
check('el parámetro reservado no es un filtro', $request($producto, ['_wpq' => '1', 'categoria' => 'sillas']), ['categoria' => ['sillas']]);
$_GET = [];
$_SERVER['HTTP_X_WP_QUERY'] = '';
check('una página normal no es parcial', demo_query_is_partial(), false);
$_GET = ['_wpq' => '1'];
check('con _wpq es parcial', demo_query_is_partial(), true);
$_SERVER['HTTP_X_WP_QUERY'] = '1';
check('con _wpq y la cabecera es parcial', demo_query_is_partial(), true);
$_GET = [];
check('con el encabezado solo no es parcial (JS anterior)', demo_query_is_partial(), false);
$_GET = ['categoria' => 'sillas'];
check('la cabecera sola en la URL normal no es parcial', demo_query_is_partial(), false);
$_GET = [];
unset($_SERVER['HTTP_X_WP_QUERY']);
check('URL sin el parámetro', demo_query_clean_url('https://demo.test/productos/?categoria=sillas,mesas&_wpq=1'), 'https://demo.test/productos/?categoria=sillas,mesas');
check('URL con el parámetro primero', demo_query_clean_url('https://demo.test/productos/page/2/?_wpq=1&q=silla'), 'https://demo.test/productos/page/2/?q=silla');
check('URL con el parámetro solo', demo_query_clean_url('https://demo.test/productos/?_wpq=1'), 'https://demo.test/productos/');
check('URL sin el parámetro no cambia', demo_query_clean_url('https://demo.test/productos/?q=_wpq'), 'https://demo.test/productos/?q=_wpq');
$zona = '<nav><a class="page-numbers" href="https://demo.test/productos/page/2/?categoria=sillas&#038;_wpq=1">2</a>'
    . "<a href='/productos/?_wpq=1&amp;q=x'>x</a><form action=\"/productos/?_wpq=1\"></form><a href=\"/otra/\">o</a></nav>";
check('HTML de una zona sin el parámetro', demo_query_clean_html($zona),
    '<nav><a class="page-numbers" href="https://demo.test/productos/page/2/?categoria=sillas">2</a>'
    . "<a href='/productos/?q=x'>x</a><form action=\"/productos/\"></form><a href=\"/otra/\">o</a></nav>");
check('HTML con varios parámetros conserva el &#038;', demo_query_clean_html('<a href="/p/?a=1&#038;_wpq=1&#038;b=2">p</a>'), '<a href="/p/?a=1&#038;b=2">p</a>');
check('URL con el parámetro codificado (%5Fwpq)', demo_query_clean_url('/p/?a=1&%5Fwpq=1'), '/p/?a=1');

// ---------- Seguridad: claves que contienen "_wpq" (XSS reflejado, 1.2.4) ----------

$evil = "x_wpq\"\tonmouseover=alert(1)\ty";
$encode = function (string $s, int $times) {
    for ($i = 0; $i < $times; $i++) {
        $s = rawurlencode($s);
    }
    return $s;
};
// Sin el _wpq real no se toca nada.
check('clave x_wpq sin _wpq: URL sin cambios', demo_query_clean_url('/p/?x_wpq=1&q=a'), '/p/?x_wpq=1&q=a');
check('clave x_wpq sin _wpq: HTML sin cambios', demo_query_clean_html('<a href="/p/?x_wpq=1&#038;q=a">2</a>'), '<a href="/p/?x_wpq=1&#038;q=a">2</a>');
$unaVez = '/p/?' . $encode($evil, 1) . '=1&#038;_wpq=1';
check('clave maliciosa codificada sin _wpq: HTML sin cambios', demo_query_clean_html('<a href="/p/?' . $encode($evil, 1) . '=1">2</a>'), '<a href="/p/?' . $encode($evil, 1) . '=1">2</a>');
// Con el _wpq real: se quita y el href sale con esc_url, sin comillas crudas ni espacios.
$salida = demo_query_clean_html('<a href="' . $unaVez . '">2</a>');
$limpia = demo_query_clean_url(str_replace('&#038;', '&', $unaVez));
check('clave maliciosa + _wpq: href igual a esc_url de la URL limpia', $salida, '<a href="' . esc_url($limpia) . '">2</a>');
check('clave maliciosa + _wpq: sin comillas, espacios ni tabuladores en el href', preg_match('/^<a href="[^"\s\']*">2<\/a>$/', $salida), 1);
check('clave maliciosa + _wpq: la URL limpia no decodifica la clave', strpos($limpia, '"'), false);
// La paginación pasa la URL por varios filtros: la clave no se decodifica en ninguna pasada.
$url = '/p/?' . $encode($evil, 9) . '=1&_wpq=1';
for ($i = 0; $i < 9; $i++) {
    $url = demo_query_clean_url($url);
}
check('varias pasadas de clean_url: quita solo _wpq y deja la clave igual', $url, '/p/?' . $encode($evil, 9) . '=1');
$salida = demo_query_clean_html('<a href="' . str_replace('&', '&#038;', $url) . '&#038;_wpq=1">2</a>');
check('varias pasadas + clean_html: sin comillas, espacios ni tabuladores', preg_match('/^<a href="[^"\s\']*">2<\/a>$/', $salida), 1);

// ---------- Datos del <head> en la respuesta parcial ----------

$page = function (string $head) { return '<!doctype html><html><head><title>x</title>' . $head . '</head><body><meta name="description" content="del cuerpo"></body></html>'; };
check('head: con canonical, robots y datos de compartir', demo_query_head($page(
    "<meta name='robots' content='index, follow' />"
    . '<link rel="canonical" href="https://demo.test/tag/viajes/" /><meta property="og:url" content="https://demo.test/tag/viajes/">'
    . '<meta name="twitter:title" content="Viajes"><meta name="twitter:card" content="summary"><link rel="next" href="/page/2/">'
)), ['robots' => 'index, follow', 'canonical' => 'https://demo.test/tag/viajes/', 'og:url' => 'https://demo.test/tag/viajes/', 'twitter:title' => 'Viajes']);
check('head: sin canonical (Yoast en una página noindex)', demo_query_head($page("<meta name='robots' content='noindex, follow' />")), ['robots' => 'noindex, follow']);
check('head: comillas y tildes sin entidades', demo_query_head($page(
    '<meta name="description" content="Sue&ntilde;o &quot;f&aacute;cil&quot; &#8211; mam&#225; &amp; beb&eacute;, aquí > allá">'
    . "<meta property='og:title' content='Dijo \"hola\" y s&#039;adi&oacute;'>"
)), ['description' => 'Sueño "fácil" – mamá & bebé, aquí > allá', 'og:title' => 'Dijo "hola" y s\'adió']);
check('head: una entidad se decodifica una sola vez', demo_query_head($page('<meta name="description" content="&amp;lt;b&amp;gt;">')), ['description' => '&lt;b&gt;']);
check('head: URLs sin _wpq', demo_query_head($page(
    '<link rel="canonical" href="https://demo.test/p/?a=1&#038;_wpq=1"><meta property="og:url" content="https://demo.test/p/?_wpq=1&amp;b=2">'
)), ['canonical' => 'https://demo.test/p/?a=1', 'og:url' => 'https://demo.test/p/?b=2']);
check('head: un texto con _wpq no es una URL', demo_query_head($page('<meta name="description" content="¿Qué es ?_wpq=1?">')), ['description' => '¿Qué es ?_wpq=1?']);
check('head: otro orden de atributos, mayúsculas, sin comillas y name en og', demo_query_head($page(
    '<META content="uno" NAME="Description"><link href=https://demo.test/a/ rel=canonical><meta content="t" name="og:title">'
)), ['description' => 'uno', 'canonical' => 'https://demo.test/a/', 'og:title' => 't']);
check('head: la primera de las repetidas', demo_query_head($page('<meta property="og:image" content="/1.png"><meta property="og:image" content="/2.png">')), ['og:image' => '/1.png']);
check('head: ignora comentarios, scripts y el cuerpo', demo_query_head($page(
    '<!-- <meta name="description" content="comentada"> --><script>var a = \'</head><meta name="description" content="script">\';</script>'
)), []);
check('head: sin <head> no hay datos', demo_query_head('<div data-query="resultados"></div>'), null);
$evilHead = demo_query_head($page('<link rel="canonical" href="' . esc_url('/p/?' . $encode($evil, 2) . '=1&_wpq=1') . '">'));
check('head: clave maliciosa + _wpq no se decodifica', $evilHead, ['canonical' => '/p/?' . $encode($evil, 2) . '=1']);

// ---------- Zonas de la respuesta parcial ----------

$html = '<html><body><header><div class="x">menú</div></header>'
    . '<form method="get" data-query="filtros" class="f"><div><div>a</div></div><input name="q"></form>'
    . "<section class='grid' data-query='resultados'><div><article>1</article></div><div><article>2</article></div></section>"
    . '<div data-query="paginacion"><nav aria-label="Paginación"><a href="/p/2/" data-query-mas>Más</a></nav></div>'
    . '<p data-query="total">2 resultados</p><p data-query="total">otra</p></body></html>';
$zones = demo_query_zones($html);
check('zonas encontradas', array_keys($zones), ['filtros', 'resultados', 'paginacion', 'total']);
check('zona con etiquetas iguales anidadas', $zones['filtros'], '<form method="get" data-query="filtros" class="f"><div><div>a</div></div><input name="q"></form>');
check('zona con comillas simples', $zones['resultados'], "<section class='grid' data-query='resultados'><div><article>1</article></div><div><article>2</article></div></section>");
check('zona div con divs dentro', $zones['paginacion'], '<div data-query="paginacion"><nav aria-label="Paginación"><a href="/p/2/" data-query-mas>Más</a></nav></div>');
check('una zona repetida se toma la primera', $zones['total'], '<p data-query="total">2 resultados</p>');
check('data-query-mas no es una zona', isset($zones['mas']), false);
check('sin zonas', demo_query_zones('<div>nada</div>'), []);

echo json_encode(['passed' => $passed, 'failures' => $failures], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
exit($failures ? 1 : 0);
