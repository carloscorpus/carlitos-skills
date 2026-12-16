// GENERADO desde shared/specs.mjs por scripts/sync-shared.mjs. No editar aquí:
// edita el original y corre `node scripts/sync-shared.mjs`.

// Lector de los specs de design-import (specs/_index.md, _shared.md y una página por archivo).
// Sin dependencias. Lo usan design-import (check.mjs), wp-acf (generate.mjs, check.mjs), wp-query, wp-seo y wp-helper (install.mjs).
//
// ORIGINAL: shared/specs.mjs. Cada skill lleva su copia en skills/<skill>/scripts/lib/specs.mjs.
// Edita solo este archivo y corre `node scripts/sync-shared.mjs`.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
export const labels = (text) => Object.fromEntries([...text.matchAll(/^- \*\*(.+?):\*\*[ \t]*(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
export const unwrap = (value) => value.replace(/^`+|`+$/g, '').trim();
export const normalizeText = (value) => value.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
// Marcadores de resaltado de <prefix>_highlight() (wp-helper). Es la única lista: wp-helper/install.mjs valida
// con ella (el orden decide el primer marcador libre) y tiene que coincidir con la de
// wp-helper/templates/inc/helpers/text.php.tpl ('*|~^='; lo comprueba la prueba de wp-helper).
// stripMarkers() es solo para comparar el texto del spec con el de la plantilla o la carga (phpLiterals y los
// check.mjs), nunca para código ni URLs. Lo que se guarda en los specs conserva los marcadores.
export const HIGHLIGHT_MARKERS = ['*', '|', '~', '^', '='];
const MARKERS_RE = new RegExp(`[${HIGHLIGHT_MARKERS.map((m) => `\\${m}`).join('')}]`, 'g');
export const stripMarkers = (value) => value.replace(MARKERS_RE, '');
export const slugify = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// "… Opciones: Madera, Metal." al final de la descripción de un campo -> { madera: 'Madera', metal: 'Metal' }
// (las claves son las que guarda ACF). null si la descripción no trae opciones.
export function fieldChoices(description) {
    const list = /Opciones:\s*(.+?)\.?$/i.exec(description)?.[1];
    if (!list) return null;
    return Object.fromEntries(list.split(',').map((label) => label.trim()).filter(Boolean).map((label) => [slugify(label).replaceAll('-', '_') || label, label]));
}
// Un texto partido en un campo por línea (`home_hero_titulo_linea_1`, `_linea_2`…) -> [{ base, fields }].
// Debería ser un solo textarea con los saltos escritos como <br> en "valor actual".
export function lineSplits(names) {
    const bases = new Map();
    for (const name of names) {
        const base = /^(.+)_linea_?\d+$/.exec(name)?.[1];
        if (!base) continue;
        if (!bases.has(base)) bases.set(base, []);
        bases.get(base).push(name);
    }
    return [...bases].filter(([, fields]) => fields.length > 1).map(([base, fields]) => ({ base, fields }));
}
export const noAccent =(value) => value.toLowerCase().replace('estatica', 'estática').replace('catalogo', 'catálogo');

// Filas de una tabla Markdown, sin la cabecera ni la línea de guiones.
export function parseTable(block) {
    const rows = [];
    for (const line of block.split('\n')) {
        if (!line.trim().startsWith('|')) continue;
        const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.trim());
        if (cells.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;
        rows.push(cells);
    }
    return rows.slice(1);
}

// Cuerpo de un "## Título" de _shared.md (sin la línea del título).
export const chunk = (text, heading) => text.split(/^## /m).find((part) => part.startsWith(heading))?.split('\n').slice(1).join('\n');

// Filas de _index.md: { title, file, template, state }.
export function parseIndex(text) {
    const rows = [];
    for (const line of text.split('\n')) {
        const m = /^\|\s*(.+?)\s*\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*(.*?)\s*\|\s*(\S+)\s*\|$/.exec(line);
        if (m) rows.push({ title: m[1], file: m[3], template: unwrap(m[4]), state: m[5] });
    }
    return rows;
}

// Tabla "Contenido dinámico" de _shared.md. Las taxonomías salen del texto de la celda:
// "`categoria_producto` (jerárquica: Sillas, Mesas); `marca`" -> [{ key, hierarchical, terms, native }].
export function parseDynamicContent(sharedText) {
    const NATIVE = new Set(['category', 'post_tag']);
    return parseTable(chunk(sharedText, 'Contenido dinámico') ?? '').map((cells) => {
        const [name, origin, taxonomies, fields, filters, templates, action] = cells.map((cell) => unwrap(cell ?? ''));
        const found = [];
        for (const m of (cells[2] ?? '').matchAll(/`([a-z][a-z0-9_-]*)`([^`;]*)/g)) {
            const detail = m[2];
            const terms = /:\s*([^)]*)\)?/.exec(detail)?.[1]?.split(',').map((t) => t.trim().replace(/\.$/, '')).filter(Boolean) ?? [];
            found.push({
                key: m[1],
                hierarchical: /jer[aá]rquica/i.test(detail) && !/no jer[aá]rquica/i.test(detail),
                terms,
                native: NATIVE.has(m[1]),
            });
        }
        return { name, origin, taxonomies: found, taxonomiesText: taxonomies, fields, filters, templates, action };
    });
}

// Tabla "Menús" dentro de "## Sitio": { location, where, links }.
export function parseMenus(sharedText) {
    return parseTable(chunk(sharedText, 'Sitio') ?? '').map((cells) => {
        const [location, where, links] = cells.map((cell) => unwrap(cell ?? ''));
        return { location, where, links };
    });
}

// ---------- WooCommerce ----------

// Sección "## WooCommerce" de _shared.md: cómo se dibuja cada pieza que WooCommerce puede entregar como
// plantilla PHP (clásico) o como bloque, más las variaciones y los filtros de tienda.
// Devuelve null si el spec no tiene la sección. Valores normalizados: mode 'clásico' | 'bloques' |
// 'no aplica' (cualquier otro texto se deja como vino para que check.mjs lo marque); variations y
// shopFilters 'sí' | 'no' | null (falta).
export const WOO_PIECES = ['carrito', 'checkout', 'mini-carrito', 'cuenta'];
export const WOO_MODES = ['clásico', 'bloques', 'no aplica'];
const wooFold = (value) => value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
export function parseWoo(sharedText) {
    const body = chunk(sharedText, 'WooCommerce');
    if (body === undefined) return null;
    const pieces = parseTable(body).map((cells) => {
        const [piece, mode] = cells.map((cell) => unwrap(cell ?? ''));
        const folded = wooFold(mode);
        return { piece, mode: folded === 'clasico' ? 'clásico' : ['bloques', 'no aplica'].includes(folded) ? folded : mode };
    });
    const info = labels(body);
    // La plantilla trae la sección vacía: sin filas ni valores es como si no existiera.
    if (!pieces.length && !info.Variaciones && !info['Filtros de tienda']) return null;
    const yesNo = (value) => (value === undefined ? null : wooFold(unwrap(value)) === 'si' ? 'sí' : wooFold(unwrap(value)) === 'no' ? 'no' : unwrap(value));
    return { pieces, variations: yesNo(info.Variaciones), shopFilters: yesNo(info['Filtros de tienda']) };
}

// ---------- Filtros de un listado ----------

export const FILTER_TYPES = ['taxonomía', 'rango', 'opciones', 'búsqueda', 'orden', 'fecha'];
export const ORDER_KEYWORDS = ['reciente', 'antiguo', 'az', 'za', 'relevancia', 'popularidad', 'valoracion']; // popularidad y valoracion: solo en una tienda de WooCommerce
const fold = (value) => value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// Tabla "**Filtros**" del resumen de un listado (antes de la primera sección). null si no hay tabla.
// Cada fila: { name, type, source, fields, orders, multiple, count, view }, con los valores normalizados:
// type uno de FILTER_TYPES, multiple 'no' | 'o' | 'y', count 'ninguno' | 'fijo' | 'dinámico'. Un valor que no
// se reconoce queda como vino (y null en multiple) para que check.mjs lo informe.
export function parseFilters(header) {
    const lines = header.split('\n');
    const start = lines.findIndex((line) => line.trim() === '**Filtros**');
    if (start === -1) return null;
    const table = [];
    for (const line of lines.slice(start + 1)) {
        if (line.trim().startsWith('|')) table.push(line);
        else if (table.length || line.trim()) break;
    }
    return parseTable(table.join('\n')).map((cells) => {
        const [rawName, rawType, rawSource, rawMultiple, rawCount, rawView] = cells.map((cell) => cell ?? '');
        const type = FILTER_TYPES.find((t) => fold(t) === fold(unwrap(rawType))) ?? unwrap(rawType);
        const multiple = fold(rawMultiple);
        const count = fold(rawCount);
        const orders = type !== 'orden' ? [] : rawSource.split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
            const field = /^`([^`]+)`\s*(asc|desc)?$/i.exec(part);
            return field ? { key: `${field[1]}:${(field[2] ?? 'asc').toLowerCase()}`, field: field[1], dir: (field[2] ?? 'asc').toLowerCase() } : { key: fold(unwrap(part)) };
        });
        return {
            name: unwrap(rawName),
            type,
            source: unwrap(rawSource),
            fields: [...rawSource.matchAll(/`([^`]+)`/g)].map((m) => m[1]),
            orders,
            multiple: ['', '—', '-', 'no'].includes(multiple) ? 'no' : /^si\s*\(\s*o\s*\)$/.test(multiple) ? 'o' : /^si\s*\(\s*y\s*\)$/.test(multiple) ? 'y' : null,
            count: ['', '—', '-', 'ninguno'].includes(count) ? 'ninguno' : count === 'fijo' ? 'fijo' : count === 'dinamico' ? 'dinámico' : unwrap(rawCount),
            view: unwrap(rawView),
        };
    });
}

// Una página: { file, slug, prefix, labels, filters, sections }. Cada sección: { name, labels, group, state, fields }.
// Cada campo: { name, type, description, current, breaks, required }; `breaks`: el valor actual trae <br>
// (un texto en varias líneas). `filters`: parseFilters del resumen (null sin tabla).
export function parsePage(text, file) {
    const slug = file.replace(/\.md$/, '');
    const [header, ...blocks] = text.split(/^## Sección: /m);
    const sections = blocks.map((block) => {
        const data = labels(block);
        const fieldsBlock = /\*\*Campos ACF\*\*([\s\S]*?)(?=\n\*\*Criterios de aceptación\*\*|$)/.exec(block)?.[1] ?? '';
        const fields = parseTable(fieldsBlock).map((cells) => ({
            name: unwrap(cells[0] ?? ''),
            type: unwrap(cells[1] ?? ''),
            description: normalizeText(cells[2] ?? ''),
            current: normalizeText(unwrap(cells[3] ?? '')),
            breaks: /<br\s*\/?>/i.test(cells[3] ?? ''),
            required: ['sí', 'si'].includes((cells[4] ?? '').toLowerCase()),
        }));
        return {
            name: block.split('\n')[0].trim(),
            labels: data,
            group: unwrap(data.Grupo ?? ''),
            state: data.Estado ?? '',
            fields,
        };
    });
    return { file, slug, prefix: `${slug.replaceAll('-', '_')}_`, labels: labels(header), filters: parseFilters(header), seo: parseSeo(header), sections };
}

// ---------- SEO ----------

// Línea "- **SEO:**" del resumen de una página, con sus sub-viñetas (dos espacios + "- Clave: valor"):
//   - H1: «texto visible»                       -> h1
//   - Tipo de página: `ProfilePage`             -> pageTypes ['ProfilePage']
//   - Entidad: `Person` (jobTitle `campo`, knowsAbout taxonomía `tax`, medicalSpecialty = `Psychiatric`)
//                                               -> entity { type, props: [{ prop, kind: campo|taxonomía|valor, value }] }
//   - Título: plantilla con variables de Yoast   -> title
//   - Descripción: `campo`, `campo`              -> description ['campo', …] (respaldo, en orden)
//   - Preguntas: `grupo.repeater` (pregunta, respuesta) -> faq { path, question, answer }
//   - Aviso: texto libre                         -> notice
// null si la página no tiene la línea. Las claves que no se reconocen quedan en `extra`.
export function parseSeo(header) {
    const lines = header.split('\n');
    const start = lines.findIndex((line) => /^- \*\*SEO:\*\*/.test(line));
    if (start === -1) return null;
    const items = {};
    const inline = lines[start].replace(/^- \*\*SEO:\*\*/, '').trim();
    for (const line of lines.slice(start + 1)) {
        const m = /^[ \t]+- ([^:]+):[ \t]*(.*)$/.exec(line);
        if (!m) break;
        items[fold(m[1])] = { key: m[1].trim(), value: m[2].trim() };
    }
    const get = (key) => items[key]?.value;
    let entity = null;
    if (get('entidad')) {
        const value = get('entidad');
        const type = ticks(value.split('(')[0])[0] ?? null;
        const inside = /\((.*)\)\s*$/.exec(value)?.[1] ?? '';
        const props = inside.split(',').map((part) => part.trim()).filter(Boolean).map((part) => ({
            prop: /^([A-Za-z]+)/.exec(part)?.[1] ?? '',
            kind: /=/.test(part) ? 'valor' : /taxonom[ií]a/i.test(part) ? 'taxonomía' : 'campo',
            value: ticks(part)[0] ?? '',
        }));
        entity = { type, props };
    }
    let faq = null;
    if (get('preguntas')) {
        const value = get('preguntas');
        const names = /\(([^)]*)\)/.exec(value)?.[1]?.split(',').map((n) => n.trim()).filter(Boolean) ?? [];
        faq = { path: ticks(value)[0] ?? '', question: names[0] ?? 'pregunta', answer: names[1] ?? 'respuesta' };
    }
    const known = ['h1', 'tipo de pagina', 'entidad', 'titulo', 'descripcion', 'preguntas', 'aviso'];
    return {
        inline,
        h1: get('h1') ?? null,
        pageTypes: ticks(get('tipo de pagina')),
        entity,
        title: get('titulo') ? unwrap(get('titulo')) : null,
        description: ticks(get('descripcion')),
        faq,
        notice: get('aviso') ?? null,
        extra: Object.fromEntries(Object.entries(items).filter(([key]) => !known.includes(key)).map(([, item]) => [item.key, item.value])),
    };
}

const ticks = (value) => [...(value ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());

// Sección "## SEO" de _shared.md (null si no está o está vacía):
//   - **Tipo de negocio:** `MedicalClinic`             -> businessTypes ['MedicalClinic'] (tipos de schema.org)
//   - **Datos del negocio:** `opciones_contacto`        -> dataGroup (grupo de la página de opciones)
//   - **Zona:** Lima, PE                                -> zone { text, region: 'Lima', country: 'PE' }
//   - **Propiedades:** medicalSpecialty = `Psychiatric` -> props [{ prop, value }] (separadas por ;)
//   - **Sin indexar:** `category`, `post_tag`          -> noindex ['category', 'post_tag'] (taxonomías que no van a Google
//                                                         aunque tengan plantilla: decisión del proyecto)
export function parseSeoShared(sharedText) {
    const body = chunk(sharedText, 'SEO');
    if (body === undefined) return null;
    const info = labels(body);
    const businessTypes = ticks(info['Tipo de negocio']);
    const zoneText = (info.Zona ?? '').trim();
    const zoneParts = zoneText.split(',').map((part) => part.trim()).filter(Boolean);
    const props = (info.Propiedades ?? '').split(';').map((part) => part.trim()).filter(Boolean).map((part) => ({
        prop: /^([A-Za-z]+)/.exec(part)?.[1] ?? '',
        value: ticks(part)[0] ?? part.split('=')[1]?.trim() ?? '',
    })).filter((p) => p.prop);
    if (!businessTypes.length && !zoneText && !info['Datos del negocio']) return null;
    return {
        businessTypes,
        dataGroup: ticks(info['Datos del negocio'])[0] ?? null,
        zone: zoneText ? { text: zoneText, region: zoneParts.length > 1 ? zoneParts.slice(0, -1).join(', ') : null, country: zoneParts.at(-1) ?? null } : null,
        props,
        noindex: ticks(info['Sin indexar']),
    };
}

// ---------- Plantillas PHP ----------

// Textos fijos de una plantilla PHP: lo que queda entre etiquetas sin los bloques PHP.
export function phpTexts(path) {
    return read(path)
        .replace(/<\?(?:php|=)[\s\S]*?\?>/g, ' ')
        .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<[^>]*>/g, '\n')
        .split('\n')
        .map((line) => line.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim())
        .filter((line) => line.length > 1);
}

// Textos entre comillas dentro de los bloques PHP: la plantilla puede guardar el texto fijo en una
// variable o arreglo al inicio ($titulo = '...'). Se quitan los marcadores de resaltado (HIGHLIGHT_MARKERS):
// el resultado solo sirve para buscar textos del spec, no es el código de la plantilla.
export function phpLiterals(path) {
    const literals = [];
    // Atributos con texto del diseño: el alt de una imagen, un title, un aria-label.
    for (const [, , value] of read(path).matchAll(/\b(alt|title|aria-label|placeholder)="([^"<>]*)"/g)) {
        const text = value.replace(/\s+/g, ' ').trim();
        if (text.length > 1) literals.push(text);
    }
    for (const [block] of read(path).matchAll(/<\?(?:php|=)[\s\S]*?(?:\?>|$)/g)) {
        for (const [, single, double] of block.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)) {
            // Entre comillas dobles, "\n" es un salto de línea (texto de un textarea) y "\$" un signo de dólar.
            const raw = double === undefined ? single : double.replace(/\\[nrt]/g, ' ').replace(/\\\$/g, '$');
            const text = stripMarkers(raw.replace(/\\(['"\\])/g, '$1')).replace(/\s+/g, ' ').trim();
            if (text.length > 1) literals.push(text);
        }
    }
    return literals;
}

// ---------- Todo el directorio de specs ----------

// Lee _index.md, _shared.md y las páginas. `states` y `wanted` (listas) filtran `pages`; `all` trae todas
// las páginas registradas en _index.md.
export function loadSpecs(specsDir, { states = null, wanted = null } = {}) {
    const index = parseIndex(read(join(specsDir, '_index.md')));
    const dynamic = parseDynamicContent(read(join(specsDir, '_shared.md')));
    const files = readdirSync(specsDir).filter((name) => name.endsWith('.md') && !name.startsWith('_'));
    const all = files
        .map((name) => parsePage(read(join(specsDir, name)), name))
        .filter((page) => index.some((row) => row.file === page.file));
    const pages = all
        .filter((page) => (wanted ? wanted.includes(page.slug) : true))
        .filter((page) => (states ? states.includes(page.labels.Estado) : true));
    return { index, dynamic, files, all, pages };
}

export const hasSpecs = (specsDir) => existsSync(join(specsDir, '_index.md')) && existsSync(join(specsDir, '_shared.md'));
