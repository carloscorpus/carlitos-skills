<?php
/*
 * Schema del tema (wp-seo {{ENGINE_VERSION}}): se SUMA al grafo de Yoast o de Rank Math, nunca lo reemplaza.
 * - Negocio: el nodo #organization del plugin suma el tipo del spec (MedicalClinic, LegalService, Store…) y los
 *   datos de las opciones del sitio (teléfono, correo, dirección, horario, ubicación).
 * - Página: el WebPage suma su tipo (ProfilePage, MedicalWebPage, CollectionPage…) y, si la página tiene preguntas
 *   y respuestas visibles en un campo ACF, FAQPage con esas preguntas.
 * - Entidad: el contenido de la página como nodo propio (Person, MedicalCondition, Service…) con @id estable
 *   (<url>#<tipo>) unido al negocio (worksFor, provider) y a la página (mainEntity o about).
 * Un campo vacío no se imprime. En una página de producto de WooCommerce no se agrega nada.
 * Filtros de Yoast: https://developer.yoast.com/features/schema/api/
 */
defined('ABSPATH') || exit;

// Suma tipos a un nodo sin perder los que ya tiene.
function {{PREFIX}}_seo_sumar_tipo(array $nodo, array $tipos): array
{
    $actual = isset($nodo['@type']) ? (array) $nodo['@type'] : [];
    $todos = array_values(array_unique(array_merge($actual, array_filter($tipos))));
    $nodo['@type'] = count($todos) === 1 ? $todos[0] : $todos;
    return $nodo;
}

// Quita lo vacío ('' null []) de un nodo.
function {{PREFIX}}_seo_limpiar(array $nodo): array
{
    return array_filter($nodo, static fn($v) => $v !== '' && $v !== null && $v !== []);
}

function {{PREFIX}}_seo_es_producto(): bool
{
    return function_exists('is_product') && is_product();
}

// ---------- Negocio ----------

const {{PREFIX_UPPER}}_SEO_DIAS = [
    'lunes' => 'Monday', 'martes' => 'Tuesday', 'miercoles' => 'Wednesday', 'jueves' => 'Thursday',
    'viernes' => 'Friday', 'sabado' => 'Saturday', 'domingo' => 'Sunday',
];

// Datos del negocio que se suman al nodo Organization. $data es el nodo del plugin.
function {{PREFIX}}_seo_negocio(array $data): array
{
    $negocio = {{PREFIX}}_seo_config()['negocio'] ?? null;
    if (!$negocio || !function_exists('get_field')) {
        return $data;
    }
    $datos = (array) (get_field((string) ($negocio['grupo'] ?? ''), 'option') ?: []);
    $campos = (array) ($negocio['campos'] ?? []);
    $leer = static function (string $prop) use ($datos, $campos) {
        return isset($campos[$prop]) ? ($datos[$campos[$prop]] ?? null) : null;
    };

    $data = {{PREFIX}}_seo_sumar_tipo($data, (array) ($negocio['tipos'] ?? []));
    $correo = sanitize_email((string) $leer('email'));
    $extra = {{PREFIX}}_seo_limpiar([
        'telephone' => {{PREFIX}}_seo_texto($leer('telephone')),
        'email' => is_email($correo) ? $correo : '',
        'address' => {{PREFIX}}_seo_direccion($leer, (array) ($negocio['zona'] ?? [])),
        'openingHoursSpecification' => {{PREFIX}}_seo_horario($leer('openingHours')),
        'geo' => {{PREFIX}}_seo_geo($leer('geo')),
    ]);
    foreach ((array) ($negocio['propiedades'] ?? []) as $prop => $valor) {
        if (is_string($prop) && $valor !== '' && !isset($data[$prop])) {
            $extra[$prop] = $valor;
        }
    }
    // Lo que el plugin ya trae (nombre, logo, sameAs) se conserva.
    return $data + $extra;
}

// PostalAddress. Con un solo campo "Calle 123, Distrito 15038" separa calle, localidad y código postal; la región y
// el país salen de la Zona del spec si no hay campos propios.
function {{PREFIX}}_seo_direccion(callable $leer, array $zona): ?array
{
    $calle = {{PREFIX}}_seo_texto($leer('streetAddress'));
    $partes = {{PREFIX}}_seo_limpiar([
        'streetAddress' => $calle,
        'addressLocality' => {{PREFIX}}_seo_texto($leer('addressLocality')),
        'addressRegion' => {{PREFIX}}_seo_texto($leer('addressRegion')),
        'postalCode' => {{PREFIX}}_seo_texto($leer('postalCode')),
        'addressCountry' => {{PREFIX}}_seo_texto($leer('addressCountry')),
    ]);
    if ($calle === '') {
        return null;
    }
    if (count($partes) === 1 && preg_match('/^(.+),\s*([^,\d][^,]*?)\s+(\d{4,6})$/u', $calle, $m)) {
        $partes = ['streetAddress' => trim($m[1]), 'addressLocality' => trim($m[2]), 'postalCode' => $m[3]];
    }
    $partes += {{PREFIX}}_seo_limpiar(['addressRegion' => (string) ($zona['region'] ?? ''), 'addressCountry' => (string) ($zona['pais'] ?? '')]);
    return ['@type' => 'PostalAddress'] + $partes;
}

// Horario: un repeater con `dias` (lista o texto: lunes, martes…), `abre` y `cierra` (H:i).
function {{PREFIX}}_seo_horario($filas): array
{
    $salida = [];
    foreach (is_array($filas) ? $filas : [] as $fila) {
        if (!is_array($fila)) {
            continue;
        }
        $dias = [];
        foreach ((array) ($fila['dias'] ?? []) as $dia) {
            $clave = remove_accents(strtolower(trim((string) (is_array($dia) ? ($dia['value'] ?? '') : $dia))));
            if (isset({{PREFIX_UPPER}}_SEO_DIAS[$clave])) {
                $dias[] = {{PREFIX_UPPER}}_SEO_DIAS[$clave];
            }
        }
        $abre = (string) ($fila['abre'] ?? '');
        $cierra = (string) ($fila['cierra'] ?? '');
        if ($dias && preg_match('/^\d{1,2}:\d{2}/', $abre) && preg_match('/^\d{1,2}:\d{2}/', $cierra)) {
            $salida[] = ['@type' => 'OpeningHoursSpecification', 'dayOfWeek' => $dias, 'opens' => substr($abre, 0, 5), 'closes' => substr($cierra, 0, 5)];
        }
    }
    return $salida;
}

// Campo de mapa de Google de ACF (lat, lng).
function {{PREFIX}}_seo_geo($mapa): ?array
{
    if (!is_array($mapa) || !is_numeric($mapa['lat'] ?? null) || !is_numeric($mapa['lng'] ?? null)) {
        return null;
    }
    return ['@type' => 'GeoCoordinates', 'latitude' => round((float) $mapa['lat'], 6), 'longitude' => round((float) $mapa['lng'], 6)];
}

// ---------- Página y entidad ----------

// Relación de la entidad con el negocio, según su tipo.
const {{PREFIX_UPPER}}_SEO_RELACION = ['Person' => 'worksFor', 'Service' => 'provider', 'Course' => 'provider', 'Event' => 'organizer'];

function {{PREFIX}}_seo_id_entidad(string $url, string $tipo): string
{
    return $url . '#' . strtolower($tipo);
}

// Nodo de la entidad de la página actual (o null). $organizacion: @id del negocio.
function {{PREFIX}}_seo_entidad(string $organizacion): ?array
{
    $pagina = {{PREFIX}}_seo_pagina();
    $entidad = $pagina['entidad'] ?? null;
    if (!$entidad || {{PREFIX}}_seo_es_producto()) {
        return null;
    }
    $id = get_queried_object_id();
    $url = is_singular() || is_front_page() ? (string) get_permalink($id) : '';
    if ($url === '') {
        return null;
    }
    $tipo = (string) $entidad['tipo'];
    $nodo = [
        '@type' => $tipo,
        '@id' => {{PREFIX}}_seo_id_entidad($url, $tipo),
        'name' => {{PREFIX}}_seo_texto(get_the_title($id)),
        'url' => $url,
        'image' => has_post_thumbnail($id) ? (string) get_the_post_thumbnail_url($id, 'full') : '',
        'description' => {{PREFIX}}_seo_descripcion_acf(),
    ];
    if (isset({{PREFIX_UPPER}}_SEO_RELACION[$tipo])) {
        $nodo[{{PREFIX_UPPER}}_SEO_RELACION[$tipo]] = ['@id' => $organizacion];
    }
    foreach ((array) ($entidad['props'] ?? []) as $prop) {
        $nombre = (string) ($prop['prop'] ?? '');
        $valor = {{PREFIX}}_seo_propiedad($prop, $id);
        if ($nombre !== '' && $valor !== null && $valor !== '' && $valor !== []) {
            $nodo[$nombre] = $valor;
        }
    }
    return {{PREFIX}}_seo_limpiar($nodo);
}

// Valor de una propiedad de la entidad: un campo ACF, los términos de una taxonomía o un valor fijo.
function {{PREFIX}}_seo_propiedad(array $prop, int $id)
{
    $nombre = (string) ($prop['prop'] ?? '');
    switch ($prop['fuente'] ?? '') {
        case 'valor':
            return (string) ($prop['valor'] ?? '');
        case 'taxonomia':
            $terminos = get_the_terms($id, (string) ($prop['valor'] ?? ''));
            return is_array($terminos) ? array_values(array_map(static fn($t) => $t->name, $terminos)) : null;
        case 'campo':
            $valor = {{PREFIX}}_seo_valor((array) ($prop['ruta'] ?? []), $id);
            if ($nombre === 'image' || $nombre === 'logo') {
                return {{PREFIX}}_seo_imagen($valor);
            }
            $lista = array_values(array_filter(array_map('{{PREFIX}}_seo_texto', is_array($valor) ? $valor : [$valor])));
            if ($nombre === 'hasCredential') {
                return array_map(static fn($t) => ['@type' => 'EducationalOccupationalCredential', 'credentialCategory' => 'license', 'name' => $t], $lista);
            }
            if (in_array($nombre, ['knowsAbout', 'sameAs', 'knowsLanguage', 'award', 'alumniOf'], true) || count($lista) > 1) {
                return $lista;
            }
            return $lista[0] ?? null;
    }
    return null;
}

// Preguntas y respuestas visibles de la página (FAQPage). Solo filas con las dos partes.
function {{PREFIX}}_seo_preguntas(): array
{
    $faq = {{PREFIX}}_seo_pagina()['faq'] ?? null;
    if (!$faq || {{PREFIX}}_seo_es_producto()) {
        return [];
    }
    $preguntas = [];
    foreach ((array) {{PREFIX}}_seo_valor((array) ($faq['ruta'] ?? [])) as $fila) {
        $pregunta = {{PREFIX}}_seo_texto(is_array($fila) ? ($fila[$faq['pregunta']] ?? '') : '');
        $respuesta = {{PREFIX}}_seo_texto(is_array($fila) ? ($fila[$faq['respuesta']] ?? '') : '');
        if ($pregunta !== '' && $respuesta !== '') {
            $preguntas[] = ['@type' => 'Question', 'name' => $pregunta, 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $respuesta]];
        }
    }
    return $preguntas;
}

// Suma al WebPage su tipo, la entidad (mainEntity en un ProfilePage, about en lo demás) y las preguntas.
function {{PREFIX}}_seo_pagina_web(array $data, string $url): array
{
    $pagina = {{PREFIX}}_seo_pagina();
    if (!$pagina || {{PREFIX}}_seo_es_producto()) {
        return $data;
    }
    $tipos = array_values(array_diff((array) ($pagina['tipos'] ?? []), ['FAQPage']));
    $data = {{PREFIX}}_seo_sumar_tipo($data, $tipos);
    if (!empty($pagina['entidad']['tipo']) && is_singular()) {
        $clave = in_array('ProfilePage', $tipos, true) ? 'mainEntity' : 'about';
        $data[$clave] = ['@id' => {{PREFIX}}_seo_id_entidad($url, (string) $pagina['entidad']['tipo'])];
    }
    $preguntas = {{PREFIX}}_seo_preguntas();
    if ($preguntas && !isset($data['mainEntity'])) {
        $data = {{PREFIX}}_seo_sumar_tipo($data, ['FAQPage']);
        $data['mainEntity'] = $preguntas;
    }
    return $data;
}

// ---------- Yoast ----------

add_filter('wpseo_schema_organization', static function ($data) {
    return is_array($data) ? {{PREFIX}}_seo_negocio($data) : $data;
});

add_filter('wpseo_schema_webpage', static function ($data) {
    if (!is_array($data)) {
        return $data;
    }
    $url = is_singular() || is_front_page() ? (string) get_permalink(get_queried_object_id()) : (string) ($data['url'] ?? '');
    return {{PREFIX}}_seo_pagina_web($data, $url);
});

// La entidad va como pieza propia del grafo (la forma recomendada por Yoast para nodos nuevos).
add_filter('wpseo_schema_graph_pieces', static function ($pieces) {
    if (is_array($pieces) && class_exists('\Yoast\WP\SEO\Generators\Schema\Abstract_Schema_Piece')) {
        require_once __DIR__ . '/pieza.php';
        $pieces[] = new {{PREFIX}}_seo_pieza();
    }
    return $pieces;
}, 11);

// ---------- Rank Math ----------

add_filter('rank_math/json_ld', static function ($data) {
    if (!is_array($data) || {{PREFIX}}_seo_es_producto()) {
        return $data;
    }
    $organizacion = trailingslashit(home_url()) . '#organization';
    foreach ($data as $clave => $nodo) {
        if (!is_array($nodo) || empty($nodo['@type'])) {
            continue;
        }
        $tipos = (array) $nodo['@type'];
        if ($clave === 'publisher' || array_intersect($tipos, ['Organization', 'LocalBusiness'])) {
            $data[$clave] = {{PREFIX}}_seo_negocio($nodo);
            $organizacion = (string) ($nodo['@id'] ?? $organizacion);
        } elseif (in_array('WebPage', $tipos, true)) {
            $url = is_singular() ? (string) get_permalink(get_queried_object_id()) : (string) ($nodo['url'] ?? '');
            $data[$clave] = {{PREFIX}}_seo_pagina_web($nodo, $url);
        }
    }
    $entidad = {{PREFIX}}_seo_entidad($organizacion);
    if ($entidad) {
        $data['{{PREFIX}}_entidad'] = $entidad;
    }
    return $data;
}, 99);
