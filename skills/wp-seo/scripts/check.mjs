#!/usr/bin/env node
// Revisión estática de wp-seo en el tema (sin el sitio corriendo). Solo lee. Sin dependencias.
//
// Uso (desde la raíz del tema):
//   node check.mjs [--target <dir>] [--specs specs] [--php <ruta a php>]
//
// Revisa: motor copiado, conectado y al día; inc/seo/config.php igual a lo que generaría generate.mjs; cada archivo
// de inc/seo/ empieza con la guarda ABSPATH; las plantillas de título no dicen "Archivo"; la línea SEO de cada spec
// (H1 y tipo de página) y sus avisos de H1; el alt "Foto de …" en las plantillas de los contenidos de personas;
// `php -l` de inc/seo/ si hay php.
//
// Sale con JSON en stdout. Códigos: 0 sin errores (puede traer `warnings`), 1 error de uso, 4 con errores.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fail, skillVersion } from './lib/common.mjs';
import { findPhp } from './lib/php.mjs';
import { buildConfig, configPhp, duplicateFunctions, loadedPhp, ownSeoLayer, themePhpFiles } from './lib/seo-build.mjs';
import { hasSpecs, loadSpecs } from './lib/specs.mjs';

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            target: { type: 'string', default: process.cwd() },
            specs: { type: 'string', default: 'specs' },
            php: { type: 'string' },
        },
    }));
} catch (e) {
    fail(1, e.message);
}
const target = resolve(args.target);
if (!existsSync(join(target, 'style.css')) || !existsSync(join(target, 'functions.php'))) fail(1, 'No parece un tema WordPress (ejecuta desde la raíz del tema).');
const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = skillVersion(skillDir);
const errors = [];
const warnings = [];
const read = (rel) => (existsSync(join(target, rel)) ? readFileSync(join(target, rel), 'utf8').replace(/\r\n/g, '\n') : '');

// Motor
const ENGINE = ['motor', 'schema', 'pieza', 'descripcion', 'admin'].map((n) => `inc/seo/${n}.php`);
const missingEngine = ENGINE.filter((rel) => !existsSync(join(target, rel)));
if (missingEngine.length) errors.push(`Falta el motor (${missingEngine.join(', ')}): corre install.mjs.`);
if (!read('functions.php').includes('inc/seo/motor.php')) errors.push('functions.php no carga inc/seo/motor.php: corre install.mjs.');
const installed = /Versión del motor:\s*(\d+\.\d+\.\d+)/.exec(read('inc/seo/motor.php'))?.[1] ?? null;
if (installed && installed !== version) warnings.push(`Motor ${installed}, la skill trae ${version}: actualízalo con install.mjs --overwrite.`);
for (const rel of [...ENGINE, 'inc/seo/config.php'].filter((r) => existsSync(join(target, r)))) {
    if (!/^<\?php\s*(\/\*[\s\S]*?\*\/\s*)?defined\('ABSPATH'\) \|\| exit;/.test(read(rel))) errors.push(`${rel} no empieza con defined('ABSPATH') || exit;`);
}

// Configuración
const built = buildConfig(target, { specsDir: join(target, args.specs), version });
const configText = read('inc/seo/config.php');
if (!configText) errors.push('Falta inc/seo/config.php: corre generate.mjs.');
else if (configText !== configPhp(built.config)) warnings.push('inc/seo/config.php no coincide con los specs: corre generate.mjs.');
for (const [k, v] of Object.entries(built.config.yoast.wpseo_titles)) {
    if (typeof v === 'string' && /\barchivos?\b|\barchives?\b/i.test(v)) errors.push(`La plantilla ${k} dice "archivo": "${v}".`);
}
warnings.push(...built.warnings);

// Specs: H1 y avisos
if (hasSpecs(join(target, args.specs))) {
    for (const page of loadSpecs(join(target, args.specs)).all) {
        if (!page.seo) continue;
        if (!page.seo.h1) warnings.push(`${page.file}: la línea SEO no dice cuál es el H1.`);
        if (!page.seo.pageTypes.length) warnings.push(`${page.file}: la línea SEO no dice el tipo de página.`);
        if (page.seo.notice) warnings.push(`${page.file}: aviso de H1 sin resolver: ${page.seo.notice}`);
    }
}

// Alt de las fotos de personas: las plantillas del contenido cuya entidad es Person.
const people = built.config.paginas.filter((p) => p.entidad?.tipo === 'Person' && p.donde.tipo === 'single').map((p) => p.donde.valor);
const phpFiles = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? (['node_modules', 'vendor', 'dist'].includes(name) ? [] : phpFiles(full)) : name.endsWith('.php') ? [full] : [];
}) : []);
// Es una revisión aproximada (no ejecuta PHP): un archivo que ya da un alt propio (Foto de…, una clave 'alt' o
// 'alt_fallback', un alt impreso con PHP) no se marca; las imágenes decorativas (alt vacío a propósito) tampoco.
for (const pt of people) {
    const files = [join(target, `single-${pt}.php`), ...phpFiles(join(target, 'template-parts')).filter((f) => f.includes(pt))].filter(existsSync);
    const withImage = files.filter((f) => /<img\b|_image\s*\(|wp_get_attachment_image|the_post_thumbnail|get_the_post_thumbnail/.test(readFileSync(f, 'utf8')));
    const named = withImage.filter((f) => /Foto de|['"]alt(_fallback)?['"]\s*=>|alt="<\?|alt=""/.test(readFileSync(f, 'utf8')));
    for (const f of withImage.filter((x) => !named.includes(x))) {
        warnings.push(`${relative(target, f).split(sep).join('/')}: revisa el alt de la foto de ${pt} (debe nombrar a la persona: "Foto de {nombre}"; vacío solo si es decorativa).`);
    }
}

// Convivencia: funciones repetidas (PHP se detiene con "Cannot redeclare") y una capa SEO propia junto al motor.
const themeFiles = themePhpFiles(target).map((file) => ({ rel: relative(target, file).split(sep).join('/'), content: readFileSync(file, 'utf8') }));
for (const [name, rels] of Object.entries(duplicateFunctions(loadedPhp(themeFiles)))) {
    errors.push(`La función ${name} está declarada en ${rels.join(' y ')}: el sitio se detiene ("Cannot redeclare"). Deja una sola.`);
}
const ownLayer = ownSeoLayer(target);
if (ownLayer.length && !missingEngine.length) {
    const loaded = ownLayer.filter((l) => read('functions.php').includes(l.file));
    if (loaded.length) warnings.push(`El tema carga SEO propio además del motor (${loaded.map((l) => l.file).join(', ')}): el schema y la descripción salen duplicados. Quita sus require_once de functions.php.`);
}

// php -l
const php = findPhp(args.php);
let lint = 'sin php';
if (php) {
    lint = 'ok';
    for (const rel of [...ENGINE, 'inc/seo/config.php'].filter((r) => existsSync(join(target, r)))) {
        const r = spawnSync(php, ['-d', 'display_startup_errors=0', '-l', join(target, rel)], { encoding: 'utf8' });
        if (r.status !== 0) {
            lint = 'con errores';
            errors.push(`php -l ${rel}: ${(r.stdout + r.stderr).trim().split('\n')[0]}`);
        }
    }
}

console.log(JSON.stringify({ ok: errors.length === 0, engine: { installed, available: version }, phpLint: lint, errors, warnings }, null, 2));
process.exit(errors.length ? 4 : 0);
