<?php
/*
 * Pieza del grafo de Yoast con la entidad de la página (wp-seo {{ENGINE_VERSION}}). Se carga solo desde el filtro
 * wpseo_schema_graph_pieces de schema.php, cuando Yoast ya está cargado.
 */
defined('ABSPATH') || exit;

use Yoast\WP\SEO\Config\Schema_IDs;
use Yoast\WP\SEO\Generators\Schema\Abstract_Schema_Piece;

class {{PREFIX}}_seo_pieza extends Abstract_Schema_Piece
{
    public $identifier = '{{PREFIX}}_entidad';

    public function is_needed()
    {
        return !empty({{PREFIX}}_seo_pagina()['entidad']) && is_singular() && !{{PREFIX}}_seo_es_producto();
    }

    public function generate()
    {
        $nodo = {{PREFIX}}_seo_entidad($this->context->site_url . Schema_IDs::ORGANIZATION_HASH);
        return $nodo ?: false;
    }
}
