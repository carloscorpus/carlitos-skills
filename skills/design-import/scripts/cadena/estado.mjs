// Estado de la cadena de skills de un tema (design-import → … → wp-manual), calculado siempre desde el tema y los
// specs. Solo lee, salvo writeIndex(), que usa cadena.mjs --write. Sin dependencias.
//
// Estados: hecho, en curso, pendiente, no aplica, no detectable. Orden de evaluación por skill (gana el primero):
//   1. no aplica      los specs se pudieron leer, el alcance de _shared.md está aprobado y dicen que el proyecto no la
//                     necesita (aunque no esté instalada).
//   2. no detectable  la skill no está instalada, faltan los specs que su regla necesita o no se pudieron leer.
//   3. hecho          se cumplen todas las comprobaciones de su fila.
//   4. en curso       se cumple alguna.
//   5. pendiente      ninguna; si donde se busca no hay certeza (otra estructura de tema), no detectable.

import { existsSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseDynamicContent, parseIndex, parsePage, parseWoo, unwrap } from '../lib/specs.mjs';
import { detectTheme } from '../lib/tema.mjs';
import { CADENA, REGLAS, WOO_MARKER, WOO_MARKER_END } from './reglas.mjs';

export const START = '<!-- design-import:cadena:inicio -->';
export const END = '<!-- design-import:cadena:fin -->';
export const HEADING = '## Cadena de skills';
const PAGE_STATES = ['pendiente', 'aprobado', 'descartado', 'aplicado'];
const lf = (text) => text.replace(/\r\n/g, '\n');
const fold = (value) => value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// ---------- Rutas sin importar mayúsculas (mismo resultado en Windows, macOS y Linux) ----------

// Ruta real de `rel` dentro de `root`, comparando cada parte sin mayúsculas. null si no existe.
export function findPath(root, rel) {
    let current = root;
    for (const part of rel.split('/').filter(Boolean)) {
        let entries;
        try {
            entries = readdirSync(current);
        } catch {
            return null;
        }
        const found = entries.find((name) => name === part) ?? entries.find((name) => name.toLowerCase() === part.toLowerCase());
        if (!found) return null;
        current = join(current, found);
    }
    return current;
}
const isFile = (path) => { try { return statSync(path).isFile(); } catch { return false; } };
const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };
const readText = (path) => { try { return lf(readFileSync(path, 'utf8')); } catch { return null; } };
const listFiles = (dir, test) => (isDir(dir) ? readdirSync(dir).filter((name) => isFile(join(dir, name)) && test(name)).sort() : []);
function walk(dir, test, out = [], base = dir) {
    if (!isDir(dir)) return out;
    for (const name of readdirSync(dir).sort()) {
        const path = join(dir, name);
        if (isDir(path)) walk(path, test, out, base);
        else if (test(name)) out.push(path.slice(base.length + 1).split(/[\\/]/).join('/'));
    }
    return out;
}

// ---------- Specs, leídos sin caerse ----------

// { exists, readable, problems[], shared, sharedState, dynamic, woo, pages[], docs[] }.
// Un spec es página si su Plantilla es un .php del tema; si no, es documental (datos, plugin, correos…).
export function readSpecs(specsDir) {
    const out = { exists: false, readable: false, problems: [], sharedState: null, dynamic: [], woo: null, pages: [], docs: [] };
    const indexPath = join(specsDir, '_index.md');
    const sharedPath = join(specsDir, '_shared.md');
    if (!isFile(indexPath) && !isFile(sharedPath)) return out;
    out.exists = true;
    const indexText = readText(indexPath);
    const sharedText = readText(sharedPath);
    if (indexText === null) out.problems.push('no se pudo leer _index.md');
    if (sharedText === null) out.problems.push('no se pudo leer _shared.md');
    if (indexText === null || sharedText === null) return out;

    out.sharedState = /\*\*Estado:\*\*\s*(\S+)/.exec(sharedText)?.[1] ?? null;
    if (!['pendiente', 'aprobado', 'aplicado'].includes(out.sharedState)) out.problems.push(`_shared.md: estado ilegible (${out.sharedState ?? 'falta'})`);
    try {
        out.dynamic = parseDynamicContent(sharedText);
        out.woo = parseWoo(sharedText);
    } catch (e) {
        out.problems.push(`_shared.md: ${e.message}`);
    }

    // Filas de la tabla de páginas (fuera del bloque de la cadena): toda fila con un enlace a un .md debe leerse.
    const pagesPart = removeBlock(indexText);
    const rows = parseIndex(pagesPart);
    const linked = pagesPart.split('\n').filter((line) => line.trim().startsWith('|') && /\]\([^)]*\.md\)/i.test(line));
    if (linked.length !== rows.length) out.problems.push(`_index.md: ${linked.length - rows.length} fila(s) de la tabla de páginas no se pueden leer`);

    for (const row of rows) {
        const path = join(specsDir, row.file);
        const text = readText(path);
        if (text === null) { out.problems.push(`${row.file}: está en _index.md y no existe`); continue; }
        let page;
        try {
            page = parsePage(text, basename(row.file));
        } catch (e) {
            out.problems.push(`${row.file}: ${e.message}`);
            continue;
        }
        const state = page.labels.Estado ?? null;
        if (!PAGE_STATES.includes(state)) { out.problems.push(`${row.file}: estado ilegible (${state ?? 'falta'})`); continue; }
        if (state !== row.state) { out.problems.push(`${row.file}: el estado (${state}) no coincide con _index.md (${row.state})`); continue; }
        const template = unwrap(page.labels.Plantilla ?? row.template ?? '');
        const isPage = /\.php$/i.test(template) && !/^(\/|[a-z]:|\.\.)/i.test(template);
        const entry = {
            file: row.file,
            slug: page.slug,
            state,
            tipo: fold(unwrap(page.labels.Tipo ?? '')),
            contenido: unwrap(page.labels.Contenido ?? ''),
            filters: page.filters,
            sections: page.sections.map((s) => ({
                name: s.name,
                state: s.state,
                group: s.group,
                acf: unwrap(s.labels[REGLAS.acf.label] ?? ''),
                query: unwrap(s.labels[REGLAS.query.label] ?? ''),
            })),
        };
        (isPage ? out.pages : out.docs).push(entry);
    }
    out.readable = out.problems.length === 0;
    return out;
}

// ---------- Cada skill ----------

const row = (skill, estado, comprobado, falta = []) => ({ skill, estado, comprobado: comprobado.filter(Boolean), falta: falta.filter(Boolean) });
const countBy = (list, key) => list.reduce((acc, item) => ({ ...acc, [item[key]]: (acc[item[key]] ?? 0) + 1 }), {});
const names = (list, max = 4) => (list.length > max ? `${list.slice(0, max).join(', ')} y ${list.length - max} más` : list.join(', '));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const live = (specs) => specs.pages.filter((p) => p.state !== 'descartado');
// El alcance (qué es cada página, qué contenido dinámico hay) queda decidido cuando _shared.md está aprobado.
const scopeApproved = (specs) => ['aprobado', 'aplicado'].includes(specs.sharedState);
const SCOPE_OPEN = 'el alcance de _shared.md no está aprobado';

// Motor de una skill: el archivo y su require en functions.php.
function engine(target, rel) {
    const file = findPath(target, rel) !== null;
    const functions = readText(findPath(target, 'functions.php') ?? join(target, 'functions.php')) ?? '';
    return { file, require: functions.includes(rel), ok: file && functions.includes(rel) };
}

function designImport(specs) {
    if (!specs.exists) return row('design-import', 'pendiente', ['no hay specs/_index.md ni specs/_shared.md'], ['iniciar los specs (analyze.mjs e init.mjs)']);
    if (!specs.readable) return row('design-import', 'no detectable', [], specs.problems);
    const pages = live(specs);
    const applied = pages.filter((p) => p.state === 'aplicado').length;
    const docs = countBy(specs.docs, 'state');
    const sharedOk = ['aprobado', 'aplicado'].includes(specs.sharedState);
    const docsDone = ['aplicado', 'descartado'].filter((s) => docs[s]).map((s) => `${docs[s]} ${s}`);
    const comprobado = [
        `_shared.md ${specs.sharedState}`,
        `${applied} de ${pages.length} páginas aplicadas`,
        docsDone.length ? `specs documentales: ${docsDone.join(', ')}` : null,
    ];
    const falta = [
        sharedOk ? null : 'aprobar _shared.md',
        ...['pendiente', 'aprobado'].filter((s) => pages.some((p) => p.state === s))
            .map((s) => `${plural(pages.filter((p) => p.state === s).length, 'página', 'páginas')} en ${s}`),
        ...['pendiente', 'aprobado'].filter((s) => docs[s])
            .map((s) => (docs[s] === 1 ? `1 spec documental ${s} sin aplicar` : `${docs[s]} specs documentales ${s}s sin aplicar`)),
    ];
    const done = sharedOk && pages.length > 0 && applied === pages.length;
    return row('design-import', done ? 'hecho' : 'en curso', comprobado, falta);
}

function wpHelper(theme) {
    const { images, links } = theme.helpers;
    const comprobado = [`helpers en inc/: imagen (*${REGLAS.helper.image}) ${images ? 'sí' : 'no'}, enlace (*${REGLAS.helper.link}) ${links ? 'sí' : 'no'}`];
    if (images && links) return row('wp-helper', 'hecho', comprobado);
    if (images || links) return row('wp-helper', 'en curso', comprobado, [`falta el helper de ${images ? 'enlace' : 'imagen'}`]);
    if (!theme.viteTheme) return row('wp-helper', 'no detectable', comprobado, ['el tema no tiene la estructura de wp-vite-theme: los helpers pueden estar fuera de inc/']);
    return row('wp-helper', 'pendiente', comprobado, ['instalar los helpers de imagen y enlace']);
}

function wpAcf(target, specs) {
    if (!specs.exists) return row('wp-acf', 'no detectable', [], ['no hay specs: no se sabe qué conectar']);
    if (!specs.readable) return row('wp-acf', 'no detectable', [], specs.problems);
    const sections = live(specs).flatMap((p) => p.sections
        .filter((s) => s.state !== 'descartado' && s.group && s.group !== REGLAS.acf.sinGrupo)
        .map((s) => ({ ...s, page: p.slug })));
    if (!sections.length) {
        // Sin secciones con grupo solo es "no aplica" si ya no quedan páginas por escribir.
        if (scopeApproved(specs) && !live(specs).some((p) => p.state === 'pendiente')) return { noAplica: row('wp-acf', 'no aplica', ['ninguna sección tiene grupo de campos']) };
        return row('wp-acf', 'no detectable', ['ninguna sección con grupo todavía'], [scopeApproved(specs) ? 'hay páginas en pendiente: no se sabe si llevarán campos' : SCOPE_OPEN]);
    }
    const motor = engine(target, REGLAS.acf.engine);
    const jsonDir = findPath(target, REGLAS.acf.json);
    const json = jsonDir ? listFiles(jsonDir, (n) => /\.json$/i.test(n)).length : 0;
    const connected = sections.filter((s) => s.acf === REGLAS.acf.connected);
    const pending = [...new Set(sections.filter((s) => s.acf !== REGLAS.acf.connected).map((s) => s.page))];
    const comprobado = [
        `motor ${motor.ok ? 'instalado' : motor.file ? 'sin require' : 'no está'}`,
        `${json} archivo(s) en acf-json/`,
        `${connected.length} de ${sections.length} secciones con ACF: conectado (no revisa el contenido: wp-acf check.mjs)`,
    ];
    const falta = [
        motor.ok ? null : 'instalar el motor (install.mjs)',
        json ? null : 'generar el JSON (generate.mjs)',
        pending.length ? `conectar: ${names(pending)}` : null,
    ];
    if (motor.ok && json && connected.length === sections.length) return row('wp-acf', 'hecho', comprobado);
    if (motor.file || json || connected.length) return row('wp-acf', 'en curso', comprobado, falta);
    return row('wp-acf', 'pendiente', comprobado, falta);
}

function wpQuery(target, specs) {
    if (!specs.exists) return row('wp-query', 'no detectable', [], ['no hay specs: no se sabe si hay listados']);
    if (!specs.readable) return row('wp-query', 'no detectable', [], specs.problems);
    const wooContents = new Set(specs.dynamic.filter((r) => r.origin === REGLAS.woo.origin).map((r) => r.name));
    const listados = live(specs).filter((p) => p.tipo === REGLAS.query.listado && !(wooContents.has(p.contenido) && p.filters === null));
    if (!listados.length) {
        if (scopeApproved(specs)) return { noAplica: row('wp-query', 'no aplica', ['no hay listados que filtrar']) };
        return row('wp-query', 'no detectable', ['ningún listado registrado todavía'], [SCOPE_OPEN]);
    }
    const motor = engine(target, REGLAS.query.engine);
    const connected = listados.filter((p) => p.sections.some((s) => s.query === REGLAS.query.connected));
    const pending = listados.filter((p) => !connected.includes(p)).map((p) => p.slug);
    const comprobado = [
        `motor ${motor.ok ? 'instalado' : motor.file ? 'sin require' : 'no está'}`,
        `${connected.length} de ${listados.length} listados con alguna sección Query: conectado (no revisa el JS ni las definiciones: wp-query status.mjs)`,
    ];
    const falta = [motor.ok ? null : 'instalar el motor (install.mjs)', pending.length ? `conectar: ${names(pending)}` : null];
    if (motor.ok && !pending.length) return row('wp-query', 'hecho', comprobado);
    if (motor.file || connected.length) return row('wp-query', 'en curso', comprobado, falta);
    return row('wp-query', 'pendiente', comprobado, falta);
}

export function wooMarkers(source) {
    return [...source.matchAll(new RegExp(WOO_MARKER, 'g'))]
        .map((m) => m[1].replace(new RegExp(WOO_MARKER_END), '').trim())
        .filter(Boolean);
}

function wpWoo(target, specs) {
    if (!specs.exists) return row('wp-woocommerce', 'no detectable', [], ['no hay specs: no se sabe si hay tienda']);
    if (!specs.readable) return row('wp-woocommerce', 'no detectable', [], specs.problems);
    if (!specs.dynamic.some((r) => r.origin === REGLAS.woo.origin)) {
        if (scopeApproved(specs)) return { noAplica: row('wp-woocommerce', 'no aplica', ['ningún contenido tiene Origen: woo']) };
        return row('wp-woocommerce', 'no detectable', ['ningún contenido con Origen: woo todavía'], [SCOPE_OPEN]);
    }
    const motor = engine(target, REGLAS.woo.engine);
    const dir = findPath(target, REGLAS.woo.overrides);
    const templates = dir ? walk(dir, (n) => /\.php$/i.test(n)) : [];
    const withMarkers = templates
        .map((rel) => ({ rel, count: wooMarkers(readText(join(dir, rel)) ?? '').length }))
        .filter((t) => t.count);
    const markers = withMarkers.reduce((sum, t) => sum + t.count, 0);
    const comprobado = [
        `base ${motor.ok ? 'instalada' : motor.file ? 'sin require' : 'no está'}`,
        `${templates.length} plantilla(s) en woocommerce/, ${markers} marcador(es) woo: sin conectar (no compara @version: wp-woocommerce status.mjs)`,
    ];
    const falta = [motor.ok ? null : 'instalar la base (install.mjs)', markers ? `conectar: ${names(withMarkers.map((t) => `woocommerce/${t.rel}`))}` : null];
    if (motor.ok && !markers) return row('wp-woocommerce', 'hecho', comprobado);
    if (motor.file) return row('wp-woocommerce', 'en curso', comprobado, falta);
    return row('wp-woocommerce', 'pendiente', comprobado, falta);
}

function wpSeo(target) {
    const motor = engine(target, REGLAS.seo.engine);
    const config = findPath(target, REGLAS.seo.config) !== null;
    const auditDir = findPath(target, REGLAS.seo.audits);
    const audits = auditDir ? listFiles(auditDir, (n) => /\.md$/i.test(n)) : [];
    const keywords = findPath(target, REGLAS.seo.keywords) !== null;
    const comprobado = [
        `motor ${motor.ok ? 'instalado' : motor.file ? 'sin require' : 'no está'}`,
        `config.php ${config ? 'existe' : 'no está'} (no se comprueba que esté al día)`,
        audits.length ? `${audits.length} auditoría(s), la última ${audits.at(-1)} (no se comprueba que siga vigente)` : 'sin auditorías en specs/seo/auditoria/',
    ];
    const falta = [motor.ok ? null : 'instalar el motor (install.mjs)', config ? null : 'generar la configuración (generate.mjs)', audits.length ? null : 'auditar (audit.mjs)'];
    if (motor.ok && config && audits.length) return row('wp-seo', 'hecho', comprobado);
    if (motor.file || config || audits.length || keywords) return row('wp-seo', 'en curso', comprobado, falta);
    return row('wp-seo', 'pendiente', comprobado, falta);
}

function wpManual(target) {
    const root = findPath(target, REGLAS.manual.root);
    const outDir = findPath(target, REGLAS.manual.output);
    const pdfs = outDir ? listFiles(outDir, (n) => REGLAS.manual.pdf.test(n)) : [];
    const note = 'solo se buscó en specs/manual/';
    if (pdfs.length) return row('wp-manual', 'hecho', [`PDF: ${pdfs.join(', ')} (no se comprueba que esté al día con el admin)`]);
    if (root) return row('wp-manual', 'en curso', [`existe specs/manual/, sin PDF en salida/ (${note})`], ['capturas y PDF (capture.mjs, build.mjs)']);
    return row('wp-manual', 'pendiente', [`no existe specs/manual/ (${note}; si se usó --out en otra carpeta no se ve)`], ['init.mjs de wp-manual']);
}

// Estado completo: { rows, specs: { exists, readable, problems, pages, docs }, warnings }.
export function chainState({ target, specsDir, skillsDir }) {
    const theme = detectTheme(target);
    const specs = readSpecs(specsDir);
    const installed = (skill) => skill === 'design-import' || isFile(join(skillsDir, skill, 'SKILL.md'));
    const evaluators = {
        'design-import': () => designImport(specs),
        'wp-helper': () => wpHelper(theme),
        'wp-acf': () => wpAcf(target, specs),
        'wp-query': () => wpQuery(target, specs),
        'wp-woocommerce': () => wpWoo(target, specs),
        'wp-seo': () => wpSeo(target),
        'wp-manual': () => wpManual(target),
    };
    const warnings = [...specs.problems];
    const rows = CADENA.map((skill) => {
        let result;
        try {
            result = evaluators[skill]();
        } catch (e) {
            warnings.push(`${skill}: ${e.message}`);
            return row(skill, 'no detectable', [], [`no se pudo evaluar: ${e.message}`]);
        }
        if (result.noAplica) return result.noAplica; // 1. no aplica gana aunque la skill no esté instalada
        if (!installed(skill)) return row(skill, 'no detectable', [], ['la skill no está instalada junto a design-import']);
        return result;
    });
    return { rows, specs: { exists: specs.exists, readable: specs.readable, problems: specs.problems, pages: specs.pages.length, docs: specs.docs.length }, warnings };
}

// ---------- Bloque en _index.md ----------

const cell = (value) => (value || '—').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

// Contenido entre los marcadores (sin ellos), con saltos LF.
export function renderInner(rows) {
    return [
        'Lo escribe `cadena.mjs --write` de design-import a partir del tema y los specs: no lo edites a mano.',
        '',
        '| Skill | Estado | Qué se comprobó | Falta |',
        '|---|---|---|---|',
        ...rows.map((r) => `| ${r.skill} | ${r.estado} | ${cell(r.comprobado.join('; '))} | ${cell(r.falta.join('; '))} |`),
    ].join('\n');
}

// Marcadores del bloque: { state: 'falta' | 'roto' | 'ok', reason, start, end } con posiciones en el texto.
export function findBlock(text) {
    const starts = [...text.matchAll(/<!--\s*design-import:cadena:inicio\s*-->/g)];
    const ends = [...text.matchAll(/<!--\s*design-import:cadena:fin\s*-->/g)];
    const mentions = (text.match(/design-import:cadena:/g) ?? []).length;
    if (!mentions) return { state: 'falta' };
    if (mentions !== starts.length + ends.length) return { state: 'roto', reason: 'hay un marcador design-import:cadena a medias' };
    if (starts.length !== 1 || ends.length !== 1) return { state: 'roto', reason: `se esperaba un marcador de inicio y uno de fin (hay ${starts.length} y ${ends.length})` };
    if (ends[0].index < starts[0].index) return { state: 'roto', reason: 'el marcador de fin está antes que el de inicio' };
    return { state: 'ok', start: starts[0].index + starts[0][0].length, end: ends[0].index };
}

// El texto de _index.md sin el bloque (para leer la tabla de páginas sin mezclar).
export function removeBlock(text) {
    const block = findBlock(text);
    return block.state === 'ok' ? text.slice(0, block.start) + text.slice(block.end) : text;
}

// Compara el bloque de _index.md con el cálculo: { state: 'falta' | 'roto' | 'al día' | 'desactualizado', reason }.
export function blockStatus(indexText, rows) {
    const text = lf(indexText.replace(/^﻿/, ''));
    const block = findBlock(text);
    if (block.state !== 'ok') return block;
    return text.slice(block.start, block.end).trim() === renderInner(rows) ? { state: 'al día' } : { state: 'desactualizado' };
}

// Nuevo texto de _index.md con el bloque puesto. Respeta el BOM y los saltos de línea (CRLF o LF) del archivo y no
// toca nada fuera de los marcadores. { text, replaced } o { error }; `replaced`: había otro contenido entre los
// marcadores (desactualizado o editado a mano) y se reemplazó.
export function applyBlock(raw, rows) {
    const bom = raw.startsWith('﻿') ? '﻿' : '';
    const body = raw.slice(bom.length);
    const eol = body.includes('\r\n') ? '\r\n' : '\n';
    const inner = renderInner(rows).split('\n').join(eol);
    const block = findBlock(body);
    if (block.state === 'roto') return { error: block.reason };
    if (block.state === 'falta') {
        const ending = body === '' || body.endsWith('\n') ? '' : eol;
        return { text: `${bom}${body}${ending}${eol}${HEADING}${eol}${eol}${START}${eol}${inner}${eol}${END}${eol}`, replaced: false };
    }
    const current = lf(body.slice(block.start, block.end)).trim();
    return {
        text: `${bom}${body.slice(0, block.start)}${eol}${inner}${eol}${body.slice(block.end)}`,
        replaced: current.includes('| Skill |') && current !== renderInner(rows),
    };
}

// Decodifica UTF-8 estricto: null si el archivo no es UTF-8.
export function decodeUtf8(buffer) {
    try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);
    } catch {
        return null;
    }
}

// Escribe _index.md: temporal en la misma carpeta y renombre. Si el archivo cambió desde que se leyó, no escribe.
// `hooks.beforeRename` es solo para las pruebas. { changed } o { error, code }.
export function writeIndex(path, original, next, hooks = {}) {
    if (next === original) return { changed: false };
    const tmp = join(dirname(path), `${basename(path)}.tmp-${process.pid}`);
    const encoded = Buffer.from(next, 'utf8');
    try {
        writeFileSync(tmp, encoded);
        hooks.beforeRename?.();
        const now = decodeUtf8(readFileSync(path));
        if (now !== original) {
            unlinkSync(tmp);
            return { code: 3, error: 'otro proceso escribió _index.md mientras se armaba el bloque: vuelve a correr cadena.mjs --write' };
        }
        renameSync(tmp, path);
        return { changed: true };
    } catch (e) {
        if (existsSync(tmp)) unlinkSync(tmp);
        return { code: 3, error: `no se pudo escribir _index.md (${e.code ?? e.message}); el archivo no se tocó` };
    }
}

