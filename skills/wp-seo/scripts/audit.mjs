#!/usr/bin/env node
// Auditoría SEO de un sitio WordPress (local o producción). Solo lectura: GET y HEAD (más un POST a xmlrpc.php que
// solo pide la lista de métodos), nunca envía formularios. Repite 2 veces lo que responde 502/503/504.
// Sin dependencias (Node 18+).
//
// Uso:
//   node audit.mjs <url> [--target <tema>] [--out <dir>] [--max 300] [--dominio-viejo ejemplo.com] [--concurrencia 4]
//
// Recorre el sitemap y revisa: estado HTTP, cadenas de redirección, enlaces internos rotos; título (largo,
// duplicados, textos por defecto como "Archivo"), meta descripción, un solo H1 que nombre el tema, canonical,
// robots, lang, Open Graph; imágenes (alt, medidas, peso); schema (JSON válido, tipos esperados según los specs,
// @id repetidos); URLs especiales de WordPress (buscador, autor, fecha, feeds, paginación, /wp-json/wp/v2/users,
// readme.html, xmlrpc.php); sitemap sin páginas noindex; robots.txt sin bloquear bots de IA; llms.txt; restos del
// reemplazo de dominio (correos @www. o @….local y el dominio viejo; las URLs .local del sitio local no cuentan).
//
// Con --target (la raíz del tema; por defecto la carpeta actual si es un tema) compara el schema con lo que piden
// los specs y el H1 con specs/seo/palabras-clave.md. Escribe el detalle en <out>/<fecha>.json y .md (por defecto
// specs/seo/auditoria/ del tema, o ./seo-auditoria/ si no hay tema).
//
// Sale con JSON en stdout (resumen y hallazgos). Códigos: 0 auditoría hecha (aunque haya errores en el sitio),
// 1 error de uso, 5 el sitio no responde.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fail } from './lib/common.mjs';
import { fetchChain, findSitemaps, parseHtml, parseRobots, pool, readSitemap, robotsAllowsRoot, schemaNodes, typesOf, USER_AGENT } from './lib/html.mjs';
import { buildConfig, inventoryPath, parseInventory } from './lib/seo-build.mjs';
import { labels, read } from './lib/specs.mjs';

let args;
let positionals;
try {
    ({ values: args, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            target: { type: 'string' },
            out: { type: 'string' },
            max: { type: 'string', default: '300' },
            'dominio-viejo': { type: 'string' },
            concurrencia: { type: 'string', default: '4' },
            'max-imagenes': { type: 'string', default: '150' },
            'max-enlaces': { type: 'string', default: '200' },
        },
    }));
} catch (e) {
    fail(1, e.message);
}
if (!positionals[0]) fail(1, 'Falta la URL del sitio: node audit.mjs <url>.');
let base;
try {
    base = new URL(positionals[0]);
} catch {
    fail(1, `URL inválida: ${positionals[0]}`);
}
const origin = base.origin;
const host = base.hostname.replace(/^www\./, '');
const max = Number(args.max) || 300;
const limit = Math.max(1, Number(args.concurrencia) || 4);
// Consejo para un 5xx que no se arregla al repetir (en Local WP suele ser PHP saturado por la auditoría misma).
const BUSY_HINT = ` Si el sitio carga bien en el navegador, el servidor estaba saturado: vuelve a auditar con --concurrencia ${Math.max(1, Math.floor(limit / 2))}.`;

// Tema (opcional): specs, configuración esperada e inventario.
const themeDir = args.target ? resolve(args.target) : existsSync(join(process.cwd(), 'style.css')) ? process.cwd() : null;
let expected = null;
let inventory = [];
let oldDomain = args['dominio-viejo'] ?? null;
if (themeDir) {
    expected = buildConfig(themeDir).config;
    if (existsSync(inventoryPath(themeDir))) inventory = parseInventory(read(inventoryPath(themeDir)));
    const migration = join(themeDir, 'specs/seo/migracion/_migracion.md');
    if (!oldDomain && existsSync(migration)) oldDomain = (labels(read(migration))['Dominio viejo'] ?? '').replace(/`/g, '').trim() || null;
}
if (oldDomain) oldDomain = oldDomain.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
if (oldDomain === host) oldDomain = null;

const findings = [];
const add = (level, area, message, urls = [], detail = undefined) => findings.push({ level, area, message, urls: [...new Set(urls)], ...(detail ? { detail } : {}) });
if (expected && !expected.paginas.length) {
    add('aviso', 'Datos estructurados', 'Los specs no tienen la línea SEO: el schema de cada página no se compara con lo esperado (solo las revisiones generales).');
}
const sameSite = (u) => {
    try {
        const url = new URL(u, origin);
        return url.hostname.replace(/^www\./, '') === host && /^https?:$/.test(url.protocol);
    } catch {
        return false;
    }
};
const normal = (u) => {
    const url = new URL(u, origin);
    url.hash = '';
    return url.href;
};

// ---------- Portada, robots.txt, sitemap ----------

const home = await fetchChain(origin + '/');
if (!home.status) fail(5, `El sitio no responde: ${origin} (${home.error}).`);

const robots = await fetchChain(new URL('/robots.txt', origin).href);
const robotsText = robots.status === 200 ? robots.body : '';
if (robots.status !== 200) add('aviso', 'Sitemap y robots', `robots.txt no responde 200 (${robots.status}).`);
const groups = parseRobots(robotsText);
const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'Google-Extended', 'Bingbot', 'Googlebot'];
const blocked = AI_BOTS.filter((bot) => !robotsAllowsRoot(groups, bot));
if (blocked.length) add('error', 'IA (GEO)', `robots.txt bloquea a: ${blocked.join(', ')}. Sin acceso, los buscadores con IA no pueden leer ni citar el sitio.`);
else add('ok', 'IA (GEO)', 'robots.txt no bloquea a los bots de buscadores ni de IA.');
if (robots.status === 200 && !/^\s*sitemap:/im.test(robotsText)) add('aviso', 'Sitemap y robots', 'robots.txt no declara el sitemap (línea "Sitemap:").');

const llms = await fetchChain(new URL('/llms.txt', origin).href);
if (llms.status === 200 && /text\/plain|text\/markdown/.test(llms.headers['content-type'] ?? '') && llms.body.trim()) add('ok', 'IA (GEO)', 'llms.txt existe.');
else add('aviso', 'IA (GEO)', 'Falta llms.txt (en Yoast: Ajustes › Funciones del sitio › Herramientas de IA, o desde Herramientas › SEO del tema).');

let sitemap = { urls: [], sitemaps: [], errors: [] };
for (const candidate of await findSitemaps(origin, robotsText)) {
    sitemap = await readSitemap(candidate, { max });
    if (sitemap.urls.length) break;
}
if (!sitemap.urls.length) {
    add('error', 'Sitemap y robots', 'No encontré un sitemap con URLs (robots.txt, /sitemap_index.xml, /wp-sitemap.xml, /sitemap.xml). Se audita solo la portada.');
    sitemap.urls = [home.url];
} else {
    add('ok', 'Sitemap y robots', `Sitemap con ${sitemap.urls.length} URLs (${sitemap.sitemaps.length} archivos).`);
}
const foreign = sitemap.urls.filter((u) => !sameSite(u));
if (foreign.length) add('error', 'Sitemap y robots', 'El sitemap lista URLs de otro dominio (resto de la migración).', foreign.slice(0, 20));
const pages = sitemap.urls.filter(sameSite).slice(0, max);

// ---------- Cada página ----------

const results = await pool(pages, limit, async (url) => {
    const res = await fetchChain(url);
    const html = /text\/html/.test(res.headers['content-type'] ?? '') ? parseHtml(res.body) : null;
    return { url, res, html };
});

const titles = {};
const descriptions = {};
const h1s = {};
const imageSrc = new Map();
const internal = new Set();
const emails = new Map();
const oldDomainHits = [];
const sitemapSet = new Set(pages.map(normal));
const EMAIL_LEFTOVER = /[A-Za-z0-9._%+-]+@(?:www\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|[A-Za-z0-9.-]+\.local)\b/g;

for (const { url, res, html } of results) {
    if (res.chain.length > 1) {
        add('error', 'Rastreo', `El sitemap lista una URL que redirige (${res.chain.map((c) => c.status).join(' → ')}): debe listar la final.`, [url], { final: res.url });
    }
    if (res.status !== 200) {
        const busy = res.attempts > 1 && res.status >= 500;
        add('error', 'Rastreo', busy ? `Responde ${res.status || res.error} tras ${res.attempts} intentos.${BUSY_HINT}` : `Responde ${res.status || res.error}.`, [url]);
        continue;
    }
    if (!html) continue;
    const robotsMeta = (html.meta.robots ?? '').toLowerCase();
    if (/noindex/.test(robotsMeta) || /noindex/i.test(res.headers['x-robots-tag'] ?? '')) add('error', 'Sitemap y robots', 'Está en el sitemap pero tiene noindex.', [url]);
    if (!html.lang) add('error', 'Títulos y metadatos', 'La página no declara el idioma (<html lang>).', [url]);

    // Título
    const title = html.title;
    if (!title) add('error', 'Títulos y metadatos', 'Sin <title>.', [url]);
    else {
        (titles[title] ??= []).push(url);
        if (/\b(archivos?|archives?)\b/i.test(title)) add('error', 'Títulos y metadatos', `Título por defecto del plugin: "${title}". Falta la plantilla de título de ese archivo o taxonomía.`, [url]);
        if (title.length > 65) add('aviso', 'Títulos y metadatos', 'Títulos de más de ~60 caracteres: Google los corta.', [url], { title, largo: title.length });
        if (title.length < 15) add('aviso', 'Títulos y metadatos', 'Títulos muy cortos (menos de 15 caracteres).', [url], { title });
    }
    if (html.titles > 1) add('error', 'Títulos y metadatos', `Hay ${html.titles} etiquetas <title>.`, [url]);

    // Descripción
    const description = html.meta.description ?? '';
    if (!description.trim()) add('aviso', 'Títulos y metadatos', 'Sin meta descripción.', [url]);
    else {
        (descriptions[description] ??= []).push(url);
        if (description.length > 165) add('aviso', 'Títulos y metadatos', 'Meta descripciones de más de ~155 caracteres: Google las corta.', [url], { largo: description.length });
        if (description.trim().length < 50) add('aviso', 'Títulos y metadatos', 'Meta descripciones muy cortas (menos de 50 caracteres): no alcanzan a decir qué tiene la página.', [url], { description });
    }

    // Canonical y Open Graph
    const canonical = html.links.canonical;
    if (!canonical) add('aviso', 'Títulos y metadatos', 'Sin canonical.', [url]);
    else if (normal(canonical) !== normal(url)) add('aviso', 'Títulos y metadatos', 'El canonical apunta a otra URL.', [url], { canonical });
    const og = ['og:title', 'og:description', 'og:image'].filter((key) => !html.meta[key]);
    if (og.length) add('aviso', 'Títulos y metadatos', `Vista previa al compartir incompleta: falta ${og.join(', ')}.`, [url]);

    // H1
    if (html.h1.length !== 1) add('error', 'Encabezados', `La página tiene ${html.h1.length} H1 (debe tener uno).`, [url], { h1: html.h1 });
    else {
        const h1 = html.h1[0];
        (h1s[h1] ??= []).push(url);
        const row = inventory.find((r) => r.h1 && normal(new URL(r.url, origin).href) === normal(url));
        // Raíces de 5 letras: "Psicología" y "Psicólogos" cuentan como la misma palabra.
        const words = (text) => new Set(text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^a-z0-9]+/).filter((w) => w.length >= 4).map((w) => w.slice(0, 5)));
        // El tema es el título sin la marca, esté al inicio o al final ("Marca — Psiquiatría" o "Psiquiatría - Marca").
        const brand = (html.meta['og:site_name'] ?? '').trim().toLowerCase();
        const parts = title.split(/\s[-–—|·:]\s/).map((p) => p.trim()).filter(Boolean);
        const topic = (parts.length > 1 && brand ? parts.filter((p) => p.toLowerCase() !== brand) : parts.slice(0, parts.length > 1 ? -1 : 1)).join(' ') || title;
        if (row && !h1.toLowerCase().includes(row.h1.toLowerCase())) add('aviso', 'Encabezados', 'El H1 no es el que pide el inventario (palabras-clave.md).', [url], { h1, esperado: row.h1 });
        else if (!row && topic && ![...words(h1)].some((w) => words(topic).has(w))) add('aviso', 'Encabezados', 'H1 que no comparte palabras con el título: revisa que nombre el tema de la página (references/h1.md).', [url], { h1, titulo: topic });
    }

    // Imágenes
    for (const img of html.images) {
        if (!img.src || img.src.startsWith('data:')) continue;
        const src = new URL(img.src, url).href;
        if (img.alt === null) add('aviso', 'Imágenes', 'Imagen sin atributo alt.', [url], { src });
        if (!img.width || !img.height) add('aviso', 'Imágenes', 'Imagen sin width/height (mueve la página al cargar).', [url], { src });
        if (!imageSrc.has(src)) imageSrc.set(src, url);
    }

    // Enlaces internos
    for (const href of html.anchors) {
        if (/^(mailto|tel|javascript|#)/i.test(href) || !sameSite(new URL(href, url).href)) continue;
        const target = normal(new URL(href, url).href);
        if (!/\/wp-admin\/|\/wp-login\.php/.test(target)) internal.add(target);
    }

    // Schema
    const { nodes, errors } = schemaNodes(html.jsonld);
    if (errors.length) add('error', 'Datos estructurados', `JSON-LD inválido: ${errors[0]}`, [url]);
    if (!html.jsonld.length) add('aviso', 'Datos estructurados', 'La página no tiene datos estructurados.', [url]);
    const ids = {};
    for (const node of nodes) if (node['@id']) ids[node['@id']] = (ids[node['@id']] ?? 0) + 1;
    const repeated = Object.entries(ids).filter(([, n]) => n > 1).map(([id]) => id);
    if (repeated.length) add('error', 'Datos estructurados', `@id repetido en la página: ${repeated.join(', ')}.`, [url]);
    if (nodes.length && !nodes.some((n) => typesOf(n).some((t) => /WebPage$|^(ProfilePage|CollectionPage|FAQPage|AboutPage|ContactPage|SearchResultsPage)$/.test(t)))) add('aviso', 'Datos estructurados', 'El schema no tiene un nodo WebPage.', [url]);
    if (nodes.some((n) => typesOf(n).includes('Physician') && (n.jobTitle || n.worksFor))) add('error', 'Datos estructurados', 'Una persona marcada como Physician: en schema.org Physician es un consultorio; para un profesional usa Person.', [url]);
    checkExpectedSchema(url, html, nodes);

    // Restos de dominio
    for (const m of res.body.matchAll(EMAIL_LEFTOVER)) {
        if (!emails.has(m[0])) emails.set(m[0], new Set());
        emails.get(m[0]).add(url);
    }
    if (oldDomain && new RegExp(`(?:https?:)?//(?:www\\.)?${oldDomain.replace(/\./g, '\\.')}\\b|@(?:www\\.)?${oldDomain.replace(/\./g, '\\.')}\\b`, 'i').test(res.body)) oldDomainHits.push(url);
}

// Esquema esperado según los specs (si hay tema): tipos del negocio en #organization, tipo de página y entidad.
function bodyMatches(classes, donde) {
    const v = donde.valor;
    switch (donde.tipo) {
        case 'portada': return classes.includes('home') && !classes.includes('blog');
        case 'blog': return classes.includes('blog');
        case 'single': return classes.includes(`single-${v}`) || (v === 'page' && classes.includes('page'));
        case 'archivo': return classes.includes(`post-type-archive-${v}`);
        case 'taxonomia': return v === 'category' ? classes.includes('category') : v === 'post_tag' ? classes.includes('tag') : classes.includes(`tax-${v}`);
        case 'plantilla': return classes.includes(`page-template-${v.replace(/[./]/g, '-')}`) || classes.includes(`page-template-${v.replace(/\.php$/, '').replace(/[./]/g, '-')}`);
        default: return false;
    }
}

function checkExpectedSchema(url, html, nodes) {
    const all = nodes.flatMap(typesOf);
    if (!expected) return;
    const types = expected.negocio?.tipos ?? [];
    if (types.length) {
        const org = nodes.find((n) => String(n['@id'] ?? '').endsWith('#organization')) ?? nodes.find((n) => typesOf(n).includes('Organization'));
        const missing = types.filter((t) => !typesOf(org).includes(t));
        if (!org) add('error', 'Datos estructurados', 'Falta el nodo del negocio (#organization): revisa en Yoast › Ajustes › Representación del sitio que sea una organización.', [url]);
        else if (missing.length) add('error', 'Datos estructurados', `El negocio no tiene el tipo ${missing.join(', ')} (motor de wp-seo sin instalar o sin generar).`, [url]);
        else if (org && !org.address && expected.negocio?.campos?.streetAddress) add('aviso', 'Datos estructurados', 'El negocio no tiene dirección: llena el campo en las opciones del sitio.', [url]);
    }
    const page = expected.paginas.find((p) => bodyMatches(html.bodyClass, p.donde));
    if (!page) return;
    const webpage = pageNode(nodes, url, html.links.canonical);
    const pageTypes = page.tipos.filter((t) => t !== 'FAQPage');
    const missingPage = pageTypes.filter((t) => !typesOf(webpage).includes(t));
    if (missingPage.length) add('error', 'Datos estructurados', `El WebPage no tiene el tipo ${missingPage.join(', ')} que pide ${page.spec}.`, [url]);
    if (page.entidad && !all.includes(page.entidad.tipo)) add('error', 'Datos estructurados', `Falta la entidad ${page.entidad.tipo} que pide ${page.spec}.`, [url]);
    if (page.faq && !all.includes('FAQPage') && !all.includes('Question')) add('aviso', 'Datos estructurados', `${page.spec} tiene preguntas en el spec pero la página no imprime FAQPage (¿el campo está vacío?).`, [url]);
}

// El nodo que describe la página: el de tipo *Page cuyo @id es la URL (o su canonical); si no, el que dice WebPage;
// si no, el primero *Page. En un archivo de tipo de contenido Yoast imprime "@type": "CollectionPage" solo.
function pageNode(nodes, url, canonical) {
    const pages = nodes.filter((n) => typesOf(n).some((t) => /Page$/.test(t)));
    const own = new Set([url, canonical].filter(Boolean).map(normal));
    return pages.find((n) => own.has(normal(String(n['@id'] ?? '').replace(/#.*$/, '')))) ?? pages.find((n) => typesOf(n).includes('WebPage')) ?? pages[0];
}

// Duplicados
for (const [title, urls] of Object.entries(titles)) if (urls.length > 1) add('error', 'Títulos y metadatos', `Título repetido en ${urls.length} páginas: "${title}".`, urls);
for (const [desc, urls] of Object.entries(descriptions)) if (urls.length > 1) add('aviso', 'Títulos y metadatos', `Meta descripción repetida en ${urls.length} páginas: "${desc.slice(0, 80)}…".`, urls);
for (const [h1, urls] of Object.entries(h1s)) if (urls.length > 1) add('aviso', 'Encabezados', `H1 repetido en ${urls.length} páginas: "${h1}".`, urls);

// Enlaces internos que no están en el sitemap: se revisan (con tope).
const toCheck = [...internal].filter((u) => !sitemapSet.has(u)).slice(0, Number(args['max-enlaces']) || 200);
const linkResults = await pool(toCheck, limit, async (u) => ({ u, r: await fetchChain(u, { method: 'GET', body: false }) }));
// Un 5xx o una conexión que falla no es un enlace roto: es el servidor (se avisa aparte). Un bucle de redirecciones sí.
const serverDown = ({ r }) => r.status >= 500 || (r.status === 0 && r.error !== 'demasiadas redirecciones');
const broken = linkResults.filter((l) => (l.r.status >= 400 || l.r.status === 0) && !serverDown(l));
if (broken.length) add('error', 'Rastreo', `${broken.length} enlaces internos rotos.`, broken.map(({ u }) => u));
const unanswered = linkResults.filter(serverDown);
if (unanswered.length) add('aviso', 'Rastreo', `${unanswered.length} enlaces internos no respondieron (${[...new Set(unanswered.map(({ r }) => r.status || r.error))].join(', ')}), ni al repetirlos.${BUSY_HINT}`, unanswered.map(({ u }) => u));
const redirected = linkResults.filter(({ r }) => r.chain.length > 1 && r.status === 200);
if (redirected.length) add('aviso', 'Rastreo', `${redirected.length} enlaces internos pasan por una redirección (enlaza a la URL final).`, redirected.map(({ u }) => u));

// Peso de imágenes (HEAD, con tope)
const imgs = [...imageSrc.entries()].filter(([src]) => sameSite(src)).slice(0, Number(args['max-imagenes']) || 150);
const sizes = await pool(imgs, limit, async ([src, page]) => {
    const r = await fetchChain(src, { method: 'HEAD' });
    return { src, page, status: r.status, bytes: Number(r.headers['content-length'] ?? 0) };
});
for (const s of sizes) {
    if (s.status >= 400) add('error', 'Imágenes', `Imagen que no carga (${s.status}).`, [s.page], { src: s.src });
    else if (s.bytes > 1024 * 1024) add('error', 'Imágenes', `Imagen de ${(s.bytes / 1024 / 1024).toFixed(1)} MB.`, [s.page], { src: s.src });
    else if (s.bytes > 300 * 1024) add('aviso', 'Imágenes', `Imagen de ${Math.round(s.bytes / 1024)} KB (conviene < 300 KB).`, [s.page], { src: s.src });
}

// Restos de dominio
if (emails.size) {
    const htmlPages = results.filter((r) => r.html).length;
    for (const [email, urls] of emails) {
        const where = urls.size >= htmlPages && htmlPages > 1 ? `en todas las páginas (${urls.size})` : `en ${urls.size} página${urls.size === 1 ? '' : 's'}`;
        add('error', 'Restos de dominio', `Correo con un dominio que no existe, ${where}: ${email}. Lo deja el reemplazo de dominio al copiar la base de un sitio a otro (producción ↔ local); corrígelo en el campo de origen (opciones, contenido) o volverá a publicarse.`, [...urls]);
    }
} else add('ok', 'Restos de dominio', 'Sin correos con @www. ni @….local.');
if (oldDomain) {
    if (oldDomainHits.length) add('error', 'Restos de dominio', `El dominio viejo (${oldDomain}) aparece en ${oldDomainHits.length} páginas.`, oldDomainHits);
    else add('ok', 'Restos de dominio', `Sin rastros del dominio viejo (${oldDomain}).`);
}

// ---------- URLs especiales de WordPress ----------

// ¿XML-RPC está activo? Un GET siempre da 405 aunque esté desactivado, así que se le pide la lista de métodos
// (system.listMethods: no inicia sesión ni cambia nada). Activo solo si responde una lista; un fault (-32601 cuando
// un plugin lo desactiva), 403, 404 o cualquier otra cosa cuenta como desactivado.
async function xmlrpcCheck(url) {
    try {
        const res = await fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: { 'user-agent': USER_AGENT, 'content-type': 'text/xml' },
            body: '<?xml version="1.0"?><methodCall><methodName>system.listMethods</methodName><params></params></methodCall>',
            signal: AbortSignal.timeout(20000),
        });
        const body = await res.text().catch(() => '');
        const fault = /<fault>[\s\S]*?<name>faultCode<\/name>\s*<value>\s*<int>(-?\d+)<\/int>/i.exec(body);
        if (res.status === 200 && /<methodResponse/i.test(body) && !/<fault>/i.test(body)) return { on: true, url };
        return { on: false, url, why: fault ? `responde el error ${fault[1]}` : `responde ${res.status}` };
    } catch (e) {
        return { on: false, url, why: e.cause?.code ?? e.message };
    }
}

const special = async (path) => fetchChain(new URL(path, origin).href);
const search = await special('/?s=seo-auditoria');
if (search.status === 200) {
    const meta = parseHtml(search.body).meta.robots ?? '';
    add(/noindex/i.test(meta) ? 'ok' : 'aviso', 'URLs de WordPress', /noindex/i.test(meta) ? 'El buscador interno sale con noindex.' : 'El buscador interno se puede indexar (debería tener noindex).', [search.url]);
}
const author = await special('/?author=1');
if (author.status === 200 && /\bauthor\b/.test(parseHtml(author.body).bodyClass.join(' '))) {
    add('error', 'URLs de WordPress', 'El archivo de autor está activo: muestra el usuario del administrador (desactívalo en Yoast o con el endurecimiento del tema).', [author.url]);
} else if (/\/author\//.test(author.url)) add('error', 'URLs de WordPress', `/?author=1 redirige a ${author.url}: revela el usuario.`, [author.url]);
else add('ok', 'URLs de WordPress', 'El archivo de autor no está disponible.');
const year = new Date().getFullYear();
const date = await special(`/${year}/`);
if (date.status === 200 && parseHtml(date.body).bodyClass.includes('date')) add('aviso', 'URLs de WordPress', 'Los archivos por fecha están activos (desactívalos en Yoast).', [date.url]);
const users = await special('/wp-json/wp/v2/users');
let usersList = null;
try {
    usersList = users.status === 200 ? JSON.parse(users.body) : null;
} catch {
    usersList = null;
}
if (Array.isArray(usersList) && usersList.length) add('error', 'Seguridad', `/wp-json/wp/v2/users muestra ${usersList.length} usuarios (${usersList.map((u) => u.slug).filter(Boolean).slice(0, 3).join(', ')}) a quien no inició sesión.`, [users.url]);
else add('ok', 'Seguridad', '/wp-json/wp/v2/users no lista usuarios sin sesión.');
const readme = await special('/readme.html');
if (readme.status === 200) add('aviso', 'Seguridad', 'readme.html está publicado (muestra que es WordPress y su versión): bórralo en el servidor.', [readme.url]);
const xmlrpc = await xmlrpcCheck(new URL('/xmlrpc.php', origin).href);
if (xmlrpc.on) add('aviso', 'Seguridad', 'xmlrpc.php responde. Si nadie lo usa (Jetpack, app móvil), desactívalo o bloquéalo en el servidor.', [xmlrpc.url]);
else add('ok', 'Seguridad', `xmlrpc.php no está disponible (${xmlrpc.why}).`);
const feed = await special('/feed/');
add(feed.status === 200 ? 'ok' : 'aviso', 'URLs de WordPress', `El feed responde ${feed.status}.`, [feed.url]);

// Archivos de taxonomía (categorías, etiquetas, las propias): no siempre están en el sitemap ni enlazados, así que se
// toma un término de cada una por la API pública (GET) y se revisa su título y si se indexa como pide la config.
const taxonomies = await special('/wp-json/wp/v2/taxonomies');
let taxList = {};
try {
    taxList = taxonomies.status === 200 ? JSON.parse(taxonomies.body) : {};
} catch {
    taxList = {};
}
for (const [name, tax] of Object.entries(taxList ?? {})) {
    if (!tax?.rest_base || ['nav_menu', 'wp_pattern_category', 'post_format'].includes(name)) continue;
    const terms = await special(`/wp-json/${tax.rest_namespace ?? 'wp/v2'}/${tax.rest_base}?per_page=1&hide_empty=true&_fields=link`);
    let link = null;
    try {
        link = JSON.parse(terms.body)?.[0]?.link ?? null;
    } catch { /* sin términos */ }
    if (!link || !sameSite(link)) continue;
    const page = await fetchChain(link);
    if (page.status !== 200) continue; // sin página propia (publicly_queryable false) o redirigida: nada que indexar
    const p = parseHtml(page.body);
    // Una taxonomía no pública (publicly_queryable false) da un enlace ?taxonomy=…&term=… que muestra otra página
    // (la portada): solo cuenta si WordPress la pinta como archivo de esa taxonomía.
    const archiveClass = name === 'category' ? 'category' : name === 'post_tag' ? 'tag' : `tax-${name}`;
    if (!p.bodyClass.includes(archiveClass)) continue;
    const noindex = /noindex/i.test(p.meta.robots ?? '') || /noindex/i.test(page.headers['x-robots-tag'] ?? '');
    const want = expected?.yoast?.wpseo_titles?.[`noindex-tax-${name}`];
    if (/\b(archivos?|archives?)\b/i.test(p.title)) add(noindex ? 'aviso' : 'error', 'Títulos y metadatos', `Título por defecto del plugin en la taxonomía ${name}${noindex ? ' (tiene noindex, pero se ve al compartir el enlace)' : ''}: "${p.title}".`, [page.url]);
    if (want === true && !noindex) add('error', 'URLs de WordPress', `La taxonomía ${name} no tiene listado propio en el diseño y se puede indexar (debería tener noindex).`, [page.url]);
    else if (want === false && noindex) add('aviso', 'URLs de WordPress', `La taxonomía ${name} tiene listado propio en el diseño pero sale con noindex.`, [page.url]);
    else add('ok', 'URLs de WordPress', `Taxonomía ${name}: ${noindex ? 'noindex' : 'indexable'}${want === undefined ? '' : ', como pide la config'}.`, [page.url]);
}

// Paginación: la primera página que anuncia rel="next".
const paged = results.find(({ html }) => html?.links.next);
if (paged) {
    const next = await fetchChain(new URL(paged.html.links.next, paged.url).href);
    const p = next.status === 200 ? parseHtml(next.body) : null;
    if (!p) add('error', 'URLs de WordPress', `La página 2 responde ${next.status}.`, [next.url]);
    else {
        if (/noindex/i.test(p.meta.robots ?? '')) add('aviso', 'URLs de WordPress', 'La página 2 de un listado tiene noindex (Google recomienda dejarla indexable con canonical propio).', [next.url]);
        if (p.links.canonical && normal(p.links.canonical) !== normal(next.url)) add('aviso', 'URLs de WordPress', 'La página 2 de un listado tiene el canonical de la primera.', [next.url]);
        if (p.title && p.title === paged.html.title) add('aviso', 'Títulos y metadatos', 'La página 2 tiene el mismo título que la primera (agrega %%page%% a la plantilla).', [next.url]);
    }
}

// Variantes del dominio (solo en producción con https)
if (base.protocol === 'https:') {
    const variants = [`http://${base.host}/`, `https://${base.hostname.startsWith('www.') ? base.hostname.slice(4) : `www.${base.hostname}`}/`];
    for (const v of variants) {
        const r = await fetchChain(v, { body: false });
        if (!r.status) continue;
        if (normal(r.url) !== normal(home.url)) add('error', 'Rastreo', `${v} no lleva a ${home.url}.`, [v], { final: r.url });
        else if (r.chain.length > 2) add('aviso', 'Rastreo', `${v} llega con ${r.chain.length - 1} redirecciones (lo ideal es una).`, [v]);
        else if (r.chain[0]?.status !== 301 && r.chain[0]?.status !== 308) add('aviso', 'Rastreo', `${v} redirige con ${r.chain[0]?.status} (debe ser 301).`, [v]);
    }
}

// ---------- Salida ----------

// Un mismo hallazgo en varias páginas va una vez, con todas sus URLs y algunos ejemplos.
const merged = new Map();
for (const f of findings) {
    const key = `${f.level}|${f.area}|${f.message}`;
    const prev = merged.get(key);
    if (!prev) merged.set(key, { ...f, urls: [...f.urls], ...(f.detail ? { ejemplos: [f.detail] } : {}) });
    else {
        prev.urls = [...new Set([...prev.urls, ...f.urls])];
        if (f.detail && (prev.ejemplos ??= []).length < 5) prev.ejemplos.push(f.detail);
    }
}
findings.length = 0;
findings.push(...[...merged.values()].map(({ detail, ...f }) => f));
const order = { error: 0, aviso: 1, ok: 2 };
findings.sort((a, b) => order[a.level] - order[b.level] || a.area.localeCompare(b.area));
const summary = {
    sitio: origin,
    fecha: new Date().toLocaleDateString('sv'),
    paginas: pages.length,
    errores: findings.filter((f) => f.level === 'error').length,
    avisos: findings.filter((f) => f.level === 'aviso').length,
    ok: findings.filter((f) => f.level === 'ok').length,
    conSpecs: Boolean(expected),
};
const outDir = args.out ? resolve(args.out) : themeDir ? join(themeDir, 'specs/seo/auditoria') : resolve('seo-auditoria');
mkdirSync(outDir, { recursive: true });
const stamp = `${summary.fecha}-${base.hostname.replace(/[^a-z0-9.-]/gi, '')}`;
const icon = { error: '❌', aviso: '⚠️', ok: '✅' };
const md = [
    `# Auditoría SEO: ${origin}`,
    '',
    `${summary.fecha} · ${summary.paginas} páginas · ❌ ${summary.errores} · ⚠️ ${summary.avisos} · ✅ ${summary.ok}`,
    '',
    ...Object.entries(findings.reduce((acc, f) => ((acc[f.area] ??= []).push(f), acc), {})).flatMap(([area, items]) => [
        `## ${area}`,
        '',
        ...items.flatMap((f) => [
            `- ${icon[f.level]} ${f.message}${f.urls.length ? ` (${f.urls.slice(0, 5).join(', ')}${f.urls.length > 5 ? `, y ${f.urls.length - 5} más` : ''})` : ''}`,
            ...(f.ejemplos ?? []).slice(0, 3).map((e) => `  - ${Object.values(e).flat().join(' · ')}`),
        ]),
        '',
    ]),
].join('\n');
writeFileSync(join(outDir, `${stamp}.json`), JSON.stringify({ summary, findings, pages: results.map(({ url, res, html }) => ({ url, status: res.status, title: html?.title ?? null, description: html?.meta.description ?? null, h1: html?.h1 ?? [], bodyClass: html?.bodyClass ?? [] })) }, null, 2));
writeFileSync(join(outDir, `${stamp}.md`), md);
console.log(JSON.stringify({ ok: true, summary, files: [join(outDir, `${stamp}.json`), join(outDir, `${stamp}.md`)], findings: findings.map((f) => ({ ...f, urls: f.urls.slice(0, 5), more: Math.max(0, f.urls.length - 5) })) }, null, 2));
