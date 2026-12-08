<?php
// Corre el motor instalado (inc/acf/runner.php) sobre el WordPress simulado: carga, el cliente edita, borra,
// renombra y quita cosas, y se vuelve a cargar. Imprime un JSON con lo que pasó; lo revisa tests/check.mjs.
//
// Uso: php motor.php <tema> <prefijo>

require __DIR__ . '/wp-simulado.php';

[$_, $tema, $prefix] = $argv;
$GLOBALS['wp']['tema'] = $tema;
require $tema . '/inc/acf/runner.php';

$run   = fn() => call_user_func($prefix . '_acf_run');
$key   = fn(string $name) => call_user_func($prefix . '_acf_key', $name);
$wp    = &$GLOBALS['wp'];
$out   = [];
$count = function (string $type, string $name) use (&$wp) {
    return count(array_filter($wp['posts'], fn($p) => $p['post_type'] === $type && preg_replace('/__trashed$/', '', $p['post_name']) === $name));
};
$terms = function (string $name) use (&$wp) {
    return count(array_filter($wp['terms'], fn($t) => $t['name'] === $name));
};
$item  = function (string $seedId) use (&$wp, $prefix) {
    foreach ($wp['meta'] as $id => $meta) {
        if (($meta['_' . $prefix . '_seed_id'] ?? null) === $seedId) { return $id; }
    }
    return 0;
};

// El logo ya está en la biblioteca (así no hace falta subirlo).
$logo = wp_insert_post(['post_type' => 'attachment', 'post_status' => 'inherit', 'post_title' => 'logo']);
update_post_meta($logo, '_' . $prefix . '_seed_file', 'assets/img/logo.webp');

// ---------- 1. Primera carga ----------
$first = $run();
$pages = $first['paginas'];
$out['primera'] = [
    'paginas'   => array_map(fn($p) => $p['estado'], $pages),
    'productos' => $count('producto', 'silla-roja') + $count('producto', 'mesa-alta'),
    'menu'      => !empty(get_nav_menu_locations()['principal']),
    'logo'      => (int) get_theme_mod('custom_logo'),
];
$home     = $pages['home']['id'];
$nosotros = $pages['nosotros']['id'];
$equipo   = $pages['equipo']['id'];

// ---------- 2. El cliente cambia cosas ----------
update_field($key('home_hero'), ['titulo' => 'Texto del cliente'], $home);        // edita
wp_trash_post($nosotros);                                                         // papelera
wp_delete_post($equipo);                                                          // borrada del todo
wp_trash_post($item('silla'));                                                    // ejemplo a la papelera
wp_delete_post($item('mesa'));                                                    // ejemplo borrado
foreach ($wp['terms'] as $id => $t) {                                             // renombra la categoría
    if ($t['name'] === 'Sillas') { $wp['terms'][$id]['name'] = 'Asientos'; }
}
foreach ($wp['terms'] as $id => $t) {                                             // borra otra
    if ($t['name'] === 'Mesas') { unset($wp['terms'][$id]); }
}
set_theme_mod('nav_menu_locations', []);                                          // quita el menú
set_theme_mod('custom_logo', 0);                                                  // quita el logo

// ---------- 3. Alguien vuelve a presionar el botón ----------
$second = $run();
$out['segunda'] = [
    'paginas'        => array_map(fn($p) => $p['estado'], $second['paginas']),
    'homeTexto'      => $wp['campos'][$home][$key('home_hero')]['titulo'] ?? null,
    'nosotros'       => $count('page', 'nosotros'),
    'equipo'         => $count('page', 'equipo'),
    'silla'          => $count('producto', 'silla-roja'),
    'mesa'           => $count('producto', 'mesa-alta'),
    'items'          => array_map(fn($i) => $i['estado'], $second['cargas']['producto.php']['items'] ?? []),
    'sillas'         => $terms('Sillas'),
    'asientos'       => $terms('Asientos'),
    'mesas'          => $terms('Mesas'),
    'menu'           => get_nav_menu_locations()['principal'] ?? 0,
    'menuEstado'     => $second['menus']['principal'],
    'logo'           => (int) get_theme_mod('custom_logo'),
    'logoEstado'     => $second['logo'],
];

// ---------- 4. Un proyecto con el motor anterior (sin registro): la papelera también cuenta ----------
delete_option('_' . $prefix . '_seed_registro');
$third = $run();
$out['sinRegistro'] = [
    'nosotros' => $count('page', 'nosotros'),
    'silla'    => $count('producto', 'silla-roja'),
    'sillas'   => $terms('Sillas'),
    'estado'   => $third['paginas']['nosotros']['estado'],
];

echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
