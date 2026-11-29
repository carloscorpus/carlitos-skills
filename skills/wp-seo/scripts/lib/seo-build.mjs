// Lógica propia de wp-seo (no es una copia de shared/): lee acf-json/, los specs y el inventario de palabras
// clave, y arma la configuración que usa el motor PHP (inc/seo/config.php). Sin dependencias.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { chunk, loadSpecs, parseSeoShared, parseTable, read, unwrap } from './specs.mjs';

// ---------- acf-json ----------

// Tipos de contenido, taxonomías, grupos de campos y páginas de opciones del tema.
export function readAcfJson(dir) {
    const out = { postTypes: [], taxonomies: [], groups: [], optionsPages: [] };
    if (!existsSync(dir)) return out;
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
        let json;
        try {
            json = JSON.parse(readFileSync(join(dir, name), 'utf8'));
        } catch {
            continue;
        }
        if (Array.isArray(json.fields)) {
            out.groups.push({ file: name, title: json.title ?? '', location: json.location ?? [], fields: json.fields });
        } else if (json.post_type && !json.taxonomy) {
            out.postTypes.push({
                name: json.post_type,
                plural: json.labels?.name || json.title || json.post_type,
                singular: json.labels?.singular_name || json.post_type,
                hasArchive: Boolean(json.has_archive),
                taxonomies: json.taxonomies ?? [],
                public: json.public !== false,
            });
        } else if (json.taxonomy) {
            out.taxonomies.push({
                name: json.taxonomy,
                objectTypes: json.object_type ?? [],
                public: json.public !== false && json.publicly_queryable !== false,
                title: json.title ?? json.taxonomy,
            });
        } else if (json.menu_slug) {
            out.optionsPages.push({ slug: json.menu_slug, title: json.page_title ?? json.menu_slug });
        }
    }
    return out;
}

const allTopFields = (acf) => acf.groups.flatMap((group) => group.fields);

// Convierte el nombre de un campo como lo escribe design-import en la ruta que lee get_field():
//   'especialista_perfil_cargo'                  -> ['especialista_perfil', 'cargo']
//   'especialista_perfil_colegiaturas.registro'  -> ['especialista_perfil', 'colegiaturas', '*', 'registro']
//   'faq_preguntas.grupos.preguntas'             -> ['faq_preguntas', 'grupos', '*', 'preguntas', '*'] (termina en filas)
// Después de un repeater va '*' (cada fila). Devuelve { path, type, found }.
export function resolveField(acf, name, top = allTopFields(acf)) {
    const [first, ...rest] = name.split('.');
    let field = top.find((f) => f.name === first);
    let path = [];
    if (field) {
        path = [field.name];
    } else {
        for (const group of top.filter((f) => f.type === 'group' && first.startsWith(`${f.name}_`))) {
            const sub = (group.sub_fields ?? []).find((f) => f.name === first.slice(group.name.length + 1));
            if (sub) {
                field = sub;
                path = [group.name, sub.name];
                break;
            }
        }
    }
    if (!field) return { path: name.split('.'), type: null, found: false };
    for (const segment of rest) {
        if (field.type === 'repeater' || field.type === 'flexible_content') path.push('*');
        const next = (field.sub_fields ?? []).find((f) => f.name === segment);
        if (!next) return { path: [...path, segment], type: null, found: false };
        field = next;
        path.push(next.name);
    }
    if (field.type === 'repeater') path.push('*');
    return { path, type: field.type, found: true, field };
}

// Subcampos del grupo de datos del negocio, reconocidos por su nombre (los de design-import: sitio-global.md).
const BUSINESS_FIELDS = [
    ['telephone', /^(telefono|celular|whatsapp)/],
    ['email', /^(correo|email)/],
    ['streetAddress', /^(direccion_calle|calle|direccion)$/],
    ['addressLocality', /^(distrito|ciudad|localidad|direccion_distrito|direccion_ciudad)$/],
    ['addressRegion', /^(region|departamento|provincia|estado|direccion_region)$/],
    ['postalCode', /^(codigo_postal|cp|direccion_cp|direccion_codigo_postal)$/],
    ['addressCountry', /^(pais|direccion_pais)$/],
    ['openingHours', /^horario/],
    ['geo', /^(mapa|ubicacion_mapa|google_map)$/],
];

export function businessFields(acf, groupName) {
    const group = allTopFields(acf).find((f) => f.name === groupName);
    if (!group) return { found: false, fields: {} };
    const subs = group.sub_fields ?? [];
    const fields = {};
    for (const [prop, pattern] of BUSINESS_FIELDS) {
        const exact = subs.find((f) => f.name === prop);
        const match = exact ?? subs.find((f) => pattern.test(f.name) && (prop !== 'email' || f.type === 'email' || /correo|email/.test(f.name)));
        if (match) fields[prop] = match.name;
    }
    // Un teléfono llamado solo "telefono" gana a "telefono_citas"; si no, el primero.
    const phone = subs.find((f) => f.name === 'telefono');
    if (phone) fields.telephone = phone.name;
    return { found: true, fields };
}

// ---------- Dónde aplica cada spec ----------

// La plantilla del spec dice a qué página de WordPress corresponde.
export function conditionFor(template) {
    const t = unwrap(template ?? '').split(/[,\s]/)[0].replace(/^\.?\//, '');
    if (!t) return null;
    if (t === 'front-page.php') return { tipo: 'portada', valor: '' };
    if (t === 'home.php') return { tipo: 'blog', valor: '' };
    if (t === 'single.php') return { tipo: 'single', valor: 'post' };
    if (t === 'page.php') return { tipo: 'pagina', valor: '' };
    if (t === 'category.php') return { tipo: 'taxonomia', valor: 'category' };
    if (t === 'tag.php') return { tipo: 'taxonomia', valor: 'post_tag' };
    let m = /^single-([a-z0-9_-]+)\.php$/.exec(t);
    if (m) return { tipo: 'single', valor: m[1] };
    m = /^archive-([a-z0-9_-]+)\.php$/.exec(t);
    if (m) return { tipo: 'archivo', valor: m[1] };
    m = /^taxonomy-([a-z0-9_-]+)\.php$/.exec(t);
    if (m) return { tipo: 'taxonomia', valor: m[1] };
    if (/^woocommerce\//.test(t)) return { tipo: 'woo', valor: t };
    return { tipo: 'plantilla', valor: t };
}

// ---------- Inventario de palabras clave (specs/seo/palabras-clave.md) ----------

// Tabla URL | Frase clave | Título | Descripción | H1 | Estado. Devuelve todas las filas.
export function parseInventory(text) {
    return parseTable(text).filter((cells) => cells.length >= 6).map((cells) => {
        const clean = (value) => {
            const v = unwrap(value ?? '').replace(/\\\|/g, '|').trim();
            return ['', '—', '-'].includes(v) ? '' : v;
        };
        return {
            url: clean(cells[0]),
            phrase: clean(cells[1]),
            title: clean(cells[2]),
            description: clean(cells[3]),
            h1: clean(cells[4]),
            state: clean(cells[5]).toLowerCase(),
        };
    }).filter((row) => row.url);
}

export function inventoryPath(target) {
    return join(target, 'specs/seo/palabras-clave.md');
}

// ---------- Títulos y ajustes de Yoast ----------

const DEFAULT_SINGLE = '%%title%% %%page%% %%sep%% %%sitename%%';
const DEFAULT_ARCHIVE = '%%pt_plural%% %%page%% %%sep%% %%sitename%%';
const DEFAULT_TERM = '%%term_title%% %%page%% %%sep%% %%sitename%%';

// Plantillas que el diseño tiene (para saber qué taxonomía tiene un listado propio).
function designTemplates(specs) {
    const names = new Set();
    for (const row of specs.index) for (const t of row.template.split(/[,\s]+/)) if (t) names.add(unwrap(t));
    for (const row of specs.dynamic) for (const m of (row.templates ?? '').matchAll(/([\w/-]+\.php)/g)) names.add(m[1]);
    return names;
}

const TAXONOMY_TEMPLATE = { category: 'category.php', post_tag: 'tag.php' };

// ---------- Configuración completa ----------

// Arma la configuración desde el tema: { config, warnings, summary }. `config` es lo que el motor PHP lee.
export function buildConfig(target, { specsDir = join(target, 'specs'), acfDir = join(target, 'acf-json'), version = '0.0.0' } = {}) {
    const warnings = [];
    const acf = readAcfJson(acfDir);
    const hasSpecsDir = existsSync(join(specsDir, '_index.md')) && existsSync(join(specsDir, '_shared.md'));
    const specs = hasSpecsDir ? loadSpecs(specsDir) : { index: [], dynamic: [], all: [], pages: [] };
    const sharedText = hasSpecsDir ? read(join(specsDir, '_shared.md')) : '';
    const shared = hasSpecsDir ? parseSeoShared(sharedText) : null;
    if (!hasSpecsDir) warnings.push('No hay specs de design-import: solo se arman títulos y ajustes generales (sin schema por página).');
    else if (!shared) warnings.push('specs/_shared.md no tiene la sección "## SEO" (tipo de negocio, datos, zona): el schema del negocio queda como Organization de Yoast.');

    const woo = specs.dynamic.some((row) => /woo/i.test(row.origin ?? ''));

    // Negocio
    let negocio = null;
    if (shared) {
        const data = shared.dataGroup ? businessFields(acf, shared.dataGroup) : { found: false, fields: {} };
        if (shared.dataGroup && !data.found) warnings.push(`El grupo de datos del negocio \`${shared.dataGroup}\` no está en acf-json/.`);
        if (!shared.businessTypes.length) warnings.push('Falta el "Tipo de negocio" en la sección SEO de _shared.md.');
        if (shared.zone?.country && !/^[A-Z]{2}$/.test(shared.zone.country)) {
            warnings.push(`Zona: el país "${shared.zone.country}" debe ser el código de 2 letras (PE, MX, ES…).`);
        }
        negocio = {
            tipos: shared.businessTypes,
            grupo: shared.dataGroup ?? '',
            campos: data.fields,
            zona: { region: shared.zone?.region ?? '', pais: /^[A-Z]{2}$/.test(shared.zone?.country ?? '') ? shared.zone.country : '' },
            propiedades: Object.fromEntries(shared.props.map((p) => [p.prop, p.value])),
        };
    }

    // Páginas con línea SEO
    const paginas = [];
    const titleFor = {};
    const top = allTopFields(acf);
    const resolve = (name, where) => {
        const r = resolveField(acf, name, top);
        if (!r.found) warnings.push(`${where}: el campo \`${name}\` no está en acf-json/.`);
        return r.path;
    };
    for (const page of specs.all) {
        const seo = page.seo;
        const donde = conditionFor(page.labels.Plantilla);
        const global = /^global$/i.test((page.labels.Tipo ?? '').trim());
        if (!seo) {
            if (!global && page.labels.Estado && page.labels.Estado !== 'descartado') warnings.push(`${page.file}: falta la línea "SEO" (H1 y tipo de página).`);
            continue;
        }
        if (!donde) {
            warnings.push(`${page.file}: sin "Plantilla", no sé a qué página aplica el SEO.`);
            continue;
        }
        if (seo.title) titleFor[`${donde.tipo}:${donde.valor}`] = seo.title;
        if (donde.tipo === 'woo') continue; // WooCommerce imprime su propio schema de producto: no se toca.
        const entry = { spec: page.file, donde, tipos: seo.pageTypes };
        if (seo.entity?.type) {
            if (woo && seo.entity.type === 'Product') {
                warnings.push(`${page.file}: Product lo imprime WooCommerce; la entidad se omite para no duplicarlo.`);
            } else {
                entry.entidad = {
                    tipo: seo.entity.type,
                    props: seo.entity.props.filter((p) => p.prop && p.value).map((p) => (p.kind === 'campo'
                        ? { prop: p.prop, fuente: 'campo', ruta: resolve(p.value, page.file) }
                        : { prop: p.prop, fuente: p.kind === 'taxonomía' ? 'taxonomia' : 'valor', valor: p.value })),
                };
            }
        }
        // `extracto`: el extracto de WordPress (el escrito o, si no hay, el inicio del contenido).
        if (seo.description.length) entry.descripcion = seo.description.map((name) => (name === 'extracto' ? 'extracto' : resolve(name, page.file)));
        if (seo.faq?.path) {
            const r = resolveField(acf, seo.faq.path, top);
            if (!r.found) warnings.push(`${page.file}: el campo de preguntas \`${seo.faq.path}\` no está en acf-json/.`);
            else if (r.type !== 'repeater') warnings.push(`${page.file}: \`${seo.faq.path}\` debe ser un repeater con las preguntas.`);
            entry.faq = { ruta: r.path, pregunta: seo.faq.question, respuesta: seo.faq.answer };
            if (!entry.tipos.includes('FAQPage')) entry.tipos = [...entry.tipos, 'FAQPage'];
        }
        if (entry.tipos.includes('FAQPage') && !entry.faq) {
            warnings.push(`${page.file}: FAQPage sin "Preguntas" (el campo con las preguntas y respuestas visibles): no se imprime.`);
            entry.tipos = entry.tipos.filter((t) => t !== 'FAQPage');
        }
        paginas.push(entry);
    }
    // Un mismo bloque de preguntas en varias páginas es contenido repetido: FAQPage va solo en una.
    const faqUse = {};
    for (const p of paginas.filter((x) => x.faq)) (faqUse[p.faq.ruta.join('.')] ??= []).push(p.spec);
    for (const [path, files] of Object.entries(faqUse)) {
        if (files.length > 1) warnings.push(`Las preguntas \`${path}\` dan FAQPage en ${files.join(', ')}: déjalo en una sola página.`);
    }

    // Títulos y ajustes de Yoast
    const templates = designTemplates(specs);
    const titles = {};
    const postTypes = [
        { name: 'post', hasArchive: false },
        { name: 'page', hasArchive: false },
        ...acf.postTypes.filter((pt) => pt.public),
    ];
    for (const pt of postTypes) {
        titles[`title-${pt.name}`] = titleFor[`single:${pt.name}`] ?? DEFAULT_SINGLE;
        if (pt.hasArchive) {
            titles[`title-ptarchive-${pt.name}`] = titleFor[`archivo:${pt.name}`] ?? DEFAULT_ARCHIVE;
            titles[`noindex-ptarchive-${pt.name}`] = false;
        }
    }
    const taxonomies = [
        { name: 'category', objectTypes: ['post'], public: true },
        { name: 'post_tag', objectTypes: ['post'], public: true },
        ...(woo ? [{ name: 'product_cat', objectTypes: ['product'], public: true }, { name: 'product_tag', objectTypes: ['product'], public: true }] : []),
        ...acf.taxonomies,
    ];
    const listed = [];
    const hidden = [];
    for (const tax of taxonomies) {
        const own = (templates.has(TAXONOMY_TEMPLATE[tax.name] ?? `taxonomy-${tax.name}.php`) || (tax.name === 'product_cat' && woo))
            && !(shared?.noindex ?? []).includes(tax.name);
        titles[`title-tax-${tax.name}`] = titleFor[`taxonomia:${tax.name}`] ?? DEFAULT_TERM;
        titles[`noindex-tax-${tax.name}`] = !own;
        titles[`display-metabox-tax-${tax.name}`] = own;
        (own ? listed : hidden).push(tax.name);
    }
    titles['disable-author'] = true;
    titles['disable-date'] = true;

    // Inventario aprobado
    const invFile = join(target, 'specs/seo/palabras-clave.md');
    const inventory = existsSync(invFile) ? parseInventory(read(invFile)) : [];
    const approved = inventory.filter((row) => row.state === 'aprobado');
    for (const row of approved) {
        if (!row.phrase) warnings.push(`palabras-clave.md: ${row.url} no tiene frase clave.`);
        if (row.title && row.title.replace(/%%[a-z_]+%%/g, 'xxxxxxxx').length > 65) warnings.push(`palabras-clave.md: el título de ${row.url} pasa de ~60 caracteres.`);
        if (row.description && row.description.length > 160) warnings.push(`palabras-clave.md: la descripción de ${row.url} pasa de ~155 caracteres.`);
        if (/\barchivos?\b/i.test(row.title)) warnings.push(`palabras-clave.md: el título de ${row.url} dice "archivo".`);
    }
    if (!existsSync(invFile)) warnings.push('Falta specs/seo/palabras-clave.md: investiga las palabras clave (references/palabras-clave.md).');

    const config = {
        version,
        negocio,
        paginas,
        yoast: { wpseo_titles: titles, wpseo: { enable_llms_txt: true } },
        inventario: approved.map((row) => ({ url: row.url, frase: row.phrase, titulo: row.title, descripcion: row.description })),
    };
    return {
        config,
        warnings,
        summary: {
            businessTypes: negocio?.tipos ?? [],
            businessFields: negocio?.campos ?? {},
            pages: paginas.map((p) => ({ spec: p.spec, donde: `${p.donde.tipo}${p.donde.valor ? `:${p.donde.valor}` : ''}`, tipos: p.tipos, entidad: p.entidad?.tipo ?? null, faq: Boolean(p.faq) })),
            taxonomies: { conListado: listed, noindex: hidden },
            inventory: { rows: inventory.length, approved: approved.length },
            woo,
        },
    };
}

// ---------- PHP ----------

const phpString = (value) => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// Arreglo PHP con sintaxis corta, legible y estable (el orden de las claves se conserva).
export function phpValue(value, indent = '') {
    const inner = `${indent}    `;
    if (value === null || value === undefined) return 'null';
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') return phpString(value);
    if (Array.isArray(value)) {
        if (!value.length) return '[]';
        if (value.every((v) => typeof v !== 'object' || v === null)) return `[${value.map((v) => phpValue(v)).join(', ')}]`;
        return `[\n${value.map((v) => `${inner}${phpValue(v, inner)},`).join('\n')}\n${indent}]`;
    }
    const entries = Object.entries(value);
    if (!entries.length) return '[]';
    return `[\n${entries.map(([k, v]) => `${inner}${phpString(k)} => ${phpValue(v, inner)},`).join('\n')}\n${indent}]`;
}

export const CONFIG_MARK = 'Generado por wp-seo (generate.mjs)';

export function configPhp(config) {
    return [
        '<?php',
        "defined('ABSPATH') || exit;",
        '',
        `// ${CONFIG_MARK}: no se edita a mano. Sale de specs/ (línea SEO de cada página y sección SEO de`,
        '// _shared.md), acf-json/ y specs/seo/palabras-clave.md (filas aprobadas). Cambia eso y vuelve a generar.',
        '',
        `return ${phpValue(config)};`,
        '',
    ].join('\n');
}

// Lee la sección "## SEO" sin specs (para status).
export const sharedSeoText = (sharedText) => chunk(sharedText, 'SEO');

// ---------- Convivencia con el tema ----------

// Archivos .php del tema (sin node_modules, vendor, dist ni tests).
export function themePhpFiles(target) {
    const out = [];
    const walk = (dir) => {
        for (const name of readdirSync(dir)) {
            const full = join(dir, name);
            if (statSync(full).isDirectory()) {
                if (!['node_modules', 'vendor', 'dist', 'tests', '.git', 'specs'].includes(name)) walk(full);
            } else if (name.endsWith('.php')) out.push(full);
        }
    };
    if (existsSync(target)) walk(target);
    return out;
}

// Funciones declaradas en un PHP (las envueltas en `if (!function_exists(...))` no cuentan: no chocan).
export function phpFunctions(text) {
    const names = [];
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    lines.forEach((line, i) => {
        const m = /^\s*function\s+([A-Za-z_]\w*)\s*\(/.exec(line);
        if (m && !/function_exists/.test(lines.slice(Math.max(0, i - 2), i).join('\n'))) names.push(m[1]);
    });
    return names;
}

// Funciones con el mismo nombre en dos archivos: PHP se detiene con "Cannot redeclare". { nombre: [archivos] }.
export function duplicateFunctions(files) {
    const seen = {};
    for (const { rel, content } of files) for (const name of phpFunctions(content)) (seen[name.toLowerCase()] ??= new Set()).add(rel);
    return Object.fromEntries(Object.entries(seen).filter(([, set]) => set.size > 1).map(([name, set]) => [name, [...set]]));
}

// Una capa de SEO propia del tema (hecha antes de wp-seo): archivos fuera de inc/seo/ que se enganchan al schema o a
// los metadatos del plugin. Con el motor instalado duplicarían nodos del grafo.
const SEO_HOOKS = /add_filter\(\s*['"](wpseo_schema_\w+|wpseo_metadesc|wpseo_title|wpseo_opengraph_desc|rank_math\/json_ld|rank_math\/frontend\/description)['"]/g;
export function ownSeoLayer(target) {
    const found = [];
    for (const file of themePhpFiles(target)) {
        const rel = relative(target, file).split(sep).join('/');
        if (rel.startsWith('inc/seo/')) continue;
        const hooks = [...new Set([...readFileSync(file, 'utf8').matchAll(SEO_HOOKS)].map((m) => m[1]))];
        if (hooks.length) found.push({ file: rel, hooks });
    }
    return found;
}

// Solo los archivos que el tema carga: functions.php, lo que se nombra en un require/include de otro archivo y las
// plantillas de la raíz. Un archivo viejo que ya no se carga no choca con nada.
export function loadedPhp(files) {
    const requires = files.flatMap((f) => [...f.content.matchAll(/(?:require|include)(?:_once)?\s*\(?[^;]*?['"]([^'"]+\.php)['"]/g)].map((m) => m[1].replace(/^\.?\//, '')));
    return files.filter((f) => f.rel === 'functions.php' || !f.rel.includes('/') || requires.some((r) => r.endsWith(f.rel) || f.rel.endsWith(r)));
}
