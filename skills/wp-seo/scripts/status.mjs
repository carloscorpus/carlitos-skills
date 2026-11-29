#!/usr/bin/env node
// Dice en una sola lectura qué de wp-seo ya está hecho en el tema, para no explorarlo a mano. Solo lee.
//
// Uso (desde la raíz del tema):
//   node status.mjs [--target <dir>] [--specs specs]
//
// Informa: plugin de SEO instalado (carpeta de plugins del sitio), motor instalado y su versión, config.php al día,
// tipos de contenido y taxonomías de acf-json/, sección SEO de _shared.md, specs con y sin línea SEO, inventario de
// palabras clave, carpeta de migración y la última auditoría. `next` lista lo que falta, en orden.
//
// Sale con JSON en stdout. Códigos: 0 ok, 1 error de uso.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fail, skillVersion } from './lib/common.mjs';
import { buildConfig, configPhp, ownSeoLayer, parseInventory, readAcfJson } from './lib/seo-build.mjs';
import { hasSpecs, loadSpecs, parseSeoShared, read } from './lib/specs.mjs';
import { detectTheme } from './lib/tema.mjs';

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            target: { type: 'string', default: process.cwd() },
            specs: { type: 'string', default: 'specs' },
        },
    }));
} catch (e) {
    fail(1, e.message);
}

const target = resolve(args.target);
const theme = detectTheme(target);
if (!theme.isTheme) fail(1, 'No parece un tema WordPress (ejecuta desde la raíz del tema).');
const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skill = skillVersion(skillDir);
const specsDir = join(target, args.specs);

// Plugins del sitio: el tema vive en wp-content/themes/<tema>.
const pluginsDir = resolve(target, '../../plugins');
const pluginInstalled = (folder) => existsSync(join(pluginsDir, folder));
const yoastVersion = (() => {
    const file = join(pluginsDir, 'wordpress-seo/wp-seo.php');
    return existsSync(file) ? /Version:\s*([\d.]+)/.exec(readFileSync(file, 'utf8'))?.[1] ?? null : null;
})();
const plugins = {
    yoast: pluginInstalled('wordpress-seo') ? { version: yoastVersion } : null,
    rankMath: pluginInstalled('seo-by-rank-math'),
    redirection: pluginInstalled('redirection'),
    acfPro: pluginInstalled('advanced-custom-fields-pro'),
    woocommerce: pluginInstalled('woocommerce'),
    unknownFolder: !existsSync(pluginsDir),
};

const engineText = existsSync(join(target, 'inc/seo/motor.php')) ? readFileSync(join(target, 'inc/seo/motor.php'), 'utf8') : '';
const engine = {
    installed: engineText !== '',
    version: /Versión del motor:\s*(\d+\.\d+\.\d+)/.exec(engineText)?.[1] ?? null,
    requireLine: readFileSync(join(target, 'functions.php'), 'utf8').includes('inc/seo/motor.php'),
};
engine.upToDate = engine.installed && engine.version === skill;

const acf = readAcfJson(join(target, 'acf-json'));
const specs = hasSpecs(specsDir);
let pages = [];
let shared = null;
if (specs) {
    shared = parseSeoShared(read(join(specsDir, '_shared.md')));
    pages = loadSpecs(specsDir).all.map((page) => ({
        spec: page.file,
        plantilla: page.labels.Plantilla ?? null,
        estado: page.labels.Estado ?? null,
        global: /^global$/i.test((page.labels.Tipo ?? '').trim()),
        seo: page.seo ? { h1: page.seo.h1, tipos: page.seo.pageTypes, entidad: page.seo.entity?.type ?? null, aviso: page.seo.notice } : null,
    }));
}

const built = buildConfig(target, { specsDir, version: skill });
const configFile = join(target, 'inc/seo/config.php');
const configText = existsSync(configFile) ? readFileSync(configFile, 'utf8').replace(/\r\n/g, '\n') : null;
const config = configText === null ? 'falta' : configText === configPhp(built.config) ? 'al día' : 'distinta';

const invFile = join(target, 'specs/seo/palabras-clave.md');
const inventory = existsSync(invFile) ? parseInventory(read(invFile)) : null;
const auditDir = join(target, 'specs/seo/auditoria');
const audits = existsSync(auditDir) ? readdirSync(auditDir).filter((f) => f.endsWith('.md')).sort() : [];
const migration = existsSync(join(target, 'specs/seo/migracion')) ? readdirSync(join(target, 'specs/seo/migracion')) : [];

const ownLayer = ownSeoLayer(target);
const next = [];
if (ownLayer.length) next.push(`El tema ya tiene SEO propio (${ownLayer.map((l) => l.file).join(', ')}): compáralo con lo que generaría el motor y quita sus require_once en el mismo cambio que instala el motor (references/schema.md, "Replacing a hand-made layer")`);
if (!plugins.yoast && !plugins.rankMath && !plugins.unknownFolder) next.push('Instalar Yoast SEO (25.3 o posterior, por llms.txt) en el sitio');
if (!specs) next.push('No hay specs de design-import: el schema por página se define a mano en la línea SEO (references/schema.md)');
else {
    if (!shared) next.push('Agregar "## SEO" a specs/_shared.md: tipo de negocio, datos del negocio, zona (design-import)');
    const missing = pages.filter((p) => !p.seo && p.estado !== 'descartado' && !p.global).map((p) => p.spec);
    if (missing.length) next.push(`Agregar la línea SEO (H1 y tipo de página) a: ${missing.join(', ')}`);
    const notices = pages.filter((p) => p.seo?.aviso).map((p) => p.spec);
    if (notices.length) next.push(`Resolver el aviso de H1 en: ${notices.join(', ')} (references/h1.md)`);
}
if (!engine.installed || !engine.requireLine) next.push('Instalar el motor: install.mjs');
else if (!engine.upToDate) next.push(`Actualizar el motor (instalado ${engine.version ?? 'sin versión'}, skill ${skill}): install.mjs --overwrite inc/seo/motor.php,inc/seo/schema.php,inc/seo/pieza.php,inc/seo/descripcion.php,inc/seo/admin.php`);
if (!inventory) next.push('Investigar palabras clave y escribir specs/seo/palabras-clave.md (references/palabras-clave.md)');
else if (!inventory.some((r) => r.state === 'aprobado')) next.push('Que el usuario apruebe filas de specs/seo/palabras-clave.md');
if (config !== 'al día') next.push('Generar la configuración: generate.mjs');
next.push('Aplicar en Herramientas › SEO del tema y auditar: audit.mjs <url>');

console.log(JSON.stringify({
    ok: true,
    target,
    skillVersion: skill,
    prefix: theme.prefix,
    plugins,
    engine,
    config,
    acf: {
        postTypes: acf.postTypes.map((pt) => ({ name: pt.name, plural: pt.plural, hasArchive: pt.hasArchive })),
        taxonomies: acf.taxonomies.map((t) => ({ name: t.name, objectTypes: t.objectTypes })),
        optionsPages: acf.optionsPages.map((o) => o.slug),
    },
    specs: specs ? { shared, pages } : null,
    plan: built.summary,
    warnings: built.warnings,
    inventory: inventory ? { rows: inventory.length, approved: inventory.filter((r) => r.state === 'aprobado').length } : null,
    migration,
    lastAudit: audits.at(-1) ?? null,
    capaPropia: ownLayer,
    next,
}, null, 2));
