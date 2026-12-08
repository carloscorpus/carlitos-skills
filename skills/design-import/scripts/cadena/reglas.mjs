// Todo lo que la tabla "Cadena de skills" toma de las otras skills, en un solo lugar: rutas, líneas de require,
// etiquetas del spec y la expresión de los marcadores de WooCommerce. design-import no importa código de otras
// skills; copia estas reglas y declara en FUENTES de dónde sale cada una.
//
// tests/check.mjs abre cada fuente (skills/<skill>/<archivo>) y falla si ya no contiene el texto indicado: si otra
// skill cambia una ruta o un marcador, la prueba de design-import lo dice en el mismo PR.

// Orden de la cadena: el mismo en el que se usan las skills.
export const CADENA = ['design-import', 'wp-helper', 'wp-acf', 'wp-query', 'wp-woocommerce', 'wp-seo', 'wp-manual'];

// Marcadores que design-import deja donde va la lógica de WooCommerce (igual que markersIn() de wp-woocommerce).
export const WOO_MARKER = String.raw`(?:\/\/|\/\*|<!--)\s*woo:\s*([^\n]*)`;
export const WOO_MARKER_END = String.raw`\s*(?:\*\/|-->|\?>).*$`;

export const REGLAS = {
    helper: {
        // detectTheme() de lib/tema.mjs busca estas funciones en inc/ (hasta dos niveles).
        image: '_image',
        link: '_link',
    },
    acf: {
        engine: 'inc/acf/runner.php',
        json: 'acf-json',
        label: 'ACF',
        connected: 'conectado',
        sinGrupo: 'ninguno',
    },
    query: {
        engine: 'inc/query/motor.php',
        label: 'Query',
        connected: 'conectado',
        listado: 'listado',
    },
    woo: {
        engine: 'inc/woocommerce/base.php',
        overrides: 'woocommerce',
        origin: 'woo',
    },
    seo: {
        engine: 'inc/seo/motor.php',
        config: 'inc/seo/config.php',
        audits: 'specs/seo/auditoria',
        keywords: 'specs/seo/palabras-clave.md',
    },
    manual: {
        root: 'specs/manual',
        output: 'specs/manual/salida',
        pdf: /^manual-[a-z0-9-]+\.pdf$/i,
    },
};

// De dónde sale cada regla: { regla, skill, archivo, contiene }. `contiene` es texto literal.
export const FUENTES = [
    { regla: 'wp-helper: función de imagen', skill: 'wp-helper', archivo: 'templates/inc/helpers/images.php.tpl', contiene: 'function {{PREFIX}}_image(' },
    { regla: 'wp-helper: función de enlace', skill: 'wp-helper', archivo: 'templates/inc/helpers/links.php.tpl', contiene: 'function {{PREFIX}}_link(' },
    { regla: 'wp-acf: motor', skill: 'wp-acf', archivo: 'scripts/install.mjs', contiene: "require_once get_theme_file_path('/inc/acf/runner.php');" },
    { regla: 'wp-acf: carpeta del JSON', skill: 'wp-acf', archivo: 'scripts/generate.mjs', contiene: "out: { type: 'string', default: 'acf-json' }" },
    { regla: 'wp-acf: secciones sin grupo no cuentan', skill: 'wp-acf', archivo: 'scripts/check.mjs', contiene: "section.state === 'descartado' || !section.group || section.group === 'ninguno'" },
    { regla: 'wp-acf: etiqueta de sección conectada', skill: 'wp-acf', archivo: 'scripts/check.mjs', contiene: "unwrap(s.labels.ACF ?? '') === 'conectado'" },
    { regla: 'wp-query: motor', skill: 'wp-query', archivo: 'scripts/install.mjs', contiene: "require_once get_theme_file_path('/inc/query/motor.php');" },
    { regla: 'wp-query: solo cuentan los listados', skill: 'wp-query', archivo: 'scripts/status.mjs', contiene: "=== 'listado'" },
    { regla: 'wp-query: etiqueta de sección conectada', skill: 'wp-query', archivo: 'scripts/status.mjs', contiene: "unwrap(s.labels.Query ?? '') === 'conectado'" },
    { regla: 'wp-query: tienda Woo sin tabla de filtros no cuenta', skill: 'wp-query', archivo: 'scripts/status.mjs', contiene: '!(l.woo && l.filtros === null)' },
    { regla: 'wp-woocommerce: base', skill: 'wp-woocommerce', archivo: 'scripts/lib/woo.mjs', contiene: "ENGINE_BASE = 'inc/woocommerce/base.php'" },
    { regla: 'wp-woocommerce: plantillas en woocommerce/', skill: 'wp-woocommerce', archivo: 'scripts/lib/woo.mjs', contiene: "rel.startsWith('woocommerce/')" },
    { regla: 'wp-woocommerce: marcadores woo:', skill: 'wp-woocommerce', archivo: 'scripts/lib/woo.mjs', contiene: `/${WOO_MARKER}/g` },
    { regla: 'wp-woocommerce: fin de un marcador', skill: 'wp-woocommerce', archivo: 'scripts/lib/woo.mjs', contiene: `/${WOO_MARKER_END}/` },
    { regla: 'wp-woocommerce: require de la base', skill: 'wp-woocommerce', archivo: 'scripts/install.mjs', contiene: "require_once get_theme_file_path('/inc/woocommerce/base.php');" },
    { regla: 'wp-seo: motor', skill: 'wp-seo', archivo: 'scripts/install.mjs', contiene: "require_once get_theme_file_path('/inc/seo/motor.php');" },
    { regla: 'wp-seo: configuración', skill: 'wp-seo', archivo: 'scripts/install.mjs', contiene: "'inc/seo/config.php'" },
    { regla: 'wp-seo: auditorías', skill: 'wp-seo', archivo: 'scripts/audit.mjs', contiene: "'specs/seo/auditoria'" },
    { regla: 'wp-seo: palabras clave', skill: 'wp-seo', archivo: 'scripts/status.mjs', contiene: "'specs/seo/palabras-clave.md'" },
    { regla: 'wp-manual: carpeta', skill: 'wp-manual', archivo: 'scripts/manual/proyecto.mjs', contiene: "join(target, 'specs', 'manual')" },
    { regla: 'wp-manual: salida', skill: 'wp-manual', archivo: 'scripts/manual/proyecto.mjs', contiene: "salida: join(root, 'salida')" },
    { regla: 'wp-manual: nombre de los PDF', skill: 'wp-manual', archivo: 'scripts/status.mjs', contiene: "'manual-horizontal.pdf', 'manual-vertical.pdf'" },
];
