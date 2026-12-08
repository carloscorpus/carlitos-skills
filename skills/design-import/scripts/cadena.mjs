#!/usr/bin/env node
// En qué punto de la cadena de skills va el tema: design-import → wp-helper → wp-acf → wp-query → wp-woocommerce →
// wp-seo → wp-manual. Se calcula siempre a partir del tema y de los specs; con --write deja una copia en
// specs/_index.md, entre <!-- design-import:cadena:inicio --> y <!-- design-import:cadena:fin -->.
//
// Uso (desde la raíz del tema):
//   node cadena.mjs [--target <dir>] [--specs specs] [--skills-dir <dir>] [--write]
//
//   --target <dir>      raíz del tema (por defecto, la carpeta actual).
//   --specs <dir>       carpeta de los specs, relativa al tema (por defecto, specs).
//   --skills-dir <dir>  dónde buscar las otras skills de la cadena (por defecto, la carpeta que contiene a
//                       design-import). Para las pruebas o una instalación fuera del plugin. Una skill que no está
//                       ahí queda "no detectable", salvo que no aplique.
//   --write             escribe el bloque en specs/_index.md. Sin este flag solo lee.
//
// Estados: hecho, en curso, pendiente, no aplica, no detectable (orden de evaluación en cadena/estado.mjs). Cada fila
// dice qué se comprobó: "hecho" no promete más que eso.
//
// --write solo cambia lo que está entre sus marcadores (sin marcadores agrega el bloque al final), respeta el BOM y
// los saltos de línea del archivo y, si el resultado es igual, no escribe. Escribe un temporal y lo renombra; si
// _index.md cambió mientras tanto, no escribe.
//
// Sale con JSON en stdout. Códigos: 0 ok, 1 error de uso, 2 no se puede escribir de forma segura (marcadores rotos o
// repetidos, archivo que no es UTF-8), 3 _index.md cambió durante la escritura o no se pudo renombrar.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { applyBlock, blockStatus, chainState, decodeUtf8, writeIndex } from './cadena/estado.mjs';
import { fail } from './lib/common.mjs';

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            target: { type: 'string', default: process.cwd() },
            specs: { type: 'string', default: 'specs' },
            'skills-dir': { type: 'string' },
            write: { type: 'boolean', default: false },
        },
    }));
} catch (e) {
    fail(1, e.message);
}

const target = resolve(args.target);
if (!existsSync(join(target, 'style.css')) || !existsSync(join(target, 'functions.php'))) fail(1, 'No parece un tema WordPress (ejecuta desde la raíz del tema).');
const specsDir = join(target, args.specs);
const skillsDir = args['skills-dir'] ? resolve(args['skills-dir']) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const indexPath = join(specsDir, '_index.md');

const { rows, specs, warnings } = chainState({ target, specsDir, skillsDir });
const result = { ok: true, target, rows, specs, warnings };

const raw = existsSync(indexPath) ? decodeUtf8(readFileSync(indexPath)) : null;
if (existsSync(indexPath)) result.block = raw === null ? { state: 'ilegible', reason: '_index.md no es UTF-8' } : blockStatus(raw, rows);

if (args.write) {
    if (!existsSync(indexPath)) fail(1, `No existe ${args.specs}/_index.md: corre primero init.mjs.`, { rows });
    if (raw === null) fail(2, '_index.md no es UTF-8: no se escribe.', { rows });
    const applied = applyBlock(raw, rows);
    if (applied.error) fail(2, `No se escribe: ${applied.error}. Arregla los marcadores de _index.md a mano.`, { rows });
    const written = writeIndex(indexPath, raw, applied.text);
    if (written.error) fail(written.code, written.error, { rows });
    result.written = written.changed;
    if (applied.replaced && written.changed) warnings.push('Se reemplazó un bloque distinto (desactualizado o editado a mano): el bloque se genera, no se edita.');
    result.block = { state: 'al día' };
}

console.log(JSON.stringify(result, null, 2));
