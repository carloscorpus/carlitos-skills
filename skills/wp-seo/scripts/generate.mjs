#!/usr/bin/env node
// Genera inc/seo/config.php: lo propio del proyecto para el motor de wp-seo. Sin dependencias.
//
// Uso (desde la raíz del tema):
//   node generate.mjs [--target <dir>] [--specs specs] [--acf acf-json] [--dry-run] [--overwrite]
//
// Lee la línea "SEO" de cada spec (H1, tipo de página, entidad, título, descripción de respaldo, preguntas), la
// sección "## SEO" de specs/_shared.md (tipo de negocio, grupo de datos, zona, propiedades), acf-json/ (tipos de
// contenido, taxonomías y la ruta real de cada campo) y specs/seo/palabras-clave.md (solo filas `aprobado`).
// Arma las plantillas de título de Yoast (nunca "Archivo"), el noindex de las taxonomías sin listado propio en el
// diseño, autor y fecha desactivados y llms.txt.
//
// --dry-run no escribe: muestra el resumen, los avisos y si config.php cambiaría.
// Un config.php que no generó wp-seo (sin la marca) es un conflicto: --overwrite para reemplazarlo.
//
// Sale con JSON en stdout. Códigos: 0 ok (con `warnings`), 1 error de uso, 2 conflicto sin resolver.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { fail, skillVersion } from './lib/common.mjs';
import { CONFIG_MARK, buildConfig, configPhp } from './lib/seo-build.mjs';

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            target: { type: 'string', default: process.cwd() },
            specs: { type: 'string', default: 'specs' },
            acf: { type: 'string', default: 'acf-json' },
            'dry-run': { type: 'boolean', default: false },
            overwrite: { type: 'boolean', default: false },
        },
    }));
} catch (e) {
    fail(1, e.message);
}

const target = resolve(args.target);
if (!existsSync(join(target, 'style.css')) || !existsSync(join(target, 'functions.php'))) {
    fail(1, 'No parece un tema WordPress (ejecuta desde la raíz del tema).');
}
const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { config, warnings, summary } = buildConfig(target, {
    specsDir: join(target, args.specs),
    acfDir: join(target, args.acf),
    version: skillVersion(skillDir),
});

const rel = 'inc/seo/config.php';
const dest = join(target, rel);
const content = configPhp(config);
const existing = existsSync(dest) ? readFileSync(dest, 'utf8').replace(/\r\n/g, '\n') : null;
const status = existing === null ? 'nuevo' : existing === content ? 'igual' : existing.includes(CONFIG_MARK) ? 'cambia' : 'conflicto';
const report = { target, file: rel, status, summary, warnings };

if (args['dry-run']) {
    console.log(JSON.stringify({ ok: true, dryRun: true, ...report }, null, 2));
    process.exit(0);
}
if (status === 'conflicto' && !args.overwrite) {
    fail(2, `${rel} existe y no lo generó wp-seo: revísalo y pasa --overwrite para reemplazarlo.`, report);
}
if (status !== 'igual') {
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content);
}
if (!existsSync(join(target, 'inc/seo/motor.php'))) warnings.push('El motor no está instalado: corre install.mjs (sin él, config.php no se usa).');
console.log(JSON.stringify({ ok: true, written: status !== 'igual', ...report }, null, 2));
