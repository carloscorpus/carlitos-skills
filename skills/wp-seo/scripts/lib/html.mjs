// Lectura liviana de HTML y pedidos HTTP de solo lectura para la auditoría de wp-seo. Sin dependencias.
// No es un parser completo: lee lo que importa para SEO (head, h1, imágenes, enlaces, JSON-LD).

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', laquo: '«', raquo: '»' };

export function decode(text) {
    return String(text ?? '')
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
        .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

export const plain = (html) => decode(String(html ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

// Atributos de una etiqueta: <img src="a" alt> -> { src: 'a', alt: '' }. Un atributo sin valor queda ''.
export function attrs(tag) {
    const out = {};
    const body = tag.replace(/^<\s*[\w:-]+/, '').replace(/\/?>$/, '');
    for (const m of body.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
    }
    return out;
}

const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => attrs(m[0]));

export function parseHtml(html) {
    const clean = html.replace(/<!--[\s\S]*?-->/g, '');
    const head = /<head\b[\s\S]*?<\/head>/i.exec(clean)?.[0] ?? clean;
    const meta = {};
    for (const a of tags(head, 'meta')) {
        const key = (a.name ?? a.property ?? '').toLowerCase();
        if (key && a.content !== undefined && !(key in meta)) meta[key] = a.content;
    }
    const links = {};
    for (const a of tags(head, 'link')) {
        for (const rel of (a.rel ?? '').toLowerCase().split(/\s+/)) if (rel && !(rel in links)) links[rel] = a.href ?? '';
    }
    const body = /<body\b[^>]*>[\s\S]*$/i.exec(clean)?.[0] ?? clean;
    const bodyTag = /<body\b[^>]*>/i.exec(clean)?.[0];
    const noScripts = body.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ');
    return {
        lang: attrs(/<html\b[^>]*>/i.exec(clean)?.[0] ?? '<html>').lang ?? '',
        title: plain(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? ''),
        titles: (head.match(/<title\b/gi) ?? []).length,
        meta,
        links,
        bodyClass: (bodyTag ? attrs(bodyTag).class ?? '' : '').split(/\s+/).filter(Boolean),
        h1: [...noScripts.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => plain(m[1])),
        images: tags(noScripts, 'img').map((a) => ({ src: a.src ?? a['data-src'] ?? '', alt: 'alt' in a ? a.alt : null, width: a.width ?? null, height: a.height ?? null })),
        anchors: tags(noScripts, 'a').map((a) => a.href).filter(Boolean),
        jsonld: [...clean.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim()),
        text: plain(noScripts),
    };
}

// Nodos de los JSON-LD de la página: { nodes, errors }. Une los @graph.
export function schemaNodes(scripts) {
    const nodes = [];
    const errors = [];
    for (const raw of scripts) {
        let data;
        try {
            data = JSON.parse(raw);
        } catch (e) {
            errors.push(e.message);
            continue;
        }
        const walk = (item) => {
            if (Array.isArray(item)) item.forEach(walk);
            else if (item && typeof item === 'object') {
                if (Array.isArray(item['@graph'])) item['@graph'].forEach(walk);
                else nodes.push(item);
            }
        };
        walk(data);
    }
    return { nodes, errors };
}

export const typesOf = (node) => (Array.isArray(node?.['@type']) ? node['@type'] : node?.['@type'] ? [node['@type']] : []);

// ---------- HTTP (solo GET y HEAD) ----------

// Un agente simple y honesto: hostings como SiteGround cortan la conexión a los que imitan un navegador
// ("Mozilla/5.0 (compatible; …)") sin serlo. Si otro hosting bloquea este, se cambia con WP_SEO_USER_AGENT.
export const USER_AGENT = process.env.WP_SEO_USER_AGENT || 'wp-seo-audit/1.0';

// Respuestas de un servidor ocupado (Local WP con PHP saturado da 502 "no live upstreams" unos segundos): se
// vuelven a pedir con espera creciente antes de darlas por malas.
const BUSY = new Set([502, 503, 504]);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Un pedido, repetido solo si responde 502/503/504 (un sitio caído o sin red falla enseguida). Devuelve
// { res, error, attempts }.
async function fetchRetry(url, options, timeout, retries) {
    for (let attempt = 0; ; attempt++) {
        let res;
        try {
            res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
        } catch (error) {
            return { res: null, error, attempts: attempt + 1 };
        }
        const wait = retries[attempt];
        if (wait === undefined || !BUSY.has(res.status)) return { res, error: null, attempts: attempt + 1 };
        await res.body?.cancel().catch(() => {});
        await sleep(wait);
    }
}

// Sigue las redirecciones a mano para ver la cadena. Devuelve { chain: [{ url, status, location }], status, url,
// headers, body, error, attempts }. `attempts` > 1 si algún paso respondió 502/503/504 y se repitió.
export async function fetchChain(url, { method = 'GET', maxHops = 6, timeout = 20000, body = true, retries = [1000, 3000] } = {}) {
    const chain = [];
    let current = url;
    let attempts = 1;
    for (let hop = 0; hop <= maxHops; hop++) {
        const got = await fetchRetry(current, { method, redirect: 'manual', headers: { 'user-agent': USER_AGENT, accept: '*/*' } }, timeout, retries);
        attempts = Math.max(attempts, got.attempts);
        const res = got.res;
        if (!res) {
            return { chain, status: 0, url: current, headers: {}, body: '', error: got.error.cause?.code ?? got.error.message, attempts };
        }
        const location = res.headers.get('location');
        chain.push({ url: current, status: res.status, location: location ?? null });
        if (res.status >= 300 && res.status < 400 && location) {
            await res.body?.cancel().catch(() => {});
            current = new URL(location, current).href;
            continue;
        }
        const headers = Object.fromEntries(res.headers.entries());
        const text = body && method !== 'HEAD' ? await res.text().catch(() => '') : (await res.body?.cancel().catch(() => {}), '');
        return { chain, status: res.status, url: current, headers, body: text, error: null, attempts };
    }
    return { chain, status: 0, url: current, headers: {}, body: '', error: 'demasiadas redirecciones', attempts };
}

// Ejecuta `fn` sobre `items` con `limit` pedidos a la vez, conservando el orden.
export async function pool(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const i = next++;
            out[i] = await fn(items[i], i);
        }
    });
    await Promise.all(workers);
    return out;
}

// URLs de un sitemap o índice de sitemaps (recursivo, sin repetir). Devuelve { urls, sitemaps, errors }.
export async function readSitemap(url, { max = 2000, seen = new Set() } = {}) {
    const out = { urls: [], sitemaps: [], errors: [] };
    if (seen.has(url)) return out;
    seen.add(url);
    const res = await fetchChain(url);
    if (res.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(res.body)) {
        out.errors.push({ url, status: res.status, error: res.error });
        return out;
    }
    out.sitemaps.push(url);
    const locs = [...res.body.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)].map((m) => decode(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '')).trim());
    if (/<sitemapindex\b/i.test(res.body)) {
        for (const loc of locs) {
            if (out.urls.length >= max) break;
            const child = await readSitemap(loc, { max: max - out.urls.length, seen });
            out.urls.push(...child.urls);
            out.sitemaps.push(...child.sitemaps);
            out.errors.push(...child.errors);
        }
    } else {
        out.urls.push(...locs.slice(0, max));
    }
    out.urls = [...new Set(out.urls)];
    return out;
}

// Busca el sitemap: robots.txt (líneas Sitemap:), luego los de Yoast, WordPress y el genérico.
export async function findSitemaps(base, robotsText = '') {
    const fromRobots = [...robotsText.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
    const candidates = [...fromRobots, new URL('/sitemap_index.xml', base).href, new URL('/wp-sitemap.xml', base).href, new URL('/sitemap.xml', base).href];
    return [...new Set(candidates)];
}

// Reglas de robots.txt por agente: { '*': [{ type: 'disallow', path }], gptbot: [...] }.
export function parseRobots(text) {
    const groups = {};
    let agents = [];
    let lastWasAgent = false;
    for (const raw of String(text).split(/\r?\n/)) {
        const line = raw.replace(/#.*/, '').trim();
        const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
        if (!m) continue;
        const key = m[1].toLowerCase();
        const value = m[2].trim();
        if (key === 'user-agent') {
            if (!lastWasAgent) agents = [];
            agents.push(value.toLowerCase());
            groups[value.toLowerCase()] ??= [];
            lastWasAgent = true;
        } else {
            lastWasAgent = false;
            if (key === 'allow' || key === 'disallow') for (const agent of agents) groups[agent].push({ type: key, path: value });
        }
    }
    return groups;
}

// ¿Puede el agente rastrear la portada? Usa su grupo propio o el de '*'.
export function robotsAllowsRoot(groups, agent) {
    const rules = groups[agent.toLowerCase()] ?? groups['*'] ?? [];
    const matching = rules.filter((r) => r.path && '/'.startsWith(r.path.replace(/\*$/, '').replace(/\$$/, '')));
    if (!matching.length) return true;
    const longest = matching.sort((a, b) => b.path.length - a.path.length || (a.type === 'allow' ? -1 : 1))[0];
    return longest.type === 'allow';
}
