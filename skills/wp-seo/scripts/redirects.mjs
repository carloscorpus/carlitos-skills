#!/usr/bin/env node
// Migración sin perder posicionamiento: guardar las URLs del sitio viejo, proponer el mapeo viejo → nuevo,
// exportarlo para el plugin Redirection y verificarlo después del cambio. Solo GET contra los sitios. Sin dependencias.
//
// Uso (desde la raíz del tema; todo queda en specs/seo/migracion/):
//   node redirects.mjs --capturar <url-del-sitio-viejo> [--gsc paginas.csv] [--csv404 404.csv] [--archive] [--max 3000]
//   node redirects.mjs --mapear --nuevo <url-del-sitio-nuevo>
//   node redirects.mjs --exportar
//   node redirects.mjs --verificar <url-donde-pedir-las-viejas>
//
// --capturar: ANTES del cambio. Lee los sitemaps del sitio viejo (o lo recorre si no tiene) y suma, si se dan, el
//   export de páginas de Search Console (--gsc), el registro de 404 (--csv404) y archive.org (--archive, pide al
//   servicio público de Wayback solo las URLs de ese dominio). Guarda urls-viejas.json y sitemaps/. Crea
//   _migracion.md (caso, dominios) si no existe.
// --mapear: propone la URL nueva de cada vieja (misma ruta, mismo slug o la más parecida) en mapeo.md. Lo que el
//   usuario ya decidió en mapeo.md (URL nueva, Estado) se conserva.
// --exportar: las filas `aprobado` de mapeo.md → redirection.json (importar en Herramientas › Redirection ›
//   Importar/Exportar): 301, "ignorar y pasar parámetros" (flag_query: pass), sin regex. Y pendientes-cuenta.md.
// --verificar: cada redirección aprobada sin y con ?utm_source=… y ?fbclid=…: un salto 301, destino 200, misma
//   página y los parámetros pasan. Revisa también restos del reemplazo de dominio en los destinos.
//
// Sale con JSON en stdout. Códigos: 0 hecho (la verificación puede traer fallas en `fallas`), 1 error de uso,
// 4 --verificar con fallas, 5 el sitio no responde.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fail } from './lib/common.mjs';
import { fetchChain, findSitemaps, parseHtml, pool, readSitemap, USER_AGENT } from './lib/html.mjs';
import { labels, parseTable, read, unwrap } from './lib/specs.mjs';

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            target: { type: 'string', default: process.cwd() },
            capturar: { type: 'string' },
            gsc: { type: 'string' },
            csv404: { type: 'string' },
            archive: { type: 'boolean', default: false },
            max: { type: 'string', default: '3000' },
            mapear: { type: 'boolean', default: false },
            nuevo: { type: 'string' },
            exportar: { type: 'boolean', default: false },
            verificar: { type: 'string' },
            concurrencia: { type: 'string', default: '4' },
        },
    }));
} catch (e) {
    fail(1, e.message);
}

const target = resolve(args.target);
const dir = join(target, 'specs/seo/migracion');
const modes = [args.capturar && 'capturar', args.mapear && 'mapear', args.exportar && 'exportar', args.verificar && 'verificar'].filter(Boolean);
if (modes.length !== 1) fail(1, 'Elige un modo: --capturar <url>, --mapear --nuevo <url>, --exportar o --verificar <url>.');
if (!existsSync(join(target, 'style.css'))) fail(1, 'Ejecuta desde la raíz del tema (o pasa --target): los archivos van en specs/seo/migracion/.');
const limit = Math.max(1, Number(args.concurrencia) || 4);

// Rutas de páginas: sin archivos de recursos, sin la parte de búsqueda, en minúsculas para comparar.
const ASSET = /\.(?:jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|pdf|zip|mp4|webm|mp3|woff2?|ttf|eot)$/i;
function pathOf(url) {
    try {
        const u = new URL(url, 'https://x.invalid');
        return decodeURI(u.pathname).replace(/\/{2,}/g, '/') || '/';
    } catch {
        return null;
    }
}
const key = (path) => path.toLowerCase().replace(/\.(html?|php|aspx?)$/, '').replace(/\/+$/, '') || '/';

// Primera columna con una URL o ruta de un CSV (Search Console, registro de 404).
function csvUrls(file) {
    if (!existsSync(file)) fail(1, `No existe ${file}.`);
    const out = [];
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        const cell = line.split(/[,;\t]/).map((c) => c.replace(/^"|"$/g, '').trim()).find((c) => /^(https?:\/\/|\/)/.test(c));
        if (cell) out.push(cell);
    }
    return out;
}

const migrationFile = join(dir, '_migracion.md');
const MIGRATION_TEMPLATE = (oldUrl) => `# Migración

Qué tipo de cambio es. La skill lo pregunta una vez y lo deja aquí.

- **Caso:** pendiente (solo hosting | otra plataforma, mismo dominio | dominio nuevo)
- **Dominio viejo:** \`${new URL(oldUrl).hostname}\`
- **Dominio nuevo:** pendiente (el dominio de producción del sitio nuevo; el mismo si no cambia)
- **Fecha del cambio:** pendiente
- **URLs guardadas antes del cambio:** sí

Solo hosting: mismas URLs, no hace falta redirigir nada (igual conviene --capturar y --verificar).
`;

// ---------- capturar ----------

if (args.capturar) {
    let base;
    try {
        base = new URL(args.capturar);
    } catch {
        fail(1, `URL inválida: ${args.capturar}`);
    }
    const max = Number(args.max) || 3000;
    const home = await fetchChain(base.origin + '/');
    if (!home.status) fail(5, `El sitio viejo no responde: ${base.origin} (${home.error}).`);
    const found = new Map();
    const addUrl = (url, source) => {
        const path = pathOf(url);
        if (!path || ASSET.test(path)) return;
        const k = key(path);
        const entry = found.get(k) ?? { ruta: path, url: new URL(path, base.origin).href, fuentes: [] };
        if (!entry.fuentes.includes(source)) entry.fuentes.push(source);
        found.set(k, entry);
    };

    const robots = await fetchChain(new URL('/robots.txt', base.origin).href);
    const sitemaps = [];
    for (const candidate of await findSitemaps(base.origin, robots.status === 200 ? robots.body : '')) {
        const sm = await readSitemap(candidate, { max });
        sm.urls.forEach((u) => addUrl(u, 'sitemap'));
        sitemaps.push(...sm.sitemaps);
        if (sm.urls.length) break;
    }
    // Sin sitemap: recorrido acotado de enlaces internos.
    if (!found.size) {
        const queue = [home.url];
        const seen = new Set();
        while (queue.length && seen.size < Math.min(max, 500)) {
            const url = queue.shift();
            if (seen.has(url)) continue;
            seen.add(url);
            const res = await fetchChain(url);
            if (res.status !== 200 || !/text\/html/.test(res.headers['content-type'] ?? '')) continue;
            addUrl(url, 'recorrido');
            for (const href of parseHtml(res.body).anchors) {
                try {
                    const next = new URL(href, url);
                    next.hash = '';
                    next.search = '';
                    if (next.hostname === base.hostname && !ASSET.test(next.pathname) && !seen.has(next.href)) queue.push(next.href);
                } catch { /* enlace inválido */ }
            }
        }
    }
    if (args.gsc) csvUrls(args.gsc).forEach((u) => addUrl(u, 'search-console'));
    if (args.csv404) csvUrls(args.csv404).forEach((u) => addUrl(u, '404'));
    const warnings = [];
    if (args.archive) {
        const cdx = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(`${base.hostname}/*`)}&output=json&fl=original&filter=statuscode:200&collapse=urlkey&limit=${max}`;
        try {
            const res = await fetch(cdx, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(60000) });
            const rows = await res.json();
            rows.slice(1).forEach(([original]) => addUrl(original, 'archive.org'));
        } catch (e) {
            warnings.push(`archive.org no respondió (${e.message}).`);
        }
    }

    mkdirSync(join(dir, 'sitemaps'), { recursive: true });
    for (const [i, sm] of sitemaps.entries()) {
        const res = await fetchChain(sm);
        if (res.status === 200) writeFileSync(join(dir, 'sitemaps', `${String(i + 1).padStart(2, '0')}-${(pathOf(sm) ?? 'sitemap').replace(/[^\w.-]+/g, '_').replace(/^_+/, '')}`), res.body);
    }
    const urls = [...found.values()].sort((a, b) => a.ruta.localeCompare(b.ruta));
    writeFileSync(join(dir, 'urls-viejas.json'), JSON.stringify({ sitio: base.origin, fecha: new Date().toLocaleDateString('sv'), total: urls.length, sitemaps, urls }, null, 2));
    if (!existsSync(migrationFile)) writeFileSync(migrationFile, MIGRATION_TEMPLATE(base.href));
    if (!urls.length) warnings.push('No encontré URLs: pide al usuario el export de páginas de Search Console (--gsc).');
    console.log(JSON.stringify({ ok: true, modo: 'capturar', sitio: base.origin, total: urls.length, porFuente: Object.fromEntries(['sitemap', 'recorrido', 'search-console', '404', 'archive.org'].map((s) => [s, urls.filter((u) => u.fuentes.includes(s)).length])), sitemaps, archivos: ['specs/seo/migracion/urls-viejas.json', 'specs/seo/migracion/sitemaps/', 'specs/seo/migracion/_migracion.md'], warnings }, null, 2));
    process.exitCode = 0;
}

// ---------- mapeo.md ----------

const mapFile = join(dir, 'mapeo.md');
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'para', 'con', 'por', 'a', 'un', 'una', 'the', 'and', 'of', 'html', 'php', 'index']);
const tokens = (path) => new Set(path.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^a-z0-9]+/).filter((t) => t && !STOP.has(t) && !/^\d{1,2}$/.test(t)));

function readMap() {
    if (!existsSync(mapFile)) return [];
    return parseTable(read(mapFile)).map((cells) => ({
        vieja: unwrap(cells[0] ?? ''),
        nueva: ['', '—', '-'].includes(unwrap(cells[1] ?? '')) ? '' : unwrap(cells[1] ?? ''),
        coincidencia: unwrap(cells[2] ?? ''),
        estado: unwrap(cells[3] ?? '').toLowerCase(),
    })).filter((row) => row.vieja);
}

function writeMap(rows, caso) {
    const cell = (v) => (v ? `\`${v}\`` : '—');
    writeFileSync(mapFile, [
        '# Mapeo de redirecciones',
        '',
        `- **Caso:** ${caso}`,
        '',
        'Revisa cada fila: cambia la URL nueva si hace falta y pon el Estado en `aprobado` (se importa) o `descartado` (no se',
        'redirige). Coincidencia: `igual` (misma ruta, no necesita redirección), `slug` (mismo final de la URL), `parecida`',
        '(palabras en común) o `sin par` (elige la página más cercana o la de su sección; la portada solo si de verdad no hay otra,',
        'y una página sin equivalente puede quedar en 404: Estado `descartado`).',
        'Al volver a correr --mapear se conservan tus cambios.',
        '',
        '| URL vieja | URL nueva | Coincidencia | Estado |',
        '|---|---|---|---|',
        ...rows.map((r) => `| ${cell(r.vieja)} | ${cell(r.nueva)} | ${r.coincidencia} | ${r.estado} |`),
        '',
    ].join('\n'));
}

if (args.mapear) {
    if (!args.nuevo) fail(1, 'Falta --nuevo <url del sitio nuevo> (local o producción).');
    const oldFile = join(dir, 'urls-viejas.json');
    if (!existsSync(oldFile)) fail(1, 'Falta specs/seo/migracion/urls-viejas.json: corre --capturar antes del cambio (o con las fuentes parciales).');
    const old = JSON.parse(readFileSync(oldFile, 'utf8'));
    let base;
    try {
        base = new URL(args.nuevo);
    } catch {
        fail(1, `URL inválida: ${args.nuevo}`);
    }
    let sm = { urls: [] };
    for (const candidate of await findSitemaps(base.origin)) {
        sm = await readSitemap(candidate);
        if (sm.urls.length) break;
    }
    if (!sm.urls.length) {
        console.log(JSON.stringify({ ok: false, error: `No encontré el sitemap del sitio nuevo (${base.origin}).` }, null, 2));
        process.exitCode = 5;
    } else mapear(old, sm);
}

function mapear(old, sm) {
    const fresh = [...new Set(sm.urls.map(pathOf).filter(Boolean))];
    const byKey = new Map(fresh.map((p) => [key(p), p]));
    const bySlug = new Map();
    for (const p of fresh) {
        const slug = key(p).split('/').pop();
        if (slug) (bySlug.get(slug) ?? bySlug.set(slug, []).get(slug)).push(p);
    }
    const previous = new Map(readMap().map((r) => [key(r.vieja), r]));
    const rows = [];
    for (const { ruta } of old.urls) {
        const k = key(ruta);
        const kept = previous.get(k);
        if (kept && kept.estado !== 'pendiente') {
            rows.push(kept);
            continue;
        }
        let nueva = '';
        let coincidencia = 'sin par';
        if (byKey.has(k)) {
            nueva = byKey.get(k);
            coincidencia = 'igual';
        } else if ((bySlug.get(k.split('/').pop()) ?? []).length === 1) {
            nueva = bySlug.get(k.split('/').pop())[0];
            coincidencia = 'slug';
        } else {
            const a = tokens(ruta);
            let best = { score: 0, path: '' };
            for (const p of fresh) {
                const b = tokens(p);
                const common = [...a].filter((t) => b.has(t)).length;
                const score = common / (new Set([...a, ...b]).size || 1);
                if (score > best.score) best = { score, path: p };
            }
            if (best.score >= 0.5) {
                nueva = best.path;
                coincidencia = 'parecida';
            }
        }
        rows.push({ vieja: ruta, nueva: kept?.nueva || nueva, coincidencia, estado: coincidencia === 'igual' ? 'descartado' : 'pendiente' });
    }
    const caso = existsSync(migrationFile) ? labels(read(migrationFile)).Caso ?? 'pendiente' : 'pendiente';
    mkdirSync(dir, { recursive: true });
    writeMap(rows, caso);
    const count = (c) => rows.filter((r) => r.coincidencia === c).length;
    console.log(JSON.stringify({ ok: true, modo: 'mapear', total: rows.length, igual: count('igual'), slug: count('slug'), parecida: count('parecida'), sinPar: count('sin par'), conservadas: rows.filter((r) => { const prev = previous.get(key(r.vieja)); return prev && prev.estado !== 'pendiente' && !(prev.coincidencia === 'igual' && prev.estado === 'descartado'); }).length, archivo: 'specs/seo/migracion/mapeo.md', next: 'Revisar mapeo.md con el usuario y aprobar las filas; luego --exportar.' }, null, 2));
    process.exitCode = 0;
}

const GROUP_ID = 9301;

const approved = () => readMap().filter((r) => r.estado === 'aprobado' && r.nueva && key(r.vieja) !== key(pathOf(r.nueva) ?? r.nueva));

// ---------- exportar ----------

if (args.exportar) {
    const rows = approved();
    if (!rows.length) fail(1, 'No hay filas `aprobado` con URL nueva en specs/seo/migracion/mapeo.md.');
    const toTarget = (url) => (/^https?:\/\//.test(url) ? url : `/${url.replace(/^\//, '')}`);
    const data = {
        plugin: { version: '5', date: new Date().toUTCString() },
        // Un id que no exista en el sitio: Redirection reutiliza un grupo con ese id (el 1 es el suyo por defecto) y, si no
        // existe, lo crea con este nombre.
        groups: [{ id: GROUP_ID, name: 'Migración (wp-seo)', module_id: 1, status: 'enabled' }],
        redirects: rows.map((r, i) => ({
            url: r.vieja,
            match_url: r.vieja,
            match_data: { source: { flag_query: 'pass', flag_case: true, flag_trailing: true, flag_regex: false } },
            action_code: 301,
            action_type: 'url',
            action_data: { url: toTarget(r.nueva) },
            match_type: 'url',
            title: '',
            group_id: GROUP_ID,
            position: i,
            status: 'enabled',
        })),
    };
    writeFileSync(join(dir, 'redirection.json'), JSON.stringify(data, null, 2));
    const info = existsSync(migrationFile) ? labels(read(migrationFile)) : {};
    const caso = (info.Caso ?? '').toLowerCase();
    const checklist = [
        '# Pendientes de cuentas (los hace el usuario)',
        '',
        'La skill no entra a cuentas: esta es la lista para quien las tenga.',
        '',
        '- [ ] DNS: el dominio apunta al nuevo hosting; HTTPS activo; con y sin www llevan a una sola dirección (301).',
        '- [ ] Search Console: la propiedad verificada (mejor de dominio); enviar el sitemap nuevo; quitar el viejo.',
        '- [ ] Search Console: inspeccionar y pedir la indexación de las páginas principales.',
        ...(/dominio nuevo/.test(caso) ? ['- [ ] Search Console: herramienta "Cambio de dirección" desde la propiedad del dominio viejo.', '- [ ] El dominio viejo sigue activo y redirige cada ruta a la misma ruta del nuevo (al menos un año).'] : []),
        '- [ ] Bing Webmaster Tools: importar el sitio desde Search Console (varios asistentes de IA usan Bing).',
        '- [ ] Google Business Profile: el botón "Sitio web" apunta a la URL nueva.',
        '- [ ] Redes sociales, firmas de correo, campañas y directorios: actualizar los enlaces.',
        '- [ ] Plataforma vieja: no darla de baja hasta confirmar que las redirecciones funcionan; descargar lo que se necesite.',
        '- [ ] Redirection: importar redirection.json y revisar Ajustes › "Ignorar y pasar parámetros" como opción por defecto.',
        '- [ ] Las semanas siguientes: revisar el registro de 404 de Redirection y sumar al mapeo lo que siga llegando.',
        '',
    ];
    writeFileSync(join(dir, 'pendientes-cuenta.md'), checklist.join('\n'));
    console.log(JSON.stringify({ ok: true, modo: 'exportar', redirecciones: rows.length, archivos: ['specs/seo/migracion/redirection.json', 'specs/seo/migracion/pendientes-cuenta.md'], importar: 'Herramientas › Redirection › Importar/Exportar › Importar: subir redirection.json.' }, null, 2));
    process.exitCode = 0;
}

// ---------- verificar ----------

// Qué hacer según cómo fallaron las redirecciones.
function diagnose(failures, checks) {
    if (!failures.length) return 'Redirecciones correctas. Corre audit.mjs en producción.';
    const byVariant = (name) => checks.filter((c) => c.variante === name);
    const failed = (name) => byVariant(name).filter((c) => c.problems.length).length;
    const total = byVariant('sin parámetros').length;
    if (failed('sin parámetros') === 0) return 'Sin parámetros funcionan y con parámetros no: en Redirection, pon "Ignorar y pasar parámetros" en esas redirecciones (y en Opciones como valor por defecto).';
    if (checks.filter((c) => c.variante === 'sin parámetros').every((c) => c.saltos[0] === 200)) return 'Ninguna URL vieja redirige (todas responden 200): o el sitio pedido sigue siendo el viejo (¿el DNS ya apunta al nuevo?), o falta importar redirection.json.';
    if (checks.filter((c) => c.variante === 'sin parámetros').every((c) => c.saltos[0] === 404)) return 'Todas las URLs viejas dan 404: falta importar redirection.json o el grupo está desactivado en Redirection.';
    return `Fallan ${failed('sin parámetros')} de ${total} sin parámetros: revisa en Redirection esas filas y si una regla anterior (por ejemplo un comodín /post/* → /blog/) las intercepta antes.`;
}

if (args.verificar) {
    let base;
    try {
        base = new URL(args.verificar);
    } catch {
        fail(1, `URL inválida: ${args.verificar}`);
    }
    const rows = approved();
    if (!rows.length) fail(1, 'No hay filas `aprobado` en specs/seo/migracion/mapeo.md.');
    const info = existsSync(migrationFile) ? labels(read(migrationFile)) : {};
    const oldDomain = (info['Dominio viejo'] ?? '').replace(/`/g, '').trim().replace(/^www\./, '');
    const variants = [['sin parámetros', ''], ['utm', 'utm_source=prueba&utm_medium=wp-seo'], ['fbclid', 'fbclid=prueba123']];
    const checks = await pool(rows.flatMap((r) => variants.map(([name, query]) => ({ r, name, query }))), Math.max(1, Number(args.concurrencia) || 4), async ({ r, name, query }) => {
        const url = new URL(r.vieja, base.origin);
        if (query) url.search = query;
        const res = await fetchChain(url.href);
        const expectedPath = key(pathOf(r.nueva) ?? r.nueva);
        const finalPath = res.url ? key(pathOf(res.url) ?? '') : '';
        const problems = [];
        if (!res.status) problems.push(`no responde (${res.error})`);
        if (res.chain[0]?.status !== 301) problems.push(`responde ${res.chain[0]?.status ?? '—'} (se espera 301)`);
        if (res.chain.length > 2) problems.push(`${res.chain.length - 1} saltos (se espera 1)`);
        if (res.status && res.status !== 200) problems.push(`el destino responde ${res.status}`);
        if (res.status && finalPath !== expectedPath) problems.push(`termina en ${res.url} (se espera ${r.nueva})`);
        if (query && res.status === 200 && !new URL(res.url).search.includes(query.split('=')[0])) problems.push('los parámetros no pasan al destino');
        return { vieja: r.vieja, variante: name, final: res.url, saltos: res.chain.map((c) => c.status), problems, body: name === 'sin parámetros' ? res.body : '' };
    });
    const leftovers = [];
    for (const c of checks.filter((x) => x.body)) {
        for (const m of c.body.matchAll(/[A-Za-z0-9._%+-]+@(?:www\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|[A-Za-z0-9.-]+\.local)\b/g)) leftovers.push({ pagina: c.final, texto: m[0] });
        if (oldDomain && oldDomain !== base.hostname.replace(/^www\./, '') && c.body.includes(oldDomain)) leftovers.push({ pagina: c.final, texto: oldDomain });
    }
    const failures = checks.filter((c) => c.problems.length).map(({ body, ...c }) => c);
    console.log(JSON.stringify({
        ok: failures.length === 0 && leftovers.length === 0,
        modo: 'verificar',
        redirecciones: rows.length,
        pedidos: checks.length,
        fallas: failures,
        restosDeDominio: [...new Map(leftovers.map((l) => [`${l.pagina}|${l.texto}`, l])).values()],
        porCausa: Object.fromEntries(Object.entries(failures.reduce((acc, f) => {
            for (const problem of f.problems) (acc[problem.replace(/(https?:\/\/\S+|\/\S*)/g, '…')] ??= []).push(`${f.vieja} (${f.variante})`);
            return acc;
        }, {})).map(([cause, list]) => [cause, { total: list.length, ejemplos: list.slice(0, 5) }])),
        next: diagnose(failures, checks),
    }, null, 2));
    process.exitCode = failures.length || leftovers.length ? 4 : 0;
}
