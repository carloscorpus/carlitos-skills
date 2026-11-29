#!/usr/bin/env node
// Instala el motor de wp-seo en un tema WordPress. Sin dependencias.
//
// Uso (desde la raíz del tema):
//   node install.mjs [--target <dir>] [--slug <slug>] [--dry-run] [--overwrite a,b] [--skip c,d]
//   node install.mjs --check [--target <dir>]
//
// Copia inc/seo/{motor,schema,pieza,descripcion,admin}.php (genéricos, con el prefijo del tema), agrega el
// require_once de inc/seo/motor.php a functions.php y mantiene un bloque corto en CLAUDE.md. La configuración del
// proyecto (inc/seo/config.php) la escribe generate.mjs.
//
// --check no escribe nada: verifica que el motor esté copiado, conectado y al día, y que exista la configuración.
//
// Sale con JSON en stdout. Códigos: 0 ok, 1 error de uso/validación, 2 conflictos sin resolver,
// 3 placeholders sin reemplazar, 4 --check con algo faltante. Nunca escribe nada si sale con código distinto de 0.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
    assertNoLeftovers, assertResolved, claudeBlock, ensureRequireLine, fail, planFiles, prefixFromSlug, renderString,
    renderTemplates, skillVersion, slugFromTarget, writeFiles,
} from './lib/common.mjs';
import { duplicateFunctions, loadedPhp, ownSeoLayer, themePhpFiles } from './lib/seo-build.mjs';

const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const templatesDir = join(skillDir, 'templates');
const ENGINE = 'inc/seo/motor.php';
const REQUIRE_LINE = "require_once get_theme_file_path('/inc/seo/motor.php');";

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            target: { type: 'string', default: process.cwd() },
            slug: { type: 'string' },
            check: { type: 'boolean', default: false },
            'dry-run': { type: 'boolean', default: false },
            overwrite: { type: 'string' },
            skip: { type: 'string' },
        },
    }));
} catch (e) {
    fail(1, e.message);
}

const target = resolve(args.target);
const missingBase = ['style.css', 'functions.php'].filter((name) => !existsSync(join(target, name)));
if (missingBase.length) fail(1, 'No parece un tema WordPress (ejecuta desde la raíz del tema).', { missing: missingBase });

const version = skillVersion(skillDir);
const read = (rel) => (existsSync(join(target, rel)) ? readFileSync(join(target, rel), 'utf8') : '');

if (args.check) {
    const engineFiles = ['motor', 'schema', 'pieza', 'descripcion', 'admin'].map((name) => `inc/seo/${name}.php`);
    const wiring = {
        engine: engineFiles.every((rel) => existsSync(join(target, rel))),
        functions: read('functions.php').includes('inc/seo/motor.php'),
        config: existsSync(join(target, 'inc/seo/config.php')),
    };
    const missing = Object.entries(wiring).filter(([, ok]) => !ok).map(([key]) => key);
    const installed = /Versión del motor:\s*(\d+\.\d+\.\d+)/.exec(read(ENGINE))?.[1] ?? null;
    const hints = [];
    if (!wiring.engine || !wiring.functions) hints.push('Corre install.mjs sin --check: copia el motor y lo conecta en functions.php.');
    if (!wiring.config) hints.push('Falta inc/seo/config.php: corre generate.mjs.');
    if (wiring.engine && installed !== version) {
        hints.push(`Motor ${installed ?? 'sin versión'} instalado, la skill trae ${version}: install.mjs --dry-run y luego --overwrite ${engineFiles.join(',')}.`);
    }
    console.log(JSON.stringify({ ok: missing.length === 0, check: true, engineVersion: { installed, available: version }, wiring, missing, hints }, null, 2));
    process.exit(missing.length ? 4 : 0);
}

const slug = slugFromTarget(target, args.slug);
const prefix = prefixFromSlug(slug);
const values = { SLUG: slug, PREFIX: prefix, PREFIX_UPPER: prefix.toUpperCase(), ENGINE_VERSION: version };

const files = renderTemplates(templatesDir, values, target);
const claudeText = renderString(readFileSync(join(skillDir, 'claude-block.md.tpl'), 'utf8'), values);
assertNoLeftovers([...files, { rel: 'claude-block (wp-seo)', content: claudeText }]);
const claude = claudeBlock(join(target, 'CLAUDE.md'), 'wp-seo', claudeText);

const plan = planFiles(files, args, { skipIdentical: true });
const requireMissing = !read('functions.php').includes(REQUIRE_LINE);

// Convivencia: una función del motor con el mismo nombre que una del tema detiene el sitio ("Cannot redeclare").
// Y una capa de SEO propia del tema (hecha antes) duplicaría nodos del schema y metadatos.
const engineRels = new Set(files.map((f) => f.rel));
const themeFiles = loadedPhp(themePhpFiles(target)
    .map((file) => ({ rel: relative(target, file).split(sep).join('/'), content: readFileSync(file, 'utf8') }))
    .filter((f) => !engineRels.has(f.rel)));
const collisions = Object.fromEntries(Object.entries(duplicateFunctions([...files.filter((f) => f.rel.endsWith('.php')), ...themeFiles]))
    .filter(([, rels]) => rels.some((rel) => engineRels.has(rel))));
const ownLayer = ownSeoLayer(target);
const report = {
    target,
    values,
    create: plan.create,
    unchanged: plan.unchanged,
    conflicts: plan.conflicts,
    wire: requireMissing ? ['functions.php'] : [],
    claudeMd: claude.status,
    colisiones: collisions,
    capaPropia: ownLayer,
    ...(ownLayer.length ? { avisoCapaPropia: 'El tema ya tiene SEO propio (ver capaPropia). En el mismo cambio que instala el motor, quita el require_once de esos archivos de functions.php después de comparar que el motor cubre lo mismo (references/schema.md, "Replacing a hand-made layer"); si conviven, el schema sale duplicado.' } : {}),
};

if (args['dry-run']) {
    console.log(JSON.stringify({ ok: true, dryRun: true, ...report }, null, 2));
    process.exit(0);
}
if (Object.keys(collisions).length) {
    fail(2, 'Hay funciones del tema con el mismo nombre que funciones del motor: PHP se detendría con "Cannot redeclare". Quita del tema esa capa SEO propia (sus require_once en functions.php) antes de instalar, o renómbralas.', report);
}
assertResolved(plan, report, 'Hay archivos existentes distintos: indica cada uno en --overwrite o --skip (inc/seo/*.php es el motor: se actualiza con --overwrite).');

const written = writeFiles(files, plan);
const wired = ensureRequireLine(join(target, 'functions.php'), REQUIRE_LINE) ? ['functions.php'] : [];
claude.write();
console.log(JSON.stringify({ ok: true, ...report, written, overwritten: [...plan.overwrite], skipped: [...plan.skip], wired }, null, 2));
process.exit(0);
