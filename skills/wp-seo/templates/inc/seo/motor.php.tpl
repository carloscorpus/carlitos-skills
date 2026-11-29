<?php
/*
 * SEO del tema (wp-seo). Versión del motor: {{ENGINE_VERSION}}
 *
 * Motor genérico: no se edita por proyecto (se actualiza desde la skill). Lo propio del proyecto está en
 * inc/seo/config.php, que genera wp-seo desde los specs, acf-json/ y specs/seo/palabras-clave.md.
 *
 * - schema.php: suma al grafo de Yoast (o de Rank Math) el tipo de negocio con sus datos de contacto, el tipo de
 *   cada página (ProfilePage, MedicalWebPage, FAQPage…) y la entidad de cada contenido (Person, Service…).
 *   Nunca reemplaza lo que imprime el plugin ni el Product de WooCommerce; un campo vacío no se imprime.
 * - descripcion.php: meta descripción de respaldo desde campos ACF cuando la caja del plugin está vacía.
 * - admin.php: Herramientas › SEO del tema. Muestra los ajustes de Yoast y las frases clave propuestas frente a
 *   lo actual y aplica solo lo que se marca; nunca pisa lo editado a mano sin que se marque a propósito.
 */
defined('ABSPATH') || exit;

const {{PREFIX_UPPER}}_SEO_VERSION = '{{ENGINE_VERSION}}';

// Configuración generada (inc/seo/config.php). Sin ella el motor no hace nada.
function {{PREFIX}}_seo_config(): array
{
    static $config = null;
    if ($config === null) {
        $file = get_theme_file_path('/inc/seo/config.php');
        $config = is_readable($file) ? (array) require $file : [];
    }
    return $config;
}

// Plugin de SEO activo: 'yoast', 'rankmath' o ''.
function {{PREFIX}}_seo_plugin(): string
{
    if (defined('WPSEO_VERSION')) {
        return 'yoast';
    }
    if (class_exists('RankMath')) {
        return 'rankmath';
    }
    return '';
}

// La entrada de config['paginas'] que corresponde a la página que se está viendo (o null).
function {{PREFIX}}_seo_pagina(): ?array
{
    foreach ((array) ({{PREFIX}}_seo_config()['paginas'] ?? []) as $pagina) {
        $tipo = $pagina['donde']['tipo'] ?? '';
        $valor = (string) ($pagina['donde']['valor'] ?? '');
        $coincide = false;
        switch ($tipo) {
            case 'portada':
                $coincide = is_front_page();
                break;
            case 'blog':
                $coincide = is_home();
                break;
            case 'single':
                $coincide = is_singular($valor);
                break;
            case 'archivo':
                $coincide = is_post_type_archive($valor);
                break;
            case 'taxonomia':
                $coincide = $valor === 'category' ? is_category() : ($valor === 'post_tag' ? is_tag() : is_tax($valor));
                break;
            case 'plantilla':
                $coincide = is_page_template($valor);
                break;
        }
        if ($coincide) {
            return $pagina;
        }
    }
    return null;
}

// De dónde leer los campos ACF de la página actual: el ID del post, el término o nada.
function {{PREFIX}}_seo_objeto()
{
    if (is_singular() || is_front_page() || (is_home() && get_option('page_for_posts'))) {
        return get_queried_object_id();
    }
    if (is_category() || is_tag() || is_tax()) {
        return get_queried_object();
    }
    return false;
}

// Lee un campo ACF por su ruta: ['grupo', 'sub'], ['grupo', 'repeater', '*', 'sub'] (una lista, una por fila).
function {{PREFIX}}_seo_valor(array $ruta, $objeto = null)
{
    if (!function_exists('get_field') || !$ruta) {
        return null;
    }
    $objeto = $objeto ?? {{PREFIX}}_seo_objeto();
    $valor = get_field((string) array_shift($ruta), $objeto);
    return {{PREFIX}}_seo_recorrer($valor, $ruta);
}

function {{PREFIX}}_seo_recorrer($valor, array $ruta)
{
    foreach ($ruta as $i => $clave) {
        if ($clave === '*') {
            $resto = array_slice($ruta, $i + 1);
            $lista = [];
            foreach ((array) $valor as $fila) {
                $v = {{PREFIX}}_seo_recorrer($fila, $resto);
                if (in_array('*', $resto, true) && is_array($v)) {
                    $lista = array_merge($lista, $v);
                } elseif ($v !== null && $v !== '' && $v !== []) {
                    $lista[] = $v;
                }
            }
            return $lista;
        }
        if (!is_array($valor) || !array_key_exists($clave, $valor)) {
            return null;
        }
        $valor = $valor[$clave];
    }
    return $valor;
}

// Texto plano para metadatos y schema: sin HTML, sin marcadores de color (helper de texto del tema, si existe),
// con las entidades decodificadas y los espacios juntos.
function {{PREFIX}}_seo_texto($texto): string
{
    if (is_array($texto) || is_object($texto)) {
        return '';
    }
    $texto = wp_strip_all_tags((string) $texto, true);
    if (function_exists('{{PREFIX}}_highlight')) {
        $texto = wp_strip_all_tags((string) {{PREFIX}}_highlight($texto), true);
    }
    $texto = html_entity_decode($texto, ENT_QUOTES, 'UTF-8');
    return trim((string) preg_replace('/\s+/u', ' ', $texto));
}

// Recorta en el último espacio antes del límite y agrega "…". mb_strlen y mb_substr existen siempre en WordPress
// (compat.php); el espacio es un byte, así que cortar con strrpos/substr no rompe un carácter.
function {{PREFIX}}_seo_recortar(string $texto, int $limite = 155): string
{
    $texto = trim((string) preg_replace('/\s+/u', ' ', $texto));
    if (mb_strlen($texto) <= $limite) {
        return $texto;
    }
    $corte = mb_substr($texto, 0, $limite - 1);
    $espacio = strrpos($corte, ' ');
    return rtrim($espacio ? substr($corte, 0, $espacio) : $corte, ' ,.;:') . '…';
}

// URL de una imagen que puede venir de ACF como arreglo, ID o URL.
function {{PREFIX}}_seo_imagen($imagen): string
{
    if (is_array($imagen)) {
        return (string) ($imagen['url'] ?? '');
    }
    if (is_numeric($imagen)) {
        return (string) wp_get_attachment_image_url((int) $imagen, 'full');
    }
    return is_string($imagen) && preg_match('#^https?://#i', $imagen) ? esc_url_raw($imagen) : '';
}

require_once __DIR__ . '/schema.php';
require_once __DIR__ . '/descripcion.php';
if (is_admin()) {
    require_once __DIR__ . '/admin.php';
}
