<?php
// Clases mínimas de Yoast para cargar inc/seo/pieza.php sin el plugin (las usa tests/motor.php).

namespace Yoast\WP\SEO\Generators\Schema {
    abstract class Abstract_Schema_Piece
    {
        public $context;
        public $helpers;
        public $identifier;

        abstract public function generate();

        abstract public function is_needed();
    }
}

namespace Yoast\WP\SEO\Config {
    class Schema_IDs
    {
        const ORGANIZATION_HASH = '#organization';
    }
}
