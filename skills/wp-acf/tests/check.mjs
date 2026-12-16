#!/usr/bin/env node
// Prueba de wp-acf: generate, check e install contra un tema de ejemplo. Sin dependencias.
//
// Uso: node skills/wp-acf/tests/check.mjs
// Sale 0 si todo pasa, 1 si algo falla. El PHP del motor no se ejecuta aquí (no hay php en la prueba):
// solo se comprueba que se instale con el prefijo del tema y sin placeholders.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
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

const tmp = mkdtempSync(join(tmpdir(), 'wp-acf-'));
let passed = 0;
const test = (name, fn) => {
    try {
        fn();
        passed++;
        console.log(`ok   ${name}`);
    } catch (e) {
        console.log(`FAIL ${name}\n     ${e.message.split('\n').join('\n     ')}`);
        process.exitCode = 1;
    }
};

// Copia del tema de ejemplo; `edit` lo modifica antes de usarlo.
let counter = 0;
const theme = (edit = () => {}) => {
    const dir = join(tmp, `tema-${counter++}`);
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
const readJson = (dir, rel) => JSON.parse(readFileSync(join(dir, rel), 'utf8'));
const messages = (r) => (r.json?.errors ?? []).map((e) => e.message).join('\n');
const generated = () => {
    const dir = theme();
    const r = run('generate.mjs', ['--target', dir]);
    assert.equal(r.code, 0, r.stdout);
    return { dir, r };
};

try {
    // ---------- generate ----------
    test('generate --dry-run: resume lo que escribiría y no escribe nada', () => {
        const dir = theme();
        const r = run('generate.mjs', ['--target', dir, '--dry-run']);
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.dryRun, true);
        assert.deepEqual([...r.json.pages].sort(), ['home', 'opciones', 'producto', 'productos']);
        assert.equal(r.json.groups, 4);
        assert.deepEqual(r.json.postTypes, ['producto']);
        assert.deepEqual(r.json.taxonomies, ['categoria_producto']);
        assert.deepEqual(r.json.optionsPages.sort(), ['ajustes-del-sitio', 'archivo-de-producto']);
        assert.ok(!existsSync(join(dir, 'acf-json')), 'un dry-run no escribe');
    });

    test('generate: escribe un JSON por grupo, tipo de contenido, taxonomía y página de opciones', () => {
        const { dir, r } = generated();
        assert.equal(r.json.written.length, 9);
        const files = readdirSync(join(dir, 'acf-json'));
        assert.equal(files.filter((f) => f.startsWith('group_')).length, 4);
        assert.equal(files.filter((f) => f.startsWith('post_type_')).length, 1);
        assert.equal(files.filter((f) => f.startsWith('taxonomy_')).length, 1);
        assert.equal(files.filter((f) => f.startsWith('ui_options_page_')).length, 2);
        assert.ok(existsSync(join(dir, 'inc/acf/paginas.php')));
    });

    test('generate: el grupo de la portada trae sus secciones, subcampos, repeater y ubicación', () => {
        const { dir, r } = generated();
        const rel = r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel;
        const group = readJson(dir, rel);
        assert.equal(group.title, 'Inicio');
        assert.deepEqual(group.location, [[{ param: 'page_type', operator: '==', value: 'front_page' }]]);
        const hero = group.fields[0];
        assert.equal(hero.name, 'home_hero');
        assert.equal(hero.type, 'group');
        assert.equal(hero['aria-label'], '', 'ACF usa "aria-label" con guion');
        assert.equal(group.display_title, '');
        assert.deepEqual(hero.sub_fields.map((f) => f.name), ['titulo', 'boton', 'slides']);
        const titulo = hero.sub_fields[0];
        assert.equal(titulo.required, 1);
        assert.equal(titulo.instructions, 'Título principal de la portada.');
        assert.equal(hero.sub_fields[2].sub_fields[0].instructions, 'Foto del slider. Recomendado: hasta 2000 px en el lado más largo, horizontal.', 'la recomendación de imagen pasa tal cual');
        assert.equal(titulo.maxlength, '', 'sin límites impuestos');
        assert.equal(titulo.label, 'Título');
        const slides = hero.sub_fields[2];
        assert.equal(slides.type, 'repeater');
        assert.deepEqual(slides.sub_fields.map((f) => [f.name, f.type]), [['imagen', 'image'], ['alt', 'text']]);
        assert.equal(slides.max, 0, 'sin límite de filas');
        assert.equal(slides.min, 0, 'sin mínimo de filas');
    });

    test('generate: "Máximo" y "Mínimo" en la fila de un repetidor ponen sus límites de filas', () => {
        const row = '| `home_hero_slides` | repeater | Fotos del slider | — | sí |';
        const withText = (text) => change('specs/home.md', row, row.replace('Fotos del slider', text));
        const slidesOf = (text) => {
            const dir = theme(withText(text));
            const r = run('generate.mjs', ['--target', dir]);
            assert.equal(r.code, 0, r.stdout);
            return readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel).fields[0].sub_fields[2];
        };
        const both = slidesOf('Fotos del slider. Máximo: 6. Mínimo: 2');
        assert.deepEqual([both.min, both.max], [2, 6]);
        assert.match(both.instructions, /Máximo: 6/, 'el texto sigue en la ayuda del campo');
        const short = slidesOf('Fotos del slider. Máx. 4 filas');
        assert.deepEqual([short.min, short.max], [0, 4]);
        const onlyMin = slidesOf('Fotos del slider. mínimo de 3');
        assert.deepEqual([onlyMin.min, onlyMin.max], [3, 0]);
        const prose = slidesOf('Fotos del slider, el máximo permitido por el diseño');
        assert.deepEqual([prose.min, prose.max], [0, 0], 'una palabra sin número no es un límite');

        // Fuera de un repetidor no se aplica ni da error.
        const dir = theme(change('specs/home.md', 'Título principal de la portada. |', 'Título principal de la portada. Máximo: 3 |'));
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const titulo = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel).fields[0].sub_fields[0];
        assert.equal(titulo.maxlength, '');
    });

    test('generate: un límite de filas inválido es un error', () => {
        const row = '| `home_hero_slides` | repeater | Fotos del slider | — | sí |';
        const bad = (text) => run('generate.mjs', ['--target', theme(change('specs/home.md', row, row.replace('Fotos del slider', text))), '--dry-run']);
        const zero = bad('Fotos del slider. Máximo: 0');
        assert.equal(zero.code, 4, zero.stdout);
        assert.match(messages(zero), /home_hero_slides: "Máximo" debe ser un número de 1 o más/);
        const swapped = bad('Fotos del slider. Mínimo: 5. Máximo: 3');
        assert.match(messages(swapped), /"Mínimo" \(5\) no puede ser mayor que "Máximo" \(3\)/);
    });

    test('generate: ubicaciones de opciones y de tipo de contenido', () => {
        const { dir, r } = generated();
        const loc = (name) => readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === name).rel).location[0][0];
        assert.deepEqual(loc('opciones'), { param: 'options_page', operator: '==', value: 'ajustes-del-sitio' });
        assert.deepEqual(loc('productos'), { param: 'options_page', operator: '==', value: 'archivo-de-producto' });
        assert.deepEqual(loc('producto'), { param: 'post_type', operator: '==', value: 'producto' });
    });

    test('generate: tipo de contenido, taxonomía y opciones en español y sin PHP', () => {
        const { dir, r } = generated();
        const pt = readJson(dir, r.json.files.find((f) => f.kind === 'post_type').rel);
        assert.equal(pt.post_type, 'producto');
        assert.equal(pt.labels.name, 'Productos');
        assert.equal(pt.labels.singular_name, 'Producto');
        assert.deepEqual(pt.taxonomies, ['categoria_producto']);
        const tax = readJson(dir, r.json.files.find((f) => f.kind === 'taxonomy').rel);
        assert.equal(tax.taxonomy, 'categoria_producto');
        assert.deepEqual(tax.object_type, ['producto']);
        assert.equal(tax.hierarchical, true);
        assert.equal(tax.labels.name, 'Categorías de producto');
        const options = r.json.files.filter((f) => f.kind === 'options_page').map((f) => readJson(dir, f.rel));
        const site = options.find((o) => o.menu_slug === 'ajustes-del-sitio');
        const archive = options.find((o) => o.menu_slug === 'archivo-de-producto');
        assert.equal(site.parent_slug, '');
        assert.equal(archive.parent_slug, 'ajustes-del-sitio', 'las demás páginas de opciones cuelgan de Ajustes del sitio');
        assert.equal(site.page_title, 'Ajustes del sitio');
    });

    test('generate: select con opciones, número, galería y true_false', () => {
        const { dir, r } = generated();
        const group = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'producto').rel);
        const byName = Object.fromEntries(group.fields[0].sub_fields.map((f) => [f.name, f]));
        assert.deepEqual(byName.material.choices, { madera: 'Madera', metal: 'Metal', tela: 'Tela' });
        assert.equal(byName.precio.type, 'number');
        assert.equal(byName.galeria.type, 'gallery');
        assert.equal(byName.destacado.ui, 1);
    });

    // Un relationship en el hero de la portada que elige productos.
    const relRow = (text) => change('specs/home.md',
        '| `home_hero_slides` | repeater |',
        `| \`home_hero_destacados\` | relationship | ${text} | — | no |\n| \`home_hero_slides\` | repeater |`);

    test('generate: relationship elige entradas del contenido que nombra, con límites y devuelve IDs', () => {
        const fieldOf = (text) => {
            const dir = theme(relRow(text));
            const r = run('generate.mjs', ['--target', dir]);
            assert.equal(r.code, 0, r.stdout);
            return readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel).fields[0].sub_fields.find((f) => f.name === 'destacados');
        };
        const field = fieldOf('Productos destacados de la portada. Contenido: producto. Máximo: 4');
        assert.equal(field.type, 'relationship');
        assert.deepEqual(field.post_type, ['producto']);
        assert.deepEqual(field.post_status, ['publish']);
        assert.equal(field.return_format, 'id');
        assert.deepEqual([field.min, field.max], [0, 4]);
        assert.deepEqual(field.filters, ['search', 'taxonomy'], 'producto tiene taxonomía: se puede filtrar por ella');
        assert.match(field.instructions, /Contenido: producto/);
        const free = fieldOf('Productos relacionados. Contenido: `producto`');
        assert.deepEqual([free.min, free.max], [0, 0], 'sin límite si el spec no lo dice');
        assert.deepEqual(free.post_type, ['producto']);
    });

    const taxRow = (text) => change('specs/home.md',
        '| `home_hero_slides` | repeater |',
        `| \`home_hero_categoria\` | taxonomy | ${text} | — | no |\n| \`home_hero_slides\` | repeater |`);

    test('generate: taxonomy apunta a una taxonomía nativa y guarda el ID del término sin crear nada', () => {
        const dir = theme(taxRow('Categoría de la portada. Taxonomía: category'));
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const field = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel).fields[0].sub_fields.find((f) => f.name === 'categoria');
        assert.equal(field.type, 'taxonomy');
        assert.equal(field.taxonomy, 'category');
        assert.equal(field.return_format, 'id');
        assert.equal(field.save_terms, 0);
        assert.equal(field.add_term, 0);
        assert.ok(!r.json.files.some((f) => f.kind === 'taxonomy' && f.name === 'category'), 'no registra la taxonomía nativa');
    });

    test('generate: un taxonomy sin taxonomía o con una que no existe es un error', () => {
        const bad = (text) => run('generate.mjs', ['--target', theme(taxRow(text)), '--dry-run']);
        const none = bad('Categoría de la portada');
        assert.equal(none.code, 4, none.stdout);
        assert.match(messages(none), /home_hero_categoria: un taxonomy necesita "Taxonomía: <clave>"/);
        const unknown = bad('Categoría. Taxonomía: rubro');
        assert.match(messages(unknown), /home_hero_categoria: la taxonomía "rubro" no es nativa/);
    });

    test('check: taxonomy con otra taxonomía en el JSON', () => {
        const dir = theme(taxRow('Categoría. Taxonomía: category'));
        const g = run('generate.mjs', ['--target', dir]);
        assert.equal(g.code, 0, g.stdout);
        const rel = g.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel;
        const json = readJson(dir, rel);
        json.fields[0].sub_fields.find((f) => f.name === 'categoria').taxonomy = 'post_tag';
        writeFileSync(join(dir, rel), JSON.stringify(json));
        const r = run('check.mjs', ['--target', dir]);
        assert.equal(r.code, 4);
        assert.match(messages(r), /home_hero_categoria: el spec usa la taxonomía "category" y el JSON "post_tag"/);
    });

    // Tipos que reciben su configuración de la descripción del spec.
    const rowsAfter = (rows) => change('specs/home.md', '| `home_hero_slides` | repeater |', `${rows.join('\n')}\n| \`home_hero_slides\` | repeater |`);
    const homeFields = (rows) => {
        const dir = theme(rowsAfter(rows));
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const json = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel);
        return { dir, fields: Object.fromEntries(json.fields[0].sub_fields.map((f) => [f.name, f])) };
    };

    test('generate: post_object, page_link y user eligen contenidos o roles que nombra la descripción', () => {
        const { fields } = homeFields([
            '| `home_hero_pagina` | page_link | Página del botón | — | no |',
            '| `home_hero_producto` | post_object | Producto principal. Contenido: producto. Múltiple | — | sí |',
            '| `home_hero_autor` | user | Responsable. Rol: editor, author | — | no |',
        ]);
        assert.deepEqual(fields.pagina.post_type, ['page'], 'sin Contenido: elige páginas');
        assert.equal(fields.pagina.type, 'page_link');
        assert.deepEqual(fields.producto.post_type, ['producto']);
        assert.equal(fields.producto.multiple, 1);
        assert.equal(fields.producto.allow_null, 0, 'requerido no admite vacío');
        assert.equal(fields.producto.return_format, 'id');
        assert.deepEqual(fields.autor.role, ['editor', 'author']);
        assert.equal(fields.autor.return_format, 'id');
    });

    test('generate: google_map, range, password, selectores de hora, message, tab y accordion', () => {
        const { fields } = homeFields([
            '| `home_hero_tab_datos` | tab | Datos | — | no |',
            '| `home_hero_mapa` | google_map | Ubicación de la oficina | — | no |',
            '| `home_hero_nivel` | range | Nivel. Mínimo: 1. Máximo: 5 | — | no |',
            '| `home_hero_clave` | password | Clave de acceso | — | no |',
            '| `home_hero_hora` | time_picker | Hora de apertura | — | no |',
            '| `home_hero_inicio` | date_time_picker | Inicio del evento | — | no |',
            '| `home_hero_aviso` | message | Estas fotos salen en el slider | — | no |',
            '| `home_hero_acordeon` | accordion | Más datos | — | no |',
        ]);
        assert.equal(fields.mapa.type, 'google_map');
        assert.deepEqual([fields.nivel.min, fields.nivel.max], [1, 5]);
        assert.equal(fields.hora.return_format, 'H:i');
        assert.equal(fields.inicio.display_format, 'd/m/Y H:i');
        assert.equal(fields.aviso.message, 'Estas fotos salen en el slider');
        assert.equal(fields.aviso.instructions, '');
        assert.equal(fields.tab_datos.type, 'tab');
        assert.equal(fields.acordeon.type, 'accordion');
        assert.equal(fields.clave.type, 'password');
    });

    test('generate: flexible_content con layouts, y check compara layouts y claves', () => {
        const rows = [
            '| `home_hero_bloques` | flexible_content | Bloques de la portada. Máximo: 6 | — | no |',
            '| `home_hero_bloques.texto` | group | Un bloque de texto | — | no |',
            '| `home_hero_bloques.texto.titulo` | text | Título del bloque | — | sí |',
            '| `home_hero_bloques.foto` | group | Un bloque con foto | — | no |',
            '| `home_hero_bloques.foto.imagen` | image | Foto del bloque | — | sí |',
        ];
        const { dir, fields } = homeFields(rows);
        const flex = fields.bloques;
        assert.equal(flex.type, 'flexible_content');
        assert.equal(flex.max, 6);
        const layouts = Object.values(flex.layouts);
        assert.deepEqual(layouts.map((l) => l.name), ['texto', 'foto']);
        assert.deepEqual(layouts[0].sub_fields.map((f) => f.name), ['titulo']);
        assert.equal(layouts[1].sub_fields[0].type, 'image');
        for (const [key, layout] of Object.entries(flex.layouts)) assert.equal(layout.key, key);
        // el JSON generado pasa el check del tema (los layouts cuentan como campos del spec)
        const ok = run('check.mjs', ['--target', dir, '--page', 'home']);
        assert.ok(!messages(ok).includes('bloques'), messages(ok));
        // un layout quitado del JSON se detecta
        const rel = readdirSync(join(dir, 'acf-json')).find((n) => n.startsWith('group_') && readFileSync(join(dir, 'acf-json', n), 'utf8').includes('bloques'));
        const json = readJson(dir, `acf-json/${rel}`);
        const flexField = json.fields[0].sub_fields.find((f) => f.name === 'bloques');
        delete flexField.layouts[Object.keys(flexField.layouts)[1]];
        writeFileSync(join(dir, 'acf-json', rel), JSON.stringify(json, null, 4));
        const broken = run('check.mjs', ['--target', dir, '--page', 'home']);
        assert.match(messages(broken), /El campo home_hero_bloques\.foto del spec no está en el JSON/);
    });

    test('generate: un flexible_content sin layouts o con un layout que no es group es un error', () => {
        const bad = (rows) => run('generate.mjs', ['--target', theme(rowsAfter(rows)), '--dry-run']);
        const none = bad(['| `home_hero_bloques` | flexible_content | Bloques | — | no |']);
        assert.equal(none.code, 4, none.stdout);
        assert.match(messages(none), /home_hero_bloques: un flexible_content necesita layouts/);
        const notGroup = bad([
            '| `home_hero_bloques` | flexible_content | Bloques | — | no |',
            '| `home_hero_bloques.texto` | text | Un bloque | — | no |',
        ]);
        assert.match(messages(notGroup), /home_hero_bloques\.texto: un layout de home_hero_bloques es una fila de tipo group/);
    });

    test('generate: clone apunta a un campo o grupo de los specs y falla si no existe', () => {
        const { fields } = homeFields(['| `home_hero_copia` | clone | Repite el botón. Clonar: home_hero_boton | — | no |']);
        assert.equal(fields.copia.type, 'clone');
        assert.equal(fields.copia.clone.length, 1);
        assert.equal(fields.copia.clone[0], fields.boton.key);
        const bad = (text) => run('generate.mjs', ['--target', theme(rowsAfter([`| \`home_hero_copia\` | clone | ${text} | — | no |`])), '--dry-run']);
        const none = bad('Repite algo');
        assert.equal(none.code, 4, none.stdout);
        assert.match(messages(none), /home_hero_copia: un clone necesita "Clonar: <campo>"/);
        assert.match(messages(bad('Repite. Clonar: home_hero_nada')), /"Clonar: home_hero_nada" no es un campo ni un grupo/);
    });

    test('generate: post_object con un contenido que no existe es un error', () => {
        const r = run('generate.mjs', ['--target', theme(rowsAfter(['| `home_hero_producto` | post_object | Producto. Contenido: servicio | — | no |'])), '--dry-run']);
        assert.equal(r.code, 4, r.stdout);
        assert.match(messages(r), /home_hero_producto: el contenido "servicio" no está en "Contenido dinámico"/);
    });

    test('check: un _term sin taxonomy en una carga es un error', () => {
        const { dir } = generated();
        const seedPath = join(dir, 'inc/acf/seed/home.php');
        const seed = readFileSync(seedPath, 'utf8');
        writeFileSync(seedPath, seed.replace("'fields' => [", "'fields' => [\n        'x' => ['_term' => 'especiales'],\n        'y' => ['_term' => 'noticias', 'taxonomy' => 'category'],"));
        const r = run('check.mjs', ['--target', dir]);
        assert.match(messages(r), /\['_term' => 'especiales'\] necesita 'taxonomy'/);
        assert.ok(!messages(r).includes("'noticias'"), 'un _term con taxonomy pasa');
    });

    test('generate: un relationship sin contenido o con un contenido que no existe es un error', () => {
        const bad = (text) => run('generate.mjs', ['--target', theme(relRow(text)), '--dry-run']);
        const none = bad('Productos destacados');
        assert.equal(none.code, 4, none.stdout);
        assert.match(messages(none), /home_hero_destacados: un relationship necesita "Contenido: <contenido>"/);
        const unknown = bad('Servicios destacados. Contenido: servicio');
        assert.match(messages(unknown), /home_hero_destacados: el contenido "servicio" no está en "Contenido dinámico"/);
        const limit = bad('Productos. Contenido: producto. Máximo: 0');
        assert.match(messages(limit), /home_hero_destacados: "Máximo" debe ser un número de 1 o más/);
    });

    test('generate: claves estables y sin cambios si no cambia el spec', () => {
        const { dir, r } = generated();
        const before = Object.fromEntries(r.json.files.map((f) => [f.rel, readFileSync(join(dir, f.rel), 'utf8')]));
        const again = run('generate.mjs', ['--target', dir]);
        assert.equal(again.code, 0, again.stdout);
        assert.equal(again.json.written.length, 0);
        assert.equal(again.json.unchanged.length, 8 + 1, 'los 8 JSON y paginas.php');
        for (const [rel, text] of Object.entries(before)) assert.equal(readFileSync(join(dir, rel), 'utf8'), text, rel);
    });

    test('generate: un cambio en el spec es un conflicto que se resuelve con --overwrite', () => {
        const { dir, r } = generated();
        change('specs/opciones.md', '© Demo', '© Demo 2026')(dir);
        change('specs/opciones.md', '| `opciones_pie_copyright` | text |', '| `opciones_pie_telefono` | text | Teléfono del pie | (01) 500 | no |\n| `opciones_pie_copyright` | text |')(dir);
        const blocked = run('generate.mjs', ['--target', dir]);
        assert.equal(blocked.code, 2, blocked.stdout);
        const rel = r.json.files.find((f) => f.kind === 'group' && f.name === 'opciones').rel;
        assert.deepEqual(blocked.json.unresolved, [rel]);
        const done = run('generate.mjs', ['--target', dir, '--overwrite', rel]);
        assert.equal(done.code, 0, done.stdout);
        assert.deepEqual(readJson(dir, rel).fields[0].sub_fields.map((f) => f.name), ['telefono', 'copyright']);
        change('specs/opciones.md', '| `opciones_pie_copyright` | text |', '| `opciones_pie_correo` | email | Correo del pie | a@b.pe | no |\n| `opciones_pie_copyright` | text |')(dir);
        const skipped = run('generate.mjs', ['--target', dir, '--skip', rel]);
        assert.equal(skipped.code, 0, skipped.stdout);
        assert.deepEqual(skipped.json.skipped, [rel]);
        assert.deepEqual(readJson(dir, rel).fields[0].sub_fields.map((f) => f.name), ['telefono', 'copyright'], 'lo omitido no cambia');
    });

    test('generate: solo toma el estado pedido y respeta --page', () => {
        const dir = theme();
        const some = run('generate.mjs', ['--target', dir, '--dry-run', '--page', 'home']);
        assert.deepEqual(some.json.pages, ['home']);
        const more = run('generate.mjs', ['--target', dir, '--dry-run', '--states', 'aplicado,pendiente']);
        assert.ok(more.json.pages.includes('nosotros'));
        const none = run('generate.mjs', ['--target', dir, '--dry-run', '--page', 'nosotros']);
        assert.equal(none.code, 1);
        const unknown = run('generate.mjs', ['--target', dir, '--dry-run', '--page', 'nada']);
        assert.equal(unknown.code, 1);
    });

    test('generate: paginas.php lista las páginas estáticas con el estado pedido', () => {
        const { dir } = generated();
        const php = readFileSync(join(dir, 'inc/acf/paginas.php'), 'utf8');
        assert.match(php, /'home' => \['titulo' => 'Inicio', 'slug' => 'inicio', 'frente' => true, 'plantilla' => '', 'padre' => ''\]/);
        assert.ok(!php.includes("'productos'"), 'un listado no es una página de WordPress');
        assert.ok(!php.includes("'nosotros'"), 'está pendiente');
        const more = theme();
        run('generate.mjs', ['--target', more, '--states', 'aplicado,pendiente']);
        assert.match(readFileSync(join(more, 'inc/acf/paginas.php'), 'utf8'), /'nosotros' => \['titulo' => 'Nosotros', 'slug' => 'nosotros', 'frente' => false, 'plantilla' => 'pages\/template-nosotros\.php', 'padre' => ''\]/);
    });

    // equipo.md: una copia de nosotros.md (pendiente) que cuelga de `padre`.
    const child = (parent) => (dir) => {
        const text = readFileSync(join(dir, 'specs/nosotros.md'), 'utf8').replace(/\r\n/g, '\n');
        writeFileSync(join(dir, 'specs/equipo.md'), text.replaceAll('nosotros', 'equipo').replaceAll('Nosotros', 'Equipo')
            .replace('- **Notas de página:**', `- **Padre:** ${parent}\n- **Notas de página:**`));
        change('specs/_index.md', '<!-- design-import:paginas:fin -->', '| Equipo | [equipo.md](equipo.md) | `pages/template-equipo.php` | pendiente |\n<!-- design-import:paginas:fin -->')(dir);
    };
    const pending = ['--states', 'aplicado,pendiente'];

    test('generate: el listado del blog (página de entradas) entra en paginas.php con entradas y posts_page', () => {
        // Un listado real del blog: Origen post, Ubicación "página de entradas" y plantilla home.php.
        const dir = theme(all(
            change('specs/_shared.md', '| producto | cpt |', '| producto | post |'),
            change('specs/productos.md', 'página de opciones: archivo de producto', 'página de entradas (posts page)'),
            change('specs/_index.md', '| `archive-producto.php` | aplicado |', '| `home.php` | aplicado |'),
        ));
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const group = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'productos').rel);
        assert.deepEqual(group.location, [[{ param: 'page_type', operator: '==', value: 'posts_page' }]]);
        const php = readFileSync(join(dir, 'inc/acf/paginas.php'), 'utf8');
        assert.match(php, /'productos' => \['titulo' => 'Productos', 'slug' => 'productos', 'frente' => false, 'plantilla' => '', 'padre' => '', 'entradas' => true\]/);
        assert.match(php, /'home' => \[.*'frente' => true/, 'la portada sigue en la lista');
        assert.ok(!/'producto' =>/.test(php), 'el detalle no es una página de WordPress');
        const engine = readFileSync(join(skillDir, 'templates/inc/acf/runner.php.tpl'), 'utf8');
        assert.match(engine, /update_option\('page_for_posts', \$id\)/);
    });

    test('generate: una página hija lleva su padre y va después de él en paginas.php', () => {
        const dir = theme(child('nosotros'));
        const r = run('generate.mjs', ['--target', dir, ...pending]);
        assert.equal(r.code, 0, r.stdout);
        const php = readFileSync(join(dir, 'inc/acf/paginas.php'), 'utf8');
        assert.match(php, /'equipo' => \[.*'slug' => 'equipo', .*'padre' => 'nosotros'\]/);
        assert.match(php, /'nosotros' => \[.*'padre' => ''\]/);
        assert.match(php, /'home' => \[.*'frente' => true, 'plantilla' => '', 'padre' => ''\]/);
        assert.ok(php.indexOf("'nosotros' =>") < php.indexOf("'equipo' =>"), 'el padre va antes que la hija');
    });

    test('generate: errores del padre', () => {
        const bad = (edit, states = pending) => run('generate.mjs', ['--target', theme(edit), '--dry-run', ...states]);
        const stateless = bad(child('home'), ['--states', 'pendiente']);
        assert.equal(stateless.code, 4, stateless.stdout);
        assert.match(messages(stateless), /Padre "home": está aplicado; aplícala primero o inclúyela en --states/);
        assert.match(messages(bad(child('productos'))), /Padre "productos": no es una página estática/);
        const cycle = bad(all(child('nosotros'), change('specs/nosotros.md', '- **Notas de página:**', '- **Padre:** equipo\n- **Notas de página:**')));
        assert.equal(cycle.json.errors.length, 1, cycle.stdout);
        assert.match(messages(cycle), /ciclo \(.+ → .+ → .+\)/);
    });

    test('generate y check: avisan de un contenido declarado que ningún spec usa', () => {
        const full = run('generate.mjs', ['--target', theme(), '--dry-run']);
        assert.deepEqual(full.json.warnings, [], full.stdout);
        const partial = run('generate.mjs', ['--target', theme(), '--dry-run', '--page', 'home']);
        assert.equal(partial.code, 0, partial.stdout);
        assert.equal(partial.json.warnings.length, 1, partial.stdout);
        assert.match(partial.json.warnings[0].message, /Contenido "producto": ningún spec .* no se genera su tipo de contenido ni sus taxonomías \(categoria_producto\)/);
        assert.deepEqual(partial.json.postTypes, []);
        const { dir } = generated();
        const checked = run('check.mjs', ['--target', dir, '--page', 'home']);
        assert.ok(checked.json.warnings.some((w) => /Contenido "producto": ningún spec/.test(w.message)), checked.stdout);
    });

    test('generate: errores del spec que impiden generar', () => {
        const bad = (edit) => run('generate.mjs', ['--target', theme(edit), '--dry-run']);
        const type = bad(change('specs/producto.md', '| `producto_ficha_precio` | number |', '| `producto_ficha_precio` | holograma |'));
        assert.equal(type.code, 4);
        assert.match(messages(type), /holograma.*aún no lo genera/);
        const choices = bad(change('specs/producto.md', ' Opciones: Madera, Metal, Tela', ''));
        assert.match(messages(choices), /necesita "Opciones: a, b, c"/);
        const location = bad(change('specs/home.md', 'página de inicio (front page)', 'en algún lado'));
        assert.match(messages(location), /Ubicación no reconocida/);
        const parent = bad(change('specs/home.md', '| `home_hero_slides` | repeater | Fotos del slider | — | sí |\n', ''));
        assert.match(messages(parent), /falta la fila del campo "home_hero_slides"/);
        const content = bad(change('specs/producto.md', 'tipo de contenido = producto', 'tipo de contenido = servicio'));
        assert.match(messages(content), /"servicio" que no está en "Contenido dinámico"/);
        const long = bad(all(
            change('specs/_shared.md', '| producto | cpt |', '| producto_con_nombre_muy_largo | cpt |'),
            change('specs/producto.md', 'tipo de contenido = producto', 'tipo de contenido = producto_con_nombre_muy_largo'),
        ));
        assert.match(messages(long), /hasta 20 caracteres/);
    });

    // ---------- check ----------
    const checked = (edit = () => {}, args = []) => {
        const { dir } = generated();
        edit(dir);
        return { dir, r: run('check.mjs', ['--target', dir, ...args]) };
    };

    test('check: el tema de ejemplo pasa', () => {
        const { r } = checked();
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.pages, 4);
        assert.equal(r.json.connected, 2);
        assert.equal(r.json.groups, 4);
        assert.deepEqual(r.json.errors, []);
    });

    test('check: falta el JSON de una página', () => {
        const { r } = checked((dir) => {
            const home = readdirSync(join(dir, 'acf-json')).filter((f) => f.startsWith('group_')).find((f) => JSON.parse(readFileSync(join(dir, 'acf-json', f), 'utf8')).title === 'Inicio');
            rmSync(join(dir, 'acf-json', home));
        });
        assert.equal(r.code, 4);
        assert.match(messages(r), /Falta el JSON de la página home/);
    });

    test('check: un campo del spec que falta, que sobra o con otro tipo en el JSON', () => {
        const edited = (mutate) => checked((dir) => {
            const file = readdirSync(join(dir, 'acf-json')).filter((f) => f.startsWith('group_')).find((f) => JSON.parse(readFileSync(join(dir, 'acf-json', f), 'utf8')).title === 'Inicio');
            const json = readJson(dir, `acf-json/${file}`);
            mutate(json);
            writeFileSync(join(dir, 'acf-json', file), JSON.stringify(json, null, 4));
        }).r;
        assert.match(messages(edited((json) => json.fields[0].sub_fields.pop())), /El campo home_hero_slides del spec no está en el JSON/);
        assert.match(messages(edited((json) => json.fields[0].sub_fields.push({ key: 'field_extra', name: 'extra', type: 'text' }))), /home_hero_extra está en el JSON pero no en el spec/);
        assert.match(messages(edited((json) => { json.fields[0].sub_fields[0].type = 'textarea'; })), /home_hero_titulo: el spec dice text y el JSON textarea/);
        assert.match(messages(edited((json) => { json.fields[0].sub_fields[0].required = 0; })), /home_hero_titulo: "Requerido" no coincide/);
        assert.match(messages(edited((json) => { json.location = [[{ param: 'page_type', operator: '==', value: 'posts_page' }]]; })), /La ubicación del JSON no coincide/);
        assert.match(messages(edited((json) => { json.fields[0].sub_fields[2].max = 3; })), /home_hero_slides: el spec dice mínimo 0 y máximo 0 .* y el JSON 0 y 3/);
    });

    test('check: un límite de filas escrito en el spec después de generar pide generar de nuevo', () => {
        const row = '| `home_hero_slides` | repeater | Fotos del slider | — | sí |';
        const { r } = checked(change('specs/home.md', row, row.replace('Fotos del slider', 'Fotos del slider. Máximo: 6')));
        assert.equal(r.code, 4);
        assert.match(messages(r), /home_hero_slides: el spec dice mínimo 0 y máximo 6 .* y el JSON 0 y 0: corre generate\.mjs/);
    });

    test('check: relationship con otro contenido o límite en el JSON, y _item de la carga', () => {
        const relChecked = (edit = () => {}) => {
            const dir = theme(relRow('Productos destacados. Contenido: producto. Máximo: 4'));
            const r = run('generate.mjs', ['--target', dir]);
            assert.equal(r.code, 0, r.stdout);
            const rel = r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel;
            edit(dir, rel);
            return run('check.mjs', ['--target', dir]);
        };
        const ok = relChecked();
        assert.equal(ok.code, 0, ok.stdout);
        const mutate = (fn) => (dir, rel) => {
            const json = readJson(dir, rel);
            fn(json.fields[0].sub_fields.find((f) => f.name === 'destacados'));
            writeFileSync(join(dir, rel), JSON.stringify(json, null, 4));
        };
        assert.match(messages(relChecked(mutate((f) => { f.post_type = ['post']; }))), /home_hero_destacados: el spec elige entre "producto" y el JSON entre "post"/);
        assert.match(messages(relChecked(mutate((f) => { f.max = 0; }))), /home_hero_destacados: el spec dice mínimo 0 y máximo 4/);

        const seedRel = (id) => (dir) => {
            writeFileSync(join(dir, 'inc/acf/seed/producto.php'), "<?php\nreturn ['post_type' => 'producto', 'items' => [['id' => 'producto-1', 'titulo' => 'Silla']]];\n");
            change('inc/acf/seed/home.php', "'slides' =>", `'destacados' => [['_item' => '${id}']],\n            'slides' =>`)(dir);
        };
        const known = relChecked(seedRel('producto-1'));
        assert.equal(known.code, 0, known.stdout);
        const missing = relChecked(seedRel('producto-9'));
        assert.equal(missing.code, 4);
        assert.match(messages(missing), /\['_item' => 'producto-9'\] no es el 'id' de ningún elemento de ejemplo/);
    });

    test('install: el motor resuelve _item y carga primero los elementos de ejemplo', () => {
        const engine = readFileSync(join(skillDir, 'templates/inc/acf/runner.php.tpl'), 'utf8');
        assert.match(engine, /case '_item':/);
        for (const marker of ['_file', '_page', '_item', '_post', '_term', '_user']) assert.ok(engine.includes(`'${marker}'`), `el motor no resuelve ${marker}`);
        assert.match(engine, /wp_insert_term\(\$name, \$taxonomy, \['slug' => \$slug\]\)/, '_term crea el término que no existe');
        assert.match(engine, /uksort\(\$seeds, fn\(\$a, \$b\) => \[empty\(\$seeds\[\$a\]\['items'\]\)/);
    });

    test('check: claves repetidas entre archivos', () => {
        const { r } = checked((dir) => {
            const files = readdirSync(join(dir, 'acf-json')).filter((f) => f.startsWith('group_'));
            const first = readJson(dir, `acf-json/${files[0]}`);
            const second = readJson(dir, `acf-json/${files[1]}`);
            second.fields[0].key = first.fields[0].key;
            writeFileSync(join(dir, 'acf-json', files[1]), JSON.stringify(second, null, 4));
        });
        assert.match(messages(r), /La clave field_.* también está en/);
    });

    test('check: la plantilla de una sección conectada debe leer su grupo', () => {
        const hero = 'template-parts/pages/home/hero.php';
        assert.match(messages(checked(change(hero, "get_field('home_hero')", "get_field('otro')")).r), /falta get_field\('home_hero'\)/);
        const footer = checked(change('footer.php', "get_field('opciones_pie', 'option')", "get_field('opciones_pie')")).r;
        assert.match(messages(footer), /lee get_field\('opciones_pie', 'option'\)/);
    });

    test('check: el texto fijo que sigue en la plantilla avisa', () => {
        const { r } = checked(change('template-parts/pages/home/hero.php', '<h1><?= esc_html($hero[\'titulo\'] ?? \'\') ?></h1>', '<h1>Hacemos crecer tu negocio</h1>'));
        assert.equal(r.code, 0, r.stdout);
        assert.ok(r.json.warnings.some((w) => /home_hero_titulo.*sigue fijo en la plantilla/.test(w.message)), JSON.stringify(r.json.warnings));
    });

    test('check: el texto fijo con marcadores (*…*, ~…~) que sigue en la plantilla también avisa', () => {
        for (const [i, texto] of ['Hacemos *crecer* tu negocio', 'Hacemos ~crecer~ tu negocio'].entries()) {
            const { r } = checked(all(
                change('specs/home.md', '| Hacemos crecer tu negocio |', `| ${texto} |`),
                change('inc/acf/seed/home.php', "'titulo' => 'Hacemos crecer tu negocio'", `'titulo' => '${texto}'`),
                change('template-parts/pages/home/hero.php', '<h1><?= esc_html($hero[\'titulo\'] ?? \'\') ?></h1>', `<h1><?= copam_theme_highlight('${texto}') ?></h1>`),
            ));
            assert.equal(r.code, 0, `${i}: ${r.stdout}`);
            assert.ok(r.json.warnings.some((w) => /home_hero_titulo.*sigue fijo en la plantilla/.test(w.message)), JSON.stringify(r.json.warnings));
        }
    });

    test('check: la carga debe existir y traer el grupo, los textos y los archivos', () => {
        const noSeed = checked((dir) => rmSync(join(dir, 'inc/acf/seed/home.php'))).r;
        assert.match(messages(noSeed), /Falta la carga inc\/acf\/seed\/home\.php/);
        const noGroup = checked(change('inc/acf/seed/home.php', "'home_hero' =>", "'otro' =>")).r;
        assert.match(messages(noGroup), /no trae el grupo home_hero/);
        const noText = checked(change('inc/acf/seed/home.php', "'titulo' => 'Hacemos crecer tu negocio'", "'titulo' => 'Otro'")).r;
        assert.match(messages(noText), /home_hero_titulo: el valor actual/);
        const noFile = checked(change('inc/acf/seed/home.php', 'assets/img/hero.webp', 'assets/img/nada.webp')).r;
        assert.match(messages(noFile), /El archivo "assets\/img\/nada\.webp" de la carga no existe/);
        const noPage = checked(change('inc/acf/seed/home.php', "'page'   => 'home'", "'page'   => 'otra'")).r;
        assert.match(messages(noPage), /lleva 'page' => 'home'/);
        const noOption = checked(change('inc/acf/seed/opciones.php', "'option' => true", "'option' => false")).r;
        assert.match(messages(noOption), /lleva 'option' => true/);
    });

    test('check: un valor actual con * o | se compara sin esos marcadores, igual que la carga', () => {
        const texto = 'Los campos con * son obligatorios.';
        const { r } = checked(all(
            change('specs/home.md', '| Hacemos crecer tu negocio |', `| ${texto} |`),
            change('inc/acf/seed/home.php', "'titulo' => 'Hacemos crecer tu negocio'", `'titulo' => '${texto}'`),
        ));
        assert.equal(r.code, 0, r.stdout);
        const resaltado = checked(all(
            change('specs/home.md', '| Hacemos crecer tu negocio |', '| Hacemos crecer \\|tu negocio\\| |'),
            change('inc/acf/seed/home.php', "'titulo' => 'Hacemos crecer tu negocio'", "'titulo' => 'Hacemos crecer |tu negocio|'"),
        )).r;
        assert.equal(resaltado.code, 0, resaltado.stdout);
        const tilde = checked(all(
            change('specs/home.md', '| Hacemos crecer tu negocio |', '| Hacemos ~crecer~ tu negocio |'),
            change('inc/acf/seed/home.php', "'titulo' => 'Hacemos crecer tu negocio'", "'titulo' => 'Hacemos ~crecer~ tu negocio'"),
        )).r;
        assert.equal(tilde.code, 0, tilde.stdout);
    });

    // El título del hero en dos líneas: un textarea con <br> en el spec y "\n" en la carga.
    const multiline = all(
        change('specs/home.md', '| `home_hero_titulo` | text | Título principal de la portada. | Hacemos crecer tu negocio |',
            '| `home_hero_titulo` | textarea | Título principal de la portada. | Hacemos crecer<br>tu \\|negocio\\| |'),
        change('inc/acf/seed/home.php', "'titulo' => 'Hacemos crecer tu negocio'", `'titulo' => "Hacemos crecer\\ntu |negocio|"`),
        change('template-parts/pages/home/hero.php', "<?= esc_html($hero['titulo'] ?? '') ?>", "<?= copam_theme_highlight($hero['titulo'] ?? '') ?>"),
    );

    test('generate: un textarea con <br> en el spec avisa al editor que use Enter', () => {
        const dir = theme(multiline);
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const titulo = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel).fields[0].sub_fields[0];
        assert.equal(titulo.type, 'textarea');
        assert.equal(titulo.new_lines, '', 'los saltos los pone wp-helper, no ACF');
        assert.equal(titulo.instructions, 'Título principal de la portada. Usa Enter para pasar a otra línea.');
    });

    test('check: un textarea de varias líneas con "\\n" en la carga pasa; impreso con esc_html avisa', () => {
        // El spec cambia antes de generar el JSON.
        const fresh = (edit) => {
            const dir = theme(edit);
            assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
            return run('check.mjs', ['--target', dir]);
        };
        const ok = fresh(multiline);
        assert.equal(ok.code, 0, ok.stdout);
        assert.ok(!ok.json.warnings.some((w) => /home_hero_titulo/.test(w.message)), JSON.stringify(ok.json.warnings));
        const plain = fresh(all(multiline, change('template-parts/pages/home/hero.php', "copam_theme_highlight($hero['titulo'] ?? '')", "esc_html($hero['titulo'] ?? '')")));
        assert.ok(plain.json.warnings.some((w) => /home_hero_titulo: es un textarea; imprímelo con <prefix>_highlight\(\)/.test(w.message)), JSON.stringify(plain.json.warnings));
    });

    // El título del hero pasa a un componente; `body` es cómo el componente lo imprime.
    const viaComponent = (body) => all(
        change('template-parts/pages/home/hero.php', "<h1><?= copam_theme_highlight($hero['titulo'] ?? '') ?></h1>",
            "<?php get_template_part('template-parts/components/titulo', 'seccion', ['titulo' => $hero['titulo'] ?? '']); ?>"),
        (dir) => {
            mkdirSync(join(dir, 'template-parts/components'), { recursive: true });
            writeFileSync(join(dir, 'template-parts/components/titulo-seccion.php'),
                `<?php\ndefined('ABSPATH') || exit;\n\n$titulo = $args['titulo'] ?? '';\n?>\n<h1>${body}</h1>\n`);
        },
    );
    const textareaFresh = (edit) => {
        const dir = theme(all(multiline, edit));
        assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
        return run('check.mjs', ['--target', dir]);
    };

    test('check: un componente que recibe el textarea y lo imprime con <prefix>_highlight() pasa', () => {
        const r = textareaFresh(viaComponent('<?= copam_theme_highlight($titulo) ?>'));
        assert.equal(r.code, 0, r.stdout);
        assert.ok(!r.json.warnings.some((w) => /titulo-seccion/.test(w.file ?? '') || /titulo-seccion/.test(w.message)), JSON.stringify(r.json.warnings));
    });

    test('check: un componente que imprime el textarea con esc_html avisa', () => {
        const r = textareaFresh(viaComponent('<?= esc_html($titulo) ?>'));
        assert.ok(r.json.warnings.some((w) => /titulo-seccion\.php/.test(JSON.stringify(w)) && /home_hero_titulo: es un textarea/.test(w.message)), JSON.stringify(r.json.warnings));
    });

    test('check: un componente con reglas propias para saltos o marcadores avisa', () => {
        const lines = textareaFresh(viaComponent("<?php foreach (explode(\"\\n\", $titulo) as $linea) : ?><span class=\"block\"><?= esc_html(str_replace('|', '', $linea)) ?></span><?php endforeach; ?>"));
        const own = lines.json.warnings.find((w) => /Trata el texto por su cuenta/.test(w.message));
        assert.ok(own && /titulo-seccion\.php/.test(JSON.stringify(own)), JSON.stringify(lines.json.warnings));
        assert.match(own.message, /parte el texto por líneas/);
        assert.match(own.message, /cambia los marcadores a mano/);
        const nl = textareaFresh(viaComponent('<?= nl2br(esc_html($titulo)) ?>'));
        assert.ok(nl.json.warnings.some((w) => /Trata el texto por su cuenta \(nl2br\)/.test(w.message)), JSON.stringify(nl.json.warnings));
        const regex = textareaFresh(viaComponent("<?= preg_replace('/\\|(.+?)\\|/', '<span>$1</span>', esc_html($titulo)) ?>"));
        assert.ok(regex.json.warnings.some((w) => /cambia los marcadores a mano/.test(w.message)), JSON.stringify(regex.json.warnings));
    });

    const splitTitle = change('specs/home.md', '| `home_hero_titulo` | text | Título principal de la portada. | Hacemos crecer tu negocio | sí |',
        '| `home_hero_titulo_linea_1` | text | Primera línea del título | Hacemos crecer | sí |\n| `home_hero_titulo_linea_2` | text | Segunda línea del título | tu negocio | sí |');

    test('check y status: un texto partido en un campo por línea avisa para unirlo', () => {
        const r = checked(splitTitle).r;
        assert.ok(r.json.warnings.some((w) => /home_hero_titulo_linea_1, home_hero_titulo_linea_2: es un solo texto en varias líneas/.test(w.message)), JSON.stringify(r.json.warnings));
        const status = run('status.mjs', ['--target', theme(splitTitle)]);
        assert.deepEqual(status.json.lineas, [{ page: 'home', section: 'hero', base: 'home_hero_titulo', fields: ['home_hero_titulo_linea_1', 'home_hero_titulo_linea_2'] }]);
        assert.ok(status.json.next.some((n) => /Unir en un textarea los campos por línea.*home_hero_titulo_linea_1 \+ home_hero_titulo_linea_2/.test(n)), status.stdout);
        assert.deepEqual(run('status.mjs', ['--target', theme()]).json.lineas, []);
    });

    test('status: un helper de texto sin saltos de línea pide actualizar wp-helper', () => {
        const helper = (body) => (dir) => writeFileSync(join(dir, 'inc/text.php'), `<?php\nfunction copam_theme_highlight($t) { ${body} }\n`);
        const old = run('status.mjs', ['--target', theme(helper('return esc_html($t);'))]);
        assert.equal(old.json.textLineBreaks, false);
        assert.ok(old.json.next.some((n) => /Actualizar el helper de texto de wp-helper/.test(n)), old.stdout);
        const current = run('status.mjs', ['--target', theme(helper('return nl2br(esc_html($t));'))]);
        assert.equal(current.json.textLineBreaks, true);
        assert.ok(!current.json.next.some((n) => /helper de texto/.test(n)), current.stdout);
    });

    test('check: una carga con la dirección absoluta del sitio es un error; rutas relativas y _page pasan', () => {
        const local = checked(change('inc/acf/seed/home.php', "['_page' => 'contacto']", "'http://copam.local/contacto/'")).r;
        assert.match(messages(local), /Enlace absoluto de desarrollo "http:\/\/copam\.local\/contacto\/"/);
        const relative = checked(change('inc/acf/seed/home.php', "['_page' => 'contacto']", "'/contacto/'")).r;
        assert.equal(relative.json.ok, true);
        assert.equal(checked().r.json.ok, true);
    });

    test('check: sin el motor instalado falla; una sección sin conectar solo avisa', () => {
        const noEngine = checked((dir) => rmSync(join(dir, 'inc/acf/runner.php'))).r;
        assert.match(messages(noEngine), /El motor no está instalado/);
        const noRequire = checked(change('functions.php', "require_once get_theme_file_path('/inc/acf/runner.php');", '')).r;
        assert.match(messages(noRequire), /no carga inc\/acf\/runner\.php/);
        const open = checked(change('specs/home.md', '- **ACF:** conectado\n', '')).r;
        assert.equal(open.code, 0, open.stdout);
        assert.ok(open.json.warnings.some((w) => /no conectada a ACF/.test(w.message)));
    });

    test('check: --states, --page y un spec con errores', () => {
        const { r } = checked(() => {}, ['--page', 'home']);
        assert.equal(r.json.pages, 1);
        const empty = checked(() => {}, ['--page', 'nosotros']);
        assert.equal(empty.r.code, 1);
        const bad = checked(change('specs/home.md', 'página de inicio (front page)', 'en algún lado')).r;
        assert.match(messages(bad), /Ubicación no reconocida/);
    });

    // ---------- 1.13.0: páginas sin campos, Página WP, Origen plugin, CRLF y URL ----------

    // Una página estática aplicada sin campos (acceso, carrito…): `labels` se agregan al resumen.
    const plainPage = (slug, template, extra = '') => (dir) => {
        writeFileSync(join(dir, `specs/${slug}.md`), [
            `# Página: ${slug}`, '', `- **Plantilla:** \`${template}\``, '- **Tipo:** estática', '- **Contenido:** ninguno',
            '- **Grupo ACF:** ninguno', '- **Ubicación:** ninguna', ...(extra ? [extra] : []), '- **Estado:** aplicado', '',
        ].join('\n'));
        change('specs/_index.md', '<!-- design-import:paginas:fin -->', `| ${slug} | [${slug}.md](${slug}.md) | \`${template}\` | aplicado |\n<!-- design-import:paginas:fin -->`)(dir);
    };

    test('generate y check: una página sin campos (Ubicación: ninguna) no tiene grupo pero sí es página', () => {
        const dir = theme(plainPage('acceso', 'pages/template-acceso.php'));
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        assert.ok(!r.json.files.some((f) => f.kind === 'group' && f.name === 'acceso'));
        assert.match(readFileSync(join(dir, 'inc/acf/paginas.php'), 'utf8'), /'acceso' => \[.*'slug' => 'acceso'/);
        const c = run('check.mjs', ['--target', dir]);
        assert.ok(!/acceso/.test(messages(c)), c.stdout);
        const mixed = run('generate.mjs', ['--target', theme(change('specs/home.md', 'página de inicio (front page)', 'ninguna')), '--dry-run']);
        assert.equal(mixed.code, 4, mixed.stdout);
        assert.match(messages(mixed), /tiene secciones con grupo \(home_hero/);
    });

    test('generate: Página WP ninguna, otro slug y las plantillas de woocommerce/ en paginas.php', () => {
        const dir = theme(all(
            plainPage('usuario-panel', 'pages/template-cuenta.php', '- **Página WP:** cuenta'),
            plainPage('usuario-pedidos', 'pages/template-cuenta.php', '- **Página WP:** ninguna'),
            plainPage('carrito', 'woocommerce/cart/cart.php'),
        ));
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const php = readFileSync(join(dir, 'inc/acf/paginas.php'), 'utf8');
        assert.match(php, /'usuario-panel' => \[.*'slug' => 'cuenta', .*'plantilla' => 'pages\/template-cuenta\.php'/);
        assert.ok(!php.includes("'usuario-pedidos'"), 'Página WP: ninguna no es página');
        assert.ok(!php.includes("'carrito'"), 'WooCommerce crea el carrito');
        const twice = run('generate.mjs', ['--target', theme(all(
            plainPage('usuario-panel', 'pages/template-cuenta.php', '- **Página WP:** cuenta'),
            plainPage('usuario-datos', 'pages/template-cuenta.php', '- **Página WP:** cuenta'),
        )), '--dry-run']);
        assert.equal(twice.code, 4, twice.stdout);
        assert.match(messages(twice), /el slug "cuenta" ya lo usa usuario-(?:panel|datos)\.md/);
        const orphan = run('generate.mjs', ['--target', theme(all(
            plainPage('usuario-pedidos', 'pages/template-cuenta.php', '- **Página WP:** ninguna'),
            plainPage('usuario-detalle', 'pages/template-cuenta.php', '- **Padre:** usuario-pedidos'),
        )), '--dry-run']);
        assert.equal(orphan.code, 4, orphan.stdout);
        assert.match(messages(orphan), /Padre "usuario-pedidos": no se crea como página de WordPress/);
    });

    test('generate: un contenido de Origen plugin sirve al relationship pero no genera su tipo ni sus taxonomías', () => {
        const dir = theme(all(
            change('specs/_shared.md', '| producto | cpt |', '| curso | plugin | `nivel` (jerárquica: Básico) | — | ninguno | — | — |\n| producto | cpt |'),
            relRow('Cursos de la portada. Contenido: curso'),
        ));
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const field = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel).fields[0].sub_fields.find((f) => f.name === 'destacados');
        assert.deepEqual(field.post_type, ['curso']);
        assert.deepEqual(r.json.postTypes, ['producto']);
        assert.ok(!r.json.taxonomies.includes('nivel'));
        assert.ok(!r.json.warnings.some((w) => /curso/.test(w.message)), 'tampoco avisa');
    });

    test('generate: un JSON igual pero con CRLF no es conflicto ni se reescribe', () => {
        const { dir, r } = generated();
        const rel = r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel;
        const crlf = readFileSync(join(dir, rel), 'utf8').replace(/\n/g, '\r\n');
        writeFileSync(join(dir, rel), crlf);
        const again = run('generate.mjs', ['--target', dir]);
        assert.equal(again.code, 0, again.stdout);
        assert.ok(again.json.unchanged.includes(rel));
        assert.equal(readFileSync(join(dir, rel), 'utf8'), crlf, 'no se toca');
    });

    test('generate y check: URL del listado y del detalle van al tipo de contenido', () => {
        const withUrls = all(
            change('specs/productos.md', '- **Grupo ACF:** Productos', '- **Grupo ACF:** Productos\n- **URL:** /tienda/'),
            change('specs/producto.md', '- **Grupo ACF:** Producto', '- **Grupo ACF:** Producto\n- **URL:** /tienda/<slug>/'),
        );
        const dir = theme(withUrls);
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const json = readJson(dir, r.json.files.find((f) => f.kind === 'post_type').rel);
        assert.equal(json.has_archive_slug, 'tienda');
        assert.deepEqual([json.rewrite.permalink_rewrite, json.rewrite.slug], ['custom_permalink', 'tienda']);
        const plain = generated();
        const before = readJson(plain.dir, plain.r.json.files.find((f) => f.kind === 'post_type').rel);
        assert.deepEqual([before.has_archive_slug, before.rewrite.permalink_rewrite, before.rewrite.slug], ['', 'post_type_key', ''], 'sin URL, como antes');
        withUrls(plain.dir);
        const c = run('check.mjs', ['--target', plain.dir]);
        assert.match((c.json?.warnings ?? []).map((w) => w.message).join('\n'), /Las URL de "producto" no coinciden/);
        const bad = run('generate.mjs', ['--target', theme(change('specs/producto.md', '- **Grupo ACF:** Producto', '- **Grupo ACF:** Producto\n- **URL:** /Tienda/x/<slug>/')), '--dry-run']);
        assert.equal(bad.code, 4, bad.stdout);
        assert.match(messages(bad), /URL "\/Tienda\/x\/<slug>\/" no válida/);
    });

    test('install: el motor no vuelve a declarar custom-logo si el tema ya lo hizo', () => {
        const engine = readFileSync(join(skillDir, 'templates/inc/acf/runner.php.tpl'), 'utf8');
        assert.match(engine, /!current_theme_supports\('custom-logo'\)/);
        assert.match(engine, /add_action\('after_setup_theme', '\{\{PREFIX\}\}_acf_setup_site', 20\)/);
    });

    // ---------- install ----------
    const bare = () => theme((dir) => {
        rmSync(join(dir, 'inc'), { recursive: true });
        writeFileSync(join(dir, 'functions.php'), "<?php\ndefined('ABSPATH') || exit;\n\nrequire_once get_theme_file_path('/inc/setup.php');\n");
        writeFileSync(join(dir, 'CLAUDE.md'), '# Demo\n');
    });

    test('install --dry-run: no escribe', () => {
        const dir = bare();
        const r = run('install.mjs', ['--target', dir, '--slug', 'demo-theme', '--dry-run']);
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.values.PREFIX, 'demo_theme');
        assert.ok(r.json.create.includes('inc/acf/runner.php'));
        assert.ok(!existsSync(join(dir, 'inc')));
    });

    test('install: motor con el prefijo del tema, datos del proyecto, require y bloque en CLAUDE.md', () => {
        const dir = bare();
        const r = run('install.mjs', ['--target', dir, '--slug', 'demo-theme']);
        assert.equal(r.code, 0, r.stdout);
        const runner = readFileSync(join(dir, 'inc/acf/runner.php'), 'utf8');
        assert.match(runner, /function demo_theme_acf_run\(\): array/);
        assert.match(runner, /'demo-theme-carga'/);
        assert.ok(!/\{\{[A-Z_]+\}\}/.test(runner), 'sin placeholders');
        assert.match(runner, /Versión del motor: \d+\.\d+\.\d+/);
        assert.ok(existsSync(join(dir, 'inc/acf/sitio.php')));
        assert.ok(existsSync(join(dir, 'inc/acf/seed/.gitkeep')));
        assert.match(readFileSync(join(dir, 'functions.php'), 'utf8'), /require_once get_theme_file_path\('\/inc\/acf\/runner\.php'\);/);
        assert.match(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), /<!-- wp-acf:start -->[\s\S]*ACF administrable[\s\S]*<!-- wp-acf:end -->/);
    });

    test('install: repetirlo no cambia nada y un motor distinto es un conflicto', () => {
        const dir = bare();
        run('install.mjs', ['--target', dir, '--slug', 'demo-theme']);
        const again = run('install.mjs', ['--target', dir, '--slug', 'demo-theme']);
        assert.equal(again.code, 0, again.stdout);
        assert.equal(again.json.written.length, 0);
        assert.equal(again.json.functionsPhp, 'unchanged');
        assert.equal(again.json.claudeMd, 'unchanged');
        writeFileSync(join(dir, 'inc/acf/runner.php'), '<?php // editado');
        const blocked = run('install.mjs', ['--target', dir, '--slug', 'demo-theme']);
        assert.equal(blocked.code, 2, blocked.stdout);
        assert.deepEqual(blocked.json.unresolved, ['inc/acf/runner.php']);
        const done = run('install.mjs', ['--target', dir, '--slug', 'demo-theme', '--overwrite', 'inc/acf/runner.php']);
        assert.equal(done.code, 0, done.stdout);
        assert.match(readFileSync(join(dir, 'inc/acf/runner.php'), 'utf8'), /demo_theme_acf_run/);
    });

    test('install: un tema sin style.css o functions.php se rechaza', () => {
        const dir = theme((d) => rmSync(join(d, 'style.css')));
        assert.equal(run('install.mjs', ['--target', dir, '--slug', 'demo']).code, 1);
    });

    test('status: sin motor pide instalarlo; instalado y al día no; lista lo que falta conectar', () => {
        const dir = bare();
        const before = run('status.mjs', ['--target', dir]);
        assert.equal(before.code, 0, before.stdout);
        assert.equal(before.json.engine.runner, false);
        assert.match(before.json.next[0], /Instalar el motor/);
        run('install.mjs', ['--target', dir, '--slug', 'demo-theme']);
        const after = run('status.mjs', ['--target', dir]);
        assert.equal(after.json.engine.upToDate, true);
        assert.ok(!after.json.next.some((n) => /motor/.test(n)), after.stdout);
        const full = run('status.mjs', ['--target', theme()]);
        assert.ok(full.json.pages.some((p) => p.slug === 'home' && p.connected === p.sections), full.stdout);
    });

    test('status: un motor de otra versión se avisa; un tema sin style.css falla', () => {
        const dir = bare();
        run('install.mjs', ['--target', dir, '--slug', 'demo-theme']);
        writeFileSync(join(dir, 'inc/acf/runner.php'), readFileSync(join(dir, 'inc/acf/runner.php'), 'utf8').replace(/Versión del motor: \S+/, 'Versión del motor: 0.9.0'));
        const r = run('status.mjs', ['--target', dir]);
        assert.equal(r.json.engine.upToDate, false);
        assert.match(r.json.next[0], /Actualizar el motor \(instalado 0\.9\.0/);
        assert.equal(run('status.mjs', ['--target', theme((d) => rmSync(join(d, 'style.css')))]).code, 1);
    });

    // ---------- Motor: lo que el cliente borra, renombra o quita no vuelve (necesita php) ----------

    // En Windows php suele ser un .bat (Local): hace falta la shell para encontrarlo.
    const runPhp = (args) => (process.platform === 'win32'
        ? spawnSync(['php', ...args.map((a) => JSON.stringify(a))].join(' '), { encoding: 'utf8', shell: true })
        : spawnSync('php', args, { encoding: 'utf8' }));
    const php = runPhp(['-v']).status === 0;
    const motorTest = php ? test : (name) => console.log(`skip ${name} (no hay php)`);
    motorTest('motor: volver a cargar no pisa lo editado ni recrea lo borrado, renombrado o quitado', () => {
        const dir = bare();
        assert.equal(run('install.mjs', ['--target', dir, '--slug', 'demo-theme']).code, 0);
        mkdirSync(join(dir, 'inc/acf/seed'), { recursive: true });
        mkdirSync(join(dir, 'assets/img'), { recursive: true });
        writeFileSync(join(dir, 'assets/img/logo.webp'), 'logo');
        writeFileSync(join(dir, 'inc/acf/paginas.php'), `<?php
return [
    'home' => ['titulo' => 'Inicio', 'slug' => 'home', 'frente' => true, 'plantilla' => '', 'padre' => ''],
    'nosotros' => ['titulo' => 'Nosotros', 'slug' => 'nosotros', 'frente' => false, 'plantilla' => 'pages/template-nosotros.php', 'padre' => ''],
    'equipo' => ['titulo' => 'Equipo', 'slug' => 'equipo', 'frente' => false, 'plantilla' => '', 'padre' => ''],
];
`);
        writeFileSync(join(dir, 'inc/acf/sitio.php'), `<?php
return [
    'menus' => ['principal' => ['nombre' => 'Menú principal', 'items' => [['titulo' => 'Inicio', 'pagina' => 'home']]]],
    'logo'  => 'assets/img/logo.webp',
];
`);
        writeFileSync(join(dir, 'inc/acf/seed/home.php'), "<?php\nreturn ['page' => 'home', 'fields' => ['home_hero' => ['titulo' => 'Texto del diseño']]];\n");
        writeFileSync(join(dir, 'inc/acf/seed/producto.php'), `<?php
return [
    'post_type' => 'producto',
    'terms' => ['categoria' => ['Sillas', 'Mesas']],
    'items' => [
        ['id' => 'silla', 'titulo' => 'Silla roja', 'terms' => ['categoria' => ['Sillas']]],
        ['id' => 'mesa', 'titulo' => 'Mesa alta', 'terms' => ['categoria' => ['Mesas']]],
    ],
];
`);
        const r = runPhp([join(skillDir, 'tests/php/motor.php'), dir, 'demo_theme']);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        const out = JSON.parse(r.stdout);
        // Primera carga: crea todo.
        assert.deepEqual(out.primera, { paginas: { home: 'creada', nosotros: 'creada', equipo: 'creada' }, productos: 2, menu: true, logo: out.primera.logo });
        assert.ok(out.primera.logo > 0);
        // Segunda carga, después de los cambios del cliente.
        const s = out.segunda;
        assert.equal(s.homeTexto, 'Texto del cliente', 'lo editado no se pisa');
        assert.deepEqual(s.paginas, { home: 'existente', nosotros: 'omitido (borrada o en la papelera)', equipo: 'omitido (borrada o en la papelera)' });
        assert.deepEqual([s.nosotros, s.equipo], [1, 0], 'ni la página en la papelera ni la borrada se crean de nuevo');
        assert.deepEqual([s.silla, s.mesa], [1, 0], 'ni el ejemplo en la papelera ni el borrado se crean de nuevo');
        assert.deepEqual(s.items, { silla: 'omitido (borrado o en la papelera)', mesa: 'omitido (borrado o en la papelera)' });
        assert.deepEqual([s.sillas, s.asientos, s.mesas], [0, 1, 0], 'la categoría renombrada sigue siendo una y la borrada no vuelve');
        assert.equal(s.menu, 0, 'el menú quitado no se vuelve a asignar');
        assert.match(s.menuEstado, /ya se configuró antes/);
        assert.equal(s.logo, 0, 'el logo quitado no se vuelve a poner');
        assert.match(s.logoEstado, /ya se puso antes/);
        // Proyecto con el motor anterior (sin registro): la página y el ejemplo en la papelera tampoco vuelven,
        // y la categoría renombrada se reconoce por su slug.
        assert.deepEqual(out.sinRegistro, { nosotros: 1, silla: 1, sillas: 0, estado: 'omitido (borrada o en la papelera)' });
    });

    // ---------- Pantalla del admin: pestañas o clásica ----------

    // La portada con una segunda sección (servicios), para que haya más de una pestaña.
    const twoSections = all(
        change('specs/home.md', '- **Secciones (en orden):** hero', '- **Secciones (en orden):** hero, servicios'),
        (dir) => writeFileSync(join(dir, 'specs/home.md'), `${readFileSync(join(dir, 'specs/home.md'), 'utf8').replace(/\r\n/g, '\n')}
## Sección: servicios

- **Origen:** \`index.html\` líneas 22-30
- **Destino:** \`template-parts/pages/home/servicios.php\`
- **Grupo:** \`home_servicios\`
- **Skill:** ninguna
- **Estado:** aplicado

**Campos ACF**

| Campo | Tipo | Descripción | Valor actual | Requerido |
|---|---|---|---|---|
| \`home_servicios_titulo\` | text | Título de la sección. | Servicios | sí |
| \`home_servicios_items\` | repeater | Servicios | — | no |
| \`home_servicios_items.nombre\` | text | Nombre del servicio. | — | sí |
`),
    );
    const screenLabel = (value) => change('specs/_shared.md', '## Alcance', `- **Pantalla ACF:** ${value}\n\n## Alcance`);
    const homeGroup = (dir, r) => readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel);
    // Nombre, clave y tipo de cada campo (sin las pestañas): lo que lee get_field() y donde se guardan los datos.
    const dataFields = (fields) => fields.filter((f) => f.type !== 'tab')
        .flatMap((f) => [`${f.key} ${f.name} ${f.type}`, ...dataFields(f.sub_fields ?? [])]);

    test('pantalla: un proyecto nuevo usa pestañas a la izquierda, una por sección, y etiquetas a la izquierda', () => {
        const dir = theme(twoSections);
        const r = run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.screen, 'pestañas');
        assert.equal(r.json.screenSource, 'nuevo');
        const group = homeGroup(dir, r);
        assert.deepEqual(group.fields.map((f) => f.type), ['tab', 'group', 'tab', 'group']);
        assert.deepEqual(group.fields.filter((f) => f.type === 'tab').map((f) => [f.label, f.placement, f.name]), [['Hero', 'left', ''], ['Servicios', 'left', '']]);
        for (const section of group.fields.filter((f) => f.type === 'group')) {
            assert.equal(section.layout, 'row');
            assert.equal(section.wrapper.class, 'wpacf-seccion');
        }
        // Una página de una sola sección no lleva pestaña, pero sí las etiquetas a la izquierda.
        const producto = readJson(dir, r.json.files.find((f) => f.kind === 'group' && f.name === 'producto').rel);
        assert.deepEqual(producto.fields.map((f) => f.type), ['group']);
        assert.equal(producto.fields[0].layout, 'row');
        // Las pestañas no cuentan como campos.
        const classic = run('generate.mjs', ['--target', theme(all(twoSections, screenLabel('clásica'))), '--dry-run']);
        assert.equal(r.json.fields, classic.json.fields);
    });

    test('pantalla: pestañas y clásica tienen los mismos nombres y claves (los datos no cambian)', () => {
        const tabs = theme(twoSections);
        const classic = theme(all(twoSections, screenLabel('clasica')));
        const a = run('generate.mjs', ['--target', tabs]);
        const b = run('generate.mjs', ['--target', classic]);
        assert.equal(b.json.screen, 'clásica');
        assert.equal(b.json.screenSource, 'etiqueta');
        assert.deepEqual(dataFields(homeGroup(tabs, a).fields), dataFields(homeGroup(classic, b).fields));
        const plain = homeGroup(classic, b);
        assert.deepEqual(plain.fields.map((f) => f.type), ['group', 'group']);
        assert.equal(plain.fields[0].layout, 'block');
        assert.equal(plain.fields[0].wrapper.class, '');
    });

    test('pantalla: un proyecto con acf-json sin pestañas sigue en clásica al regenerar, con aviso; la etiqueta lo cambia', () => {
        const dir = theme(all(twoSections, screenLabel('clásica')));
        assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
        // Sin etiqueta (proyecto anterior a las pestañas): no cambia nada, ni siquiera un archivo.
        change('specs/_shared.md', '- **Pantalla ACF:** clásica\n\n', '')(dir);
        const again = run('generate.mjs', ['--target', dir]);
        assert.equal(again.code, 0, again.stdout);
        assert.equal(again.json.screen, 'clásica');
        assert.equal(again.json.screenSource, 'acf-json');
        assert.deepEqual(again.json.written.filter((rel) => rel.startsWith('acf-json/')), []);
        assert.ok(again.json.warnings.some((w) => /Pantalla ACF:\*\* pestañas/.test(w.message)), again.stdout);
        assert.equal(run('check.mjs', ['--target', dir]).code, 0);
        // Con la etiqueta pasa a pestañas: el JSON distinto es un conflicto que se resuelve con --overwrite.
        screenLabel('pestañas')(dir);
        const conflict = run('generate.mjs', ['--target', dir]);
        assert.equal(conflict.code, 2, conflict.stdout);
        const home = conflict.json.files.find((f) => f.kind === 'group' && f.name === 'home').rel;
        const checkBefore = run('check.mjs', ['--target', dir]);
        assert.ok(checkBefore.json.warnings.some((w) => /pantalla del admin es clásica/i.test(w.message)), checkBefore.stdout);
        const done = run('generate.mjs', ['--target', dir, '--overwrite', conflict.json.conflicts.join(',')]);
        assert.equal(done.code, 0, done.stdout);
        assert.equal(homeGroup(dir, done).fields[0].type, 'tab');
        assert.ok(conflict.json.conflicts.includes(home));
        // Ya con pestañas en acf-json, sin etiqueta se mantienen y sin aviso.
        change('specs/_shared.md', '- **Pantalla ACF:** pestañas\n\n', '')(dir);
        const kept = run('generate.mjs', ['--target', dir]);
        assert.equal(kept.json.screen, 'pestañas');
        assert.ok(!kept.json.warnings.some((w) => /Pantalla ACF/.test(w.message)), kept.stdout);
    });

    test('pantalla: check pasa con pestañas y no cuenta las pestañas como campos; status dice el modo', () => {
        const dir = theme(twoSections);
        assert.equal(run('generate.mjs', ['--target', dir]).code, 0);
        const c = run('check.mjs', ['--target', dir]);
        assert.equal(c.code, 0, c.stdout);
        assert.ok(!c.json.errors.length, c.stdout);
        assert.ok(!c.json.warnings.some((w) => /pantalla|está en el JSON/i.test(w.message)), c.stdout);
        const s = run('status.mjs', ['--target', dir]);
        assert.deepEqual(s.json.screen, { screen: 'pestañas', source: 'acf-json' });
    });

    test('pantalla: un valor de "Pantalla ACF" que no existe es un error', () => {
        const r = run('generate.mjs', ['--target', theme(screenLabel('lateral'))]);
        assert.equal(r.code, 4, r.stdout);
        assert.match(messages(r), /Pantalla ACF: lateral/);
    });

    test('install: el motor esconde el título repetido solo en las secciones con pestañas', () => {
        const dir = bare();
        run('install.mjs', ['--target', dir, '--slug', 'demo-theme']);
        const runner = readFileSync(join(dir, 'inc/acf/runner.php'), 'utf8');
        assert.match(runner, /add_action\('acf\/input\/admin_head', '\w+_acf_admin_css'\)/);
        assert.match(runner, /\.acf-field\.wpacf-seccion>\.acf-label\{display:none\}/);
    });
} finally {
    rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${passed} pruebas pasaron${process.exitCode ? ', hubo fallos' : ''}.`);
