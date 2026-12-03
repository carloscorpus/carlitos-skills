#!/usr/bin/env node
// Prueba de wp-query: generate, install, check y status contra un tema de ejemplo, y el motor PHP con funciones de
// WordPress simuladas (tests/motor.php) si hay php. Sin dependencias.
//
// Uso: node skills/wp-query/tests/check.mjs [--php <ruta a php>]
// Sale 0 si todo pasa, 1 si algo falla.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// La versión del motor es la de la skill (metadata.version de SKILL.md).
const engineVersion = readFileSync(join(skillDir, 'SKILL.md'), 'utf8').match(/version:\s*"([^"]+)"/)[1];
const repoDir = resolve(skillDir, '..', '..');
const fixture = join(skillDir, 'tests', 'fixtures', 'tema');

const run = (name, args) => {
    const result = spawnSync(process.execPath, [join(skillDir, 'scripts', name), ...args], { encoding: 'utf8' });
    let json = null;
    try {
        json = JSON.parse(result.stdout);
    } catch {
        // la salida no era JSON: el assert que la use lo mostrará
    }
    return { code: result.status, json, stdout: result.stdout, stderr: result.stderr };
};

const tmp = mkdtempSync(join(tmpdir(), 'wp-query-'));
let passed = 0;
let skipped = 0;
const test = async (name, fn) => {
    try {
        if ((await fn()) === 'skip') {
            skipped++;
            console.log(`skip ${name}`);
            return;
        }
        passed++;
        console.log(`ok   ${name}`);
    } catch (e) {
        console.log(`FAIL ${name}\n     ${e.message.split('\n').join('\n     ')}`);
        process.exitCode = 1;
    }
};

// Copia del tema de ejemplo en <tmp>/<n>/demo (el prefijo sale del nombre de la carpeta: demo).
let counter = 0;
const theme = (edit = () => {}) => {
    const dir = join(tmp, String(counter++), 'demo');
    mkdirSync(dirname(dir), { recursive: true });
    cpSync(fixture, dir, { recursive: true });
    edit(dir);
    return dir;
};
const change = (file, from, to) => (dir) => {
    const path = join(dir, file);
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n'); // Windows puede traer los fixtures con CRLF
    assert.ok(text.includes(from), `el fixture ya no contiene "${from}"`);
    writeFileSync(path, text.replace(from, to));
};
const all = (...edits) => (dir) => edits.forEach((edit) => edit(dir));
const messages = (r) => [...(r.json?.errors ?? [])].map((e) => e.message).join('\n');
const warnings = (r) => [...(r.json?.warnings ?? [])].map((e) => e.message).join('\n');
const ready = (edit = () => {}) => {
    const dir = theme(edit);
    assert.equal(run('install.mjs', ['--target', dir]).code, 0);
    const g = run('generate.mjs', ['--target', dir]);
    assert.equal(g.code, 0, g.stdout);
    return dir;
};
const loadDef = (dir, rel) => readFileSync(join(dir, rel), 'utf8');

function findPhp() {
    const arg = process.argv.indexOf('--php');
    const candidates = arg > -1 ? [process.argv[arg + 1]] : ['php', 'C:/php/php.exe', '/c/php/php', '/usr/bin/php'];
    return candidates.find((bin) => bin && spawnSync(bin, ['-v'], { encoding: 'utf8' }).status === 0) ?? null;
}
const php = findPhp();

try {
    // ---------- generate ----------
    await test('generate --dry-run: lista los listados y no escribe nada', () => {
        const dir = theme();
        const r = run('generate.mjs', ['--target', dir, '--dry-run']);
        assert.equal(r.code, 0, r.stdout);
        assert.deepEqual(r.json.listings.map((l) => l.rel).sort(), ['inc/query/post.php', 'inc/query/producto.php']);
        assert.deepEqual(r.json.listings.find((l) => l.contenido === 'producto').filtros, ['categoria', 'precio', 'material', 'colores', 'destacado', 'q', 'orden']);
        assert.ok(!existsSync(join(dir, 'inc/query')), 'un dry-run no escribe');
    });

    await test('generate: definición con las claves de ACF, el orden corto y las etiquetas del listado', () => {
        const dir = theme();
        assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
        const def = loadDef(dir, 'inc/query/producto.php');
        assert.match(def, /^<\?php\ndefined\('ABSPATH'\) \|\| exit;/);
        assert.match(def, /no se edita a mano/);
        assert.match(def, /'post_type' => 'producto'/);
        assert.match(def, /'por_pagina' => 12/);
        assert.match(def, /'al_filtrar' => 'auto'/);
        assert.match(def, /'movil' => 'panel'/);
        assert.match(def, /'cafe_claro' => 'Café claro'/);
        assert.match(def, /'precio-asc' => \[\n\s+'orderby' => 'meta_value_num',\n\s+'order' => 'ASC',\n\s+'campo' => 'producto_ficha_precio'/);
        assert.match(def, /'acf' => 'checkbox'/);
        assert.match(def, /'varios' => 'y',\n\s+'conteo' => 'fijo'/);
        const post = loadDef(dir, 'inc/query/post.php');
        assert.match(post, /'post_type' => 'post'/);
        assert.match(post, /'paginacion' => 'cargar_mas'/);
        assert.match(post, /'al_filtrar' => 'boton'/);
        assert.match(post, /'fuente' => 'post_date'/);
    });

    await test('generate: regenerar no cambia nada y un archivo editado es un conflicto', () => {
        const dir = theme();
        assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
        const again = run('generate.mjs', ['--target', dir]);
        assert.equal(again.code, 0, again.stdout);
        assert.deepEqual(again.json.written, []);
        assert.equal(again.json.unchanged.length, 2);

        writeFileSync(join(dir, 'inc/query/producto.php'), loadDef(dir, 'inc/query/producto.php').replace("'por_pagina' => 12", "'por_pagina' => 24"));
        const conflict = run('generate.mjs', ['--target', dir]);
        assert.equal(conflict.code, 2, conflict.stdout);
        assert.deepEqual(conflict.json.unresolved, ['inc/query/producto.php']);
        assert.equal(run('generate.mjs', ['--target', dir, '--skip', 'inc/query/producto.php']).code, 0);
        assert.match(loadDef(dir, 'inc/query/producto.php'), /'por_pagina' => 24/);
        assert.equal(run('generate.mjs', ['--target', dir, '--overwrite', 'inc/query/producto.php']).code, 0);
        assert.match(loadDef(dir, 'inc/query/producto.php'), /'por_pagina' => 12/);
    });

    await test('generate: errores de los specs salen con 4', () => {
        const fuente = run('generate.mjs', ['--target', theme(change('specs/productos.md', '| rango | `producto_ficha_precio`', '| rango | `producto_ficha_peso`'))]);
        assert.equal(fuente.code, 4, fuente.stdout);
        assert.match(messages(fuente), /"producto_ficha_peso" no está en el spec de detalle/);

        const tipo = run('generate.mjs', ['--target', theme(change('specs/productos.md', '| rango | `producto_ficha_precio`', '| rango | `producto_ficha_material`'))]);
        assert.match(messages(tipo), /es select y este filtro necesita number, range/);

        const opciones = run('generate.mjs', ['--target', theme(change('specs/producto.md', 'Material principal. Opciones: Madera, Metal, Tela', 'Material principal'))]);
        assert.match(messages(opciones), /no trae "Opciones: a, b, c"/);

        const tabla = run('generate.mjs', ['--target', theme(change('specs/blog.md', '**Filtros**', 'Sin tabla'))]);
        assert.equal(tabla.code, 4);
        assert.match(messages(tabla), /Falta la tabla "Filtros"/);

        // Una tienda de WooCommerce con la tabla de un catálogo propio (campos ACF, opciones, fechas): no se puede.
        const woo = run('generate.mjs', ['--target', theme(change('specs/_shared.md', '| producto | cpt |', '| producto | woo |'))]);
        assert.equal(woo.code, 4);
        assert.match(messages(woo), /un filtro de opciones no está disponible en una tienda de WooCommerce/);
    });

    // ---------- tienda de WooCommerce ----------
    // El contenido "producto" pasa a WooCommerce y su tabla "Filtros" a una válida para una tienda; `filtros` = null la quita.
    const wooFilters = [
        '', '**Filtros**', '',
        '| Filtro | Tipo | Fuente | Varios | Conteo | Vista |',
        '|---|---|---|---|---|---|',
        '| `categoria` | taxonomía | `categoria_producto` | sí (o) | dinámico | checkbox |',
        '| `talla` | taxonomía | `pa_talla` | sí (y) | fijo | chips |',
        '| `precio` | rango | `precio` | no | — | dos casillas |',
        '| `q` | búsqueda | título y contenido | — | — | campo |',
        '| `orden` | orden | reciente, az, `precio` asc, `precio` desc, popularidad, valoracion | — | — | select |',
        '',
    ].join('\n');
    const wooTheme = (filtros = wooFilters, edit = () => {}) => theme((dir) => {
        change('specs/_shared.md', '| producto | cpt |', '| producto | woo |')(dir);
        const file = join(dir, 'specs/productos.md');
        const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
        assert.ok(/\n\*\*Filtros\*\*\n/.test(text), 'el fixture ya no trae la tabla Filtros');
        writeFileSync(file, text.replace(/\n\*\*Filtros\*\*\n[\s\S]*?(?=\n## Sección)/, filtros ?? '\n'));
        edit(dir);
    });

    await test('generate: una tienda de WooCommerce (product, woo, precio y órdenes de WooCommerce)', () => {
        const dir = wooTheme();
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const def = loadDef(dir, 'inc/query/producto.php');
        assert.match(def, /'post_type' => 'product',\n\s+'woo' => true,/);
        assert.match(def, /'taxonomias' => \[\n\s+'categoria_producto',\n\s+'pa_talla',\n\s+\]/);
        assert.match(def, /'fuente' => 'precio',\n\s+'etiqueta' => 'Precio'/);
        assert.match(def, /'precio-asc' => \[\n\s+'orderby' => 'price',\n\s+'order' => 'ASC',\n\s+'woo' => true/);
        assert.match(def, /'popularidad' => \[\n\s+'orderby' => 'popularity',\n\s+'order' => 'DESC',\n\s+'woo' => true/);
        assert.match(def, /'valoracion' => \[\n\s+'orderby' => 'rating'/);
        // Un catálogo propio no cambia: sin `woo` en su definición.
        assert.doesNotMatch(loadDef(ready(), 'inc/query/producto.php'), /'woo'/);
    });

    await test('generate: lo que una tienda de WooCommerce no admite', () => {
        const withRow = (row) => wooFilters.replace('| `q` | búsqueda', `${row}\n| \`q\` | búsqueda`);
        const bad = (row) => run('generate.mjs', ['--target', wooTheme(withRow(row))]);
        assert.match(messages(bad('| `color` | opciones | `producto_ficha_colores` | sí (o) | fijo | chips |')), /un filtro de opciones no está disponible en una tienda de WooCommerce/);
        assert.match(messages(bad('| `cuando` | fecha | `post_date` | no | — | select |')), /un filtro de fecha no está disponible en una tienda de WooCommerce/);
        assert.match(messages(bad('| `marca` | taxonomía | `marca` | sí (o) | ninguno | chips |')), /la taxonomía "marca" no es de producto/);
        assert.match(messages(run('generate.mjs', ['--target', wooTheme(wooFilters.replace('| `precio` | rango | `precio`', '| `precio` | rango | `producto_ficha_precio`'))])), /el rango es el precio/);
        assert.match(messages(run('generate.mjs', ['--target', wooTheme(wooFilters.replace('`precio` asc', '`producto_ficha_peso` asc'))])), /solo se ordena por `precio` asc\/desc/);
        // popularidad y valoracion no existen fuera de WooCommerce.
        assert.match(messages(run('generate.mjs', ['--target', theme(change('specs/productos.md', 'reciente, az,', 'reciente, popularidad, az,'))])), /el orden "popularidad" solo existe en una tienda de WooCommerce/);
    });

    await test('generate y status: una tienda de WooCommerce sin tabla "Filtros" no es un error ni queda pendiente', () => {
        const dir = wooTheme(null);
        const g = run('generate.mjs', ['--target', dir, '--page', 'productos']);
        assert.equal(g.code, 1, 'sin listados con tabla no hay nada que generar');
        const s = run('status.mjs', ['--target', dir]);
        assert.equal(s.code, 0);
        const productos = s.json.listados.find((l) => l.slug === 'productos');
        assert.deepEqual([productos.woo, productos.filtros], [true, null]);
        assert.doesNotMatch(s.json.next.join('\n'), /Falta la tabla "Filtros" en: productos/);
        assert.doesNotMatch(s.json.next.join('\n'), /Conectar las plantillas: .*productos/);
    });

    await test('generate: --page y --states eligen los listados', () => {
        const dir = theme();
        const r = run('generate.mjs', ['--target', dir, '--page', 'blog']);
        assert.equal(r.code, 0, r.stdout);
        assert.deepEqual(r.json.written, ['inc/query/post.php']);
        const none = run('generate.mjs', ['--target', theme(), '--states', 'pendiente']);
        assert.equal(none.code, 1);
    });

    // ---------- install ----------
    await test('install: motor con el prefijo, sin placeholders, require_once y bloque de CLAUDE.md', () => {
        const dir = theme((d) => writeFileSync(join(d, 'CLAUDE.md'), '# Tema\n'));
        const r = run('install.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const motor = readFileSync(join(dir, 'inc/query/motor.php'), 'utf8').replace(/\r\n/g, '\n'); // la plantilla puede venir con CRLF (git en Windows)
        assert.ok(!/\{\{[A-Z_]+\}\}/.test(motor), 'quedaron placeholders');
        assert.match(motor, /function demo_query_filters\(/);
        assert.ok(motor.includes(`Versión del motor: ${engineVersion}`), 'el motor lleva la versión de la skill');
        assert.match(motor, /^<\?php\ndefined\('ABSPATH'\) \|\| exit;/);
        assert.ok(!/\bquery_posts\s*\(/.test(motor), 'el motor no usa query_posts');
        assert.match(motor, /'titulo'\s*=> html_entity_decode\(wp_get_document_title\(\), ENT_QUOTES,/, 'el título de la respuesta parcial va sin entidades HTML (la pestaña no las convierte)');
        // Respuesta parcial: URL propia (_wpq) y nada que una caché guarde.
        assert.match(motor, /return isset\(\$_GET\[demo_query_param\(\)\]\);/, 'detecta el pedido parcial solo por _wpq');
        assert.ok(!motor.includes('HTTP_X_WP_QUERY'), 'el encabezado solo no dispara el pedido parcial');
        assert.ok(!/add_action\('send_headers'/.test(motor), 'el HTML ya no cambia según el encabezado: sin Vary');
        const partial = motor.slice(motor.indexOf("add_action('template_redirect'"), motor.indexOf('// Ajustes del listado para el JS'));
        assert.match(partial, /nocache_headers\(\);/, 'la respuesta parcial llama a nocache_headers()');
        assert.match(partial, /header\('Cache-Control: no-store, no-cache, must-revalidate, max-age=0, private'\);/, 'la respuesta parcial no se guarda en ninguna caché');
        assert.match(partial, /header\('X-Robots-Tag: noindex'\);/);
        assert.match(partial, /header\('Vary: X-WP-Query', false\);/);
        assert.match(partial, /define\('DONOTCACHEPAGE', true\);/, 'los plugins de caché no guardan la respuesta parcial');
        assert.match(partial, /\$meta\['head'\] = \(object\) \$head;/, 'la respuesta parcial lleva los datos del <head>');
        assert.match(partial, /array_map\('demo_query_clean_html', demo_query_zones\(/, 'las zonas salen sin el parámetro');
        assert.match(motor, /add_filter\('get_pagenum_link', 'demo_query_clean_url'\);/);
        assert.match(motor, /add_filter\('paginate_links', 'demo_query_clean_url'\);/);
        // Seguridad (1.2.4): la limpieza mira la clave exacta y reescribe con esc_url().
        assert.ok(!/strpos\(\$url, demo_query_param\(\)\)/.test(motor), 'clean_url no se activa con strpos');
        assert.ok(!/remove_query_arg\(demo_query_param\(\)/.test(motor), 'clean_url no decodifica las claves con remove_query_arg');
        assert.match(motor, /\. esc_url\(\$clean\) \./, 'clean_html escribe el href con esc_url()');
        const queryJs = readFileSync(join(dir, 'src/js/modules/query.js'), 'utf8');
        assert.match(queryJs, /fetch\(partialUrl\(url\), \{[\s\S]*?cache: 'no-store',/, 'el JS pide la URL con _wpq y sin caché del navegador');
        assert.match(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), /_wpq=1/, 'el bloque de CLAUDE.md explica el parámetro');
        assert.match(readFileSync(join(dir, 'functions.php'), 'utf8'), /require_once get_theme_file_path\('\/inc\/query\/motor\.php'\);/);
        assert.match(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), /<!-- wp-query:start -->[\s\S]*demo_query_filters[\s\S]*<!-- wp-query:end -->/);

        const again = run('install.mjs', ['--target', dir]);
        assert.equal(again.code, 0, again.stdout);
        assert.deepEqual(again.json.written, []);
        assert.equal(again.json.claudeMd, 'unchanged');
        assert.equal(readFileSync(join(dir, 'functions.php'), 'utf8').split('inc/query/motor.php').length, 2, 'no duplica el require_once');
    });

    await test('install: un motor distinto es conflicto y --check informa lo que falta', () => {
        const dir = theme();
        const missing = run('install.mjs', ['--target', dir, '--check']);
        assert.equal(missing.code, 4);
        assert.deepEqual(missing.json.missing, ['engine', 'functions', 'main']);

        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        assert.equal(run('install.mjs', ['--target', dir, '--check']).code, 0);
        writeFileSync(join(dir, 'inc/query/motor.php'), readFileSync(join(dir, 'inc/query/motor.php'), 'utf8').replace(`Versión del motor: ${engineVersion}`, 'Versión del motor: 0.9.0'));
        const old = run('install.mjs', ['--target', dir, '--check']);
        assert.equal(old.json.engineVersion.installed, '0.9.0');
        assert.match(old.json.hints.join(' '), /--overwrite inc\/query\/motor\.php,src\/js\/modules\/query\.js/);
        assert.equal(run('install.mjs', ['--target', dir]).code, 2);
        assert.equal(run('install.mjs', ['--target', dir, '--overwrite', 'inc/query/motor.php']).code, 0);

        // Actualizar un proyecto con el motor anterior: el PHP, el JS y el bloque de CLAUDE.md llegan juntos.
        const viejo = theme((d) => writeFileSync(join(d, 'CLAUDE.md'), '# Tema\n'));
        assert.equal(run('install.mjs', ['--target', viejo]).code, 0);
        for (const rel of ['inc/query/motor.php', 'src/js/modules/query.js']) {
            writeFileSync(join(viejo, rel), readFileSync(join(viejo, rel), 'utf8').replace(`Versión del motor: ${engineVersion}`, 'Versión del motor: 1.2.1').replaceAll('_wpq', 'X'));
        }
        writeFileSync(join(viejo, 'CLAUDE.md'), readFileSync(join(viejo, 'CLAUDE.md'), 'utf8').replace(/\n- Filtrar sin recargar pide[^\n]*/, ''));
        const hint = run('install.mjs', ['--target', viejo, '--check']);
        assert.match(hint.json.hints.join(' '), /1\.2\.1[\s\S]*--overwrite inc\/query\/motor\.php,src\/js\/modules\/query\.js/);
        const up = run('install.mjs', ['--target', viejo, '--overwrite', 'inc/query/motor.php,src/js/modules/query.js']);
        assert.equal(up.code, 0, up.stdout);
        assert.match(readFileSync(join(viejo, 'inc/query/motor.php'), 'utf8'), /return '_wpq';/);
        assert.match(readFileSync(join(viejo, 'src/js/modules/query.js'), 'utf8'), /const PARAM = '_wpq';/);
        assert.match(readFileSync(join(viejo, 'CLAUDE.md'), 'utf8'), /_wpq=1/, 'el bloque de CLAUDE.md se actualiza con el motor');
        assert.equal(run('install.mjs', ['--target', viejo, '--check']).code, 0);
        assert.ok(!run('install.mjs', ['--target', viejo, '--check']).json.hints.some((h) => h.startsWith('Urgente')), 'el motor al día no avisa');

        // Un motor 1.2.2 (acepta el encabezado solo): install --check y status avisan que hay que actualizar.
        writeFileSync(join(viejo, 'inc/query/motor.php'), readFileSync(join(viejo, 'inc/query/motor.php'), 'utf8').replace(`Versión del motor: ${engineVersion}`, 'Versión del motor: 1.2.2'));
        assert.match(run('install.mjs', ['--target', viejo, '--check']).json.hints.join(' '), /Urgente: el motor 1\.2\.2[\s\S]*X-WP-Query[\s\S]*vaciar la caché/);
        const estado = run('status.mjs', ['--target', viejo]);
        assert.equal(estado.json.engine.headerOnlyPartial, true);
        assert.match(estado.json.next.join(' '), /Urgente: actualizar el motor 1\.2\.2/);

        // Un motor 1.2.3 (XSS reflejado en la paginación): install --check y status avisan como urgente de seguridad.
        writeFileSync(join(viejo, 'inc/query/motor.php'), readFileSync(join(viejo, 'inc/query/motor.php'), 'utf8').replace('Versión del motor: 1.2.2', 'Versión del motor: 1.2.3'));
        const hints123 = run('install.mjs', ['--target', viejo, '--check']).json.hints.join(' ');
        assert.match(hints123, /Urgente \(seguridad\): el motor 1\.2\.3[\s\S]*XSS/);
        assert.ok(!/X-WP-Query/.test(hints123), 'un motor 1.2.3 ya no avisa del encabezado');
        const estado123 = run('status.mjs', ['--target', viejo]);
        assert.equal(estado123.json.engine.headerOnlyPartial, false);
        assert.equal(estado123.json.engine.xssPagination, true);
        assert.match(estado123.json.next.join(' '), /Urgente \(seguridad\): actualizar el motor 1\.2\.3/);
    });

    await test('install: copia el JS y lo importa una sola vez en el JS principal de Vite', () => {
        const dir = theme();
        const dry = run('install.mjs', ['--target', dir, '--dry-run']);
        assert.equal(dry.json.entry, 'src/js/main.js');
        assert.deepEqual(dry.json.wire, ['functions.php', 'src/js/main.js']);
        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        const js = readFileSync(join(dir, 'src/js/modules/query.js'), 'utf8');
        assert.ok(!/\{\{[A-Z_]+\}\}/.test(js), 'quedaron placeholders en el JS');
        assert.match(js, /export function initQuery\(/);
        const main = () => readFileSync(join(dir, 'src/js/main.js'), 'utf8');
        assert.match(main(), /import\('\.\/modules\/query\.js'\)\.then\(\(\{ initQuery \}\) => initQuery\(\)\)/);
        assert.match(main(), /import '\.\/modules\/menu\.js';/, 'no toca lo que ya tenía');
        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        assert.equal(main().split('modules/query.js').length, 2, 'no duplica el import');

        const sinVite = theme((d) => rmSync(join(d, 'vite.config.ts')));
        assert.equal(run('install.mjs', ['--target', sinVite]).code, 1);
        const conEntry = run('install.mjs', ['--target', sinVite, '--entry', 'src/js/main.js']);
        assert.equal(conEntry.code, 0, conEntry.stdout);
        assert.equal(run('install.mjs', ['--target', theme(), '--entry', '../fuera.js']).code, 1);
    });

    await test('JS: parámetros limpios de la URL', async () => {
        const dir = theme();
        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        const { queryParams, buildUrl } = await import(pathToFileURL(join(dir, 'src/js/modules/query.js')).href);
        const params = queryParams([
            ['categoria[]', 'sillas'], ['categoria[]', 'mesas'], ['categoria[]', 'sillas'],
            ['precio_min', '0'], ['precio_max', '300'], ['q', '  silla  '], ['orden', ''], ['paged', '3'], ['archivo', {}],
        ], { precio_min: '0', precio_max: '900' });
        assert.equal(params.toString(), 'categoria=sillas%2Cmesas&precio_max=300&q=silla');
        assert.equal(buildUrl('https://demo.test/productos/page/2/?x=1#a', params), 'https://demo.test/productos/page/2/?categoria=sillas,mesas&precio_max=300&q=silla');
        assert.equal(buildUrl('https://demo.test/productos/', queryParams([])), 'https://demo.test/productos/');
    });

    await test('JS: el pedido parcial usa su propia URL (_wpq) y la barra nunca la ve', async () => {
        const dir = theme();
        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        const { queryParams, cleanUrl, partialUrl } = await import(pathToFileURL(join(dir, 'src/js/modules/query.js')).href);
        assert.equal(partialUrl('https://demo.test/productos/'), 'https://demo.test/productos/?_wpq=1');
        assert.equal(partialUrl('https://demo.test/productos/page/2/?categoria=sillas,mesas&q=silla#r'), 'https://demo.test/productos/page/2/?categoria=sillas,mesas&q=silla&_wpq=1');
        assert.equal(partialUrl('https://demo.test/productos/?_wpq=1&q=x'), 'https://demo.test/productos/?q=x&_wpq=1', 'no lo repite');
        assert.equal(cleanUrl('https://demo.test/productos/?categoria=sillas,mesas&_wpq=1'), 'https://demo.test/productos/?categoria=sillas,mesas');
        assert.equal(cleanUrl('https://demo.test/productos/?_wpq=1'), 'https://demo.test/productos/');
        assert.equal(cleanUrl('https://demo.test/productos/?q=a%20b'), 'https://demo.test/productos/?q=a%20b', 'una URL sin el parámetro no cambia');
        assert.equal(queryParams([['_wpq', '1'], ['q', 'silla']]).toString(), 'q=silla', 'el parámetro no es un filtro');
    });

    await test('JS: el <head> se actualiza con el listado', async () => {
        const dir = theme();
        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        const path = join(dir, 'src/js/modules/query.js');
        const { syncHead, headFromDocument } = await import(pathToFileURL(path).href);

        // Documento simulado: lo justo para las etiquetas <link> y <meta> del <head>.
        const fakeDoc = (tags) => {
            const make = (tag, attrs = {}) => ({
                tag,
                attrs,
                getAttribute: (name) => attrs[name] ?? null,
                setAttribute: (name, value) => { attrs[name] = value; },
                remove() { list.splice(list.indexOf(this), 1); },
            });
            const list = [];
            const doc = {
                createElement: (tag) => make(tag),
                head: {
                    append: (element) => list.push(element),
                    querySelectorAll: (selector) => {
                        const key = /"([^"]+)"/.exec(selector)[1];
                        return list.filter((el) => (selector.startsWith('link') ? el.attrs.rel === key : el.attrs.name === key || el.attrs.property === key));
                    },
                },
                dump: () => list.map((el) => [el.tag, { ...el.attrs }]),
            };
            for (const [tag, attrs] of tags) list.push(make(tag, { ...attrs }));
            return doc;
        };
        const before = [
            ['link', { rel: 'canonical', href: '/tag/rutinas/' }],
            ['meta', { name: 'description', content: 'Rutinas' }],
            ['meta', { property: 'og:image', content: '/1.png' }],
            ['meta', { property: 'og:image', content: '/2.png' }],
            ['meta', { name: 'viewport', content: 'width=device-width' }],
        ];
        const doc = fakeDoc(before);
        const next = { description: 'Viajes "fáciles" <b>', 'og:image': '/3.png', 'og:title': 'Viajes', 'twitter:title': 'Viajes' };
        syncHead(next, doc);
        assert.deepEqual(doc.dump(), [
            ['meta', { name: 'description', content: 'Viajes "fáciles" <b>' }],
            ['meta', { property: 'og:image', content: '/3.png' }],
            ['meta', { name: 'viewport', content: 'width=device-width' }],
            ['meta', { property: 'og:title', content: 'Viajes' }],
            ['meta', { name: 'twitter:title', content: 'Viajes' }],
        ], 'cambia, crea, quita la canonical que ya no está y no toca las demás');
        assert.deepEqual(headFromDocument(doc), next, 'lee lo mismo que escribe');
        syncHead({ canonical: '/tag/viajes/' }, doc);
        assert.deepEqual(doc.dump().at(-1), ['link', { rel: 'canonical', href: '/tag/viajes/' }], 'crea la canonical si falta');

        const same = fakeDoc(before);
        syncHead(undefined, same);
        assert.deepEqual(same.dump(), before, 'sin datos (motor anterior) no toca nada');

        const js = readFileSync(path, 'utf8');
        const load = js.slice(js.indexOf('async function load('), js.indexOf('async function loadMore('));
        const loadMore = js.slice(js.indexOf('async function loadMore('), js.indexOf('function watchInfinite('));
        assert.match(load, /document\.title = data\.titulo;\s+syncHead\(data\.head\);\s+done\(/, 'antes de lanzar wp-query:update');
        assert.doesNotMatch(loadMore, /syncHead|document\.title/, '"cargar más" no cambia la URL ni el <head>');
        // La lista de etiquetas es la misma en el PHP y en el JS.
        const names = (text, from) => [...text.slice(text.indexOf(from), text.indexOf('];', text.indexOf(from))).matchAll(/'([^']+)'/g)].map((m) => m[1]);
        assert.deepEqual(names(js, 'const HEAD_META = ['), names(readFileSync(join(dir, 'inc/query/motor.php'), 'utf8'), '$names = ['));
    });

    // ---------- check ----------
    await test('check: el tema de ejemplo conectado pasa', () => {
        const r = run('check.mjs', ['--target', ready()]);
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.connected, 1);
        assert.equal(r.json.prefix, 'demo');
    });

    await test('check: sin motor ni definición', () => {
        const r = run('check.mjs', ['--target', theme()]);
        assert.equal(r.code, 4);
        assert.match(messages(r), /Falta el motor/);
        assert.match(messages(r), /Falta la definición del listado productos/);

        const dir = ready();
        writeFileSync(join(dir, 'inc/query/post.php'), loadDef(dir, 'inc/query/post.php').replace("'por_pagina' => 9", "'por_pagina' => 3"));
        assert.match(messages(run('check.mjs', ['--target', dir])), /La definición no coincide/);
    });

    await test('check: el JS del motor debe estar copiado e importado', () => {
        const sinJs = ready((d) => d);
        rmSync(join(sinJs, 'src/js/modules/query.js'));
        assert.match(messages(run('check.mjs', ['--target', sinJs])), /Falta el JS del motor/);
        const sinImport = ready();
        writeFileSync(join(sinImport, 'src/js/main.js'), "import './modules/menu.js';\n");
        assert.match(messages(run('check.mjs', ['--target', sinImport])), /no importa modules\/query\.js/);
    });

    await test('check: zonas data-query faltantes', () => {
        const dir = ready(all(
            change('archive-producto.php', 'data-query="resultados"', ''),
            change('archive-producto.php', 'data-query="paginacion"', ''),
            change('archive-producto.php', 'data-query="total"', ''),
        ));
        const r = run('check.mjs', ['--target', dir]);
        assert.equal(r.code, 4);
        assert.match(messages(r), /data-query="resultados"/);
        assert.match(messages(r), /data-query="paginacion"/);
        assert.match(warnings(r), /data-query="total"/);
    });

    await test('check: sin el helper, cada filtro necesita su name', () => {
        const conectar = change('specs/blog.md', '- **Comportamiento:** rejilla de entradas', '- **Query:** conectado\n- **Comportamiento:** rejilla de entradas');
        const ok = run('check.mjs', ['--target', ready(conectar)]);
        assert.equal(ok.code, 0, ok.stdout);
        assert.equal(ok.json.connected, 2);
        const r = run('check.mjs', ['--target', ready(all(conectar, change('home.php', 'name="anio"', 'name="year"')))]);
        assert.equal(r.code, 4);
        assert.match(messages(r), /Filtro "anio": falta un control con name="anio"/);
    });

    await test('check: query_posts, WP_Query en el archivo y salida sin escapar', () => {
        const dir = ready(all(
            change('archive-producto.php', 'get_header();', "get_header();\n$extra = new WP_Query(['post_type' => 'producto']);"),
            change('archive-producto.php', '<main class="container">', '<main class="container"><?php echo $total; ?>'),
            (d) => writeFileSync(join(d, 'sidebar.php'), "<?php\nquery_posts('cat=1');\n"),
        ));
        const r = run('check.mjs', ['--target', dir]);
        assert.equal(r.code, 4);
        assert.match(messages(r), /query_posts\(\) rompe la consulta principal/);
        assert.match(messages(r), /reemplaza la consulta principal/);
        assert.match(warnings(r), /sin wp_reset_postdata/);
        assert.match(warnings(r), /Salida sin escapar: echo \$total/);
    });

    await test('check: php -l detecta un error de sintaxis', () => {
        if (!php) return 'skip';
        const dir = ready(change('archive-producto.php', '<?php if (have_posts()) : ?>', '<?php if (have_posts() : ?>'));
        const r = run('check.mjs', ['--target', dir, '--php', php]);
        assert.equal(r.code, 4, r.stdout);
        assert.match(messages(r), /php -l/);
    });

    // ---------- status ----------
    await test('status: next en cada etapa', () => {
        const dir = theme();
        const first = run('status.mjs', ['--target', dir]);
        assert.equal(first.code, 0, first.stdout);
        assert.equal(first.json.engine.installed, false);
        assert.match(first.json.next[0], /install\.mjs/);
        assert.match(first.json.next.join('\n'), /Generar las definiciones: generate\.mjs \(post falta, producto falta\)/);
        assert.match(first.json.next.join('\n'), /Conectar las plantillas: blog/);

        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
        const later = run('status.mjs', ['--target', dir]);
        assert.equal(later.json.engine.upToDate, true);
        assert.deepEqual(later.json.definitions.map((d) => d.state), ['al día', 'al día']);
        assert.deepEqual(later.json.next, ['Conectar las plantillas: blog']);
        const productos = later.json.listados.find((l) => l.slug === 'productos');
        assert.deepEqual([productos.filtros, productos.connected], [7, 1]);

        const sinTabla = run('status.mjs', ['--target', theme(change('specs/blog.md', '**Filtros**', 'Sin tabla'))]);
        assert.match(sinTabla.json.next.join('\n'), /Falta la tabla "Filtros" en: blog/);
    });

    // ---------- motor PHP ----------
    await test('motor: lista blanca y armado de la consulta (php)', () => {
        if (!php) return 'skip';
        const dir = ready();
        const r = spawnSync(php, [join(skillDir, 'tests', 'motor.php'), join(dir, 'inc/query/motor.php'), join(dir, 'inc/query/producto.php'), join(dir, 'inc/query/post.php')], { encoding: 'utf8' });
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(JSON.parse(r.stdout).passed > 30);
        const lint = spawnSync(php, ['-l', join(dir, 'inc/query/motor.php')], { encoding: 'utf8' });
        assert.equal(lint.status, 0, lint.stdout);
    });

    await test('motor: una tienda de WooCommerce (php)', () => {
        if (!php) return 'skip';
        const dir = wooTheme();
        assert.equal(run('install.mjs', ['--target', dir]).code, 0);
        assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
        const r = spawnSync(php, [join(skillDir, 'tests', 'motor-woo.php'), join(dir, 'inc/query/motor.php'), join(dir, 'inc/query/producto.php')], { encoding: 'utf8' });
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.ok(JSON.parse(r.stdout).passed > 25);
    });

    // ---------- código común ----------
    await test('las copias de shared/ están al día', () => {
        const r = spawnSync(process.execPath, [join(repoDir, 'scripts', 'sync-shared.mjs'), '--check'], { encoding: 'utf8' });
        assert.equal(r.status, 0, r.stdout);
    });
} finally {
    rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${passed} pruebas pasaron${skipped ? `, ${skipped} omitidas (no hay php)` : ''}.`);
