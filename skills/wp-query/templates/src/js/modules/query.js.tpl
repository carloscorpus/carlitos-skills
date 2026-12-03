/*
 * Listados sin recargar (skill wp-query).
 * Versión del motor: {{ENGINE_VERSION}}
 *
 * Es genérico: sirve para todos los listados del tema. Sin este módulo el listado funciona igual (el formulario de
 * filtros es un <form method="get"> normal y la paginación son enlaces). Con él:
 *   - al cambiar un filtro (o al enviar, con "Al filtrar: botón aplicar") pide la URL del listado con el parámetro
 *     reservado _wpq=1 (y el encabezado X-WP-Query: 1) y reemplaza solo las zonas [data-query] (filtros,
 *     resultados, paginacion, total...). El parámetro le da al pedido parcial una URL propia: una caché de páginas
 *     que guarda una copia por URL no mezcla el JSON con el HTML. Solo el parámetro dispara el JSON (el encabezado
 *     solo, sin _wpq, recibe la página: se leen sus zonas con DOMParser). Nunca llega a la barra del navegador;
 *   - la URL se actualiza (history) y el botón atrás vuelve al filtro anterior;
 *   - con la URL cambian el título y los datos del <head> (canonical, robots, descripción y los de compartir);
 *   - "cargar más" e "infinito" agregan los resultados de la página siguiente;
 *   - mientras carga, la zona de resultados tiene aria-busy y al terminar se anuncia el total;
 *   - si algo falla, abre la URL como una página normal.
 * Los ajustes de cada listado llegan en <script id="wp-query-config"> (los imprime inc/query/motor.php).
 *
 * Este archivo no se edita por proyecto. Avisa con el evento `wp-query:update` en document ({ url, total, zonas }).
 */

const HEADER = 'X-WP-Query';
const PARAM = '_wpq';
const DEBOUNCE = 300;
const MAX_ITEMS = 50;
// Etiquetas <meta> que cambian con el listado (además de la canonical). La misma lista que <prefijo>_query_head() del PHP.
const HEAD_META = [
    'robots', 'description', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:secure_url', 'og:image:width',
    'og:image:height', 'og:image:type', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image',
];

// ---------- URL (funciones puras: las prueba tests/check.mjs) ----------

/*
 * Parámetros limpios de la URL a partir de los pares [name, value] de un formulario:
 *   - sin vacíos; `categoria[]` varias veces -> `categoria=sillas,mesas`;
 *   - un extremo de rango igual a su límite (`limits[name]`, del min/max del input) no se manda;
 *   - `paged` nunca: cambiar un filtro vuelve a la primera página.
 */
export function queryParams(entries, limits = {}) {
    const grouped = new Map();
    for (const [rawName, rawValue] of entries) {
        if (typeof rawValue !== 'string') continue;
        const value = rawValue.trim();
        const name = rawName.endsWith('[]') ? rawName.slice(0, -2) : rawName;
        if (!value || name === 'paged' || name === PARAM) continue;
        if (limits[name] !== undefined && Number(value) === Number(limits[name])) continue;
        const list = grouped.get(name) ?? [];
        if (!list.includes(value) && list.length < MAX_ITEMS) list.push(value);
        grouped.set(name, list);
    }
    const params = new URLSearchParams();
    for (const [name, values] of grouped) params.set(name, values.join(','));
    return params;
}

// URL final: la base sin su query string, más los parámetros (las comas se dejan legibles).
export function buildUrl(base, params) {
    const url = new URL(base);
    url.search = params.toString().replace(/%2C/gi, ',');
    url.hash = '';
    return url.toString();
}

// La URL sin el parámetro reservado (la que ve el usuario).
export function cleanUrl(url) {
    const target = new URL(url);
    if (!target.searchParams.has(PARAM)) return target.toString();
    target.searchParams.delete(PARAM);
    target.search = target.searchParams.toString().replace(/%2C/gi, ',');
    return target.toString();
}

// La URL del pedido parcial: la del listado más _wpq=1 (al final, sin tocar los demás parámetros).
export function partialUrl(url) {
    const target = new URL(cleanUrl(url));
    target.hash = '';
    target.search = target.search ? `${target.search}&${PARAM}=1` : `?${PARAM}=1`;
    return target.toString();
}

// Zonas de un HTML completo (respuesta que no fue JSON, por ejemplo servida por una caché de páginas).
export function zonesFromHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const zones = {};
    for (const element of doc.querySelectorAll('[data-query]')) {
        const name = element.getAttribute('data-query');
        if (name && !(name in zones)) zones[name] = element.outerHTML;
    }
    return { ok: Object.keys(zones).length > 0, zonas: zones, titulo: doc.title, head: headFromDocument(doc) };
}

// ---------- <head> ----------

const headTags = (doc, key) => [...doc.head.querySelectorAll(
    key === 'canonical' ? 'link[rel~="canonical" i]' : `meta[name="${key}" i], meta[property="${key}" i]`,
)];

// Los datos del <head> de un documento: solo las etiquetas que trae (lo mismo que manda el motor en el JSON).
export function headFromDocument(doc) {
    const head = {};
    for (const key of ['canonical', ...HEAD_META]) {
        const value = headTags(doc, key)[0]?.getAttribute(key === 'canonical' ? 'href' : 'content');
        if (typeof value === 'string') head[key] = value;
    }
    return head;
}

/*
 * Deja el <head> como el de la página nueva: cambia cada etiqueta, la crea si falta y la quita si la página nueva no la
 * trae (Yoast no pone canonical en las páginas noindex). Sin datos (un motor PHP anterior) no toca nada.
 */
export function syncHead(head, doc = document) {
    if (!head || typeof head !== 'object') return;
    for (const key of ['canonical', ...HEAD_META]) {
        const isLink = key === 'canonical';
        const [first, ...extra] = headTags(doc, key);
        extra.forEach((element) => element.remove());
        if (typeof head[key] !== 'string') {
            first?.remove();
            continue;
        }
        let element = first;
        if (!element) {
            element = doc.createElement(isLink ? 'link' : 'meta');
            element.setAttribute(isLink ? 'rel' : key.startsWith('og:') ? 'property' : 'name', key);
            doc.head.append(element);
        }
        element.setAttribute(isLink ? 'href' : 'content', head[key]);
    }
}

// ---------- Estado ----------

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let config = { modo: 'auto', paginacion: 'numeros' };
let controller = null;
let timer = null;
let live = null;
let observer = null;

const zone = (name) => document.querySelector(`[data-query="${name}"]`);
const form = () => zone('filtros')?.closest('form') ?? zone('filtros')?.querySelector('form') ?? null;

function readConfig() {
    try {
        const data = JSON.parse(document.getElementById('wp-query-config')?.textContent ?? '{}');
        config = { ...config, ...data };
    } catch {
        // sin ajustes válidos: se usan los de por defecto
    }
}

// Región para anunciar el total a los lectores de pantalla (la zona total puede no ser aria-live).
function announce(text) {
    if (!text) return;
    if (!live) {
        live = document.createElement('div');
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('role', 'status');
        live.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0';
        document.body.append(live);
    }
    live.textContent = '';
    window.setTimeout(() => {
        live.textContent = text;
    }, 50);
}

function urlFromForm(target) {
    const limits = {};
    for (const input of target.querySelectorAll('input[name$="_min"][min], input[name$="_max"][max]')) {
        limits[input.name] = input.name.endsWith('_min') ? input.min : input.max;
    }
    return buildUrl(target.action || window.location.href, queryParams([...new FormData(target).entries()], limits));
}

// ---------- Pedido ----------

async function fetchZones(url) {
    controller?.abort();
    controller = new AbortController();
    const response = await fetch(partialUrl(url), {
        headers: { [HEADER]: '1', Accept: 'application/json, text/html' },
        credentials: 'same-origin',
        // Tampoco la caché del navegador: el JSON no se guarda ni se mezcla al ir atrás o adelante.
        cache: 'no-store',
        signal: controller.signal,
    });
    if (!response.ok && response.status !== 404) throw new Error(`HTTP ${response.status}`);
    const type = response.headers.get('Content-Type') ?? '';
    const data = type.includes('application/json') ? await response.json() : zonesFromHtml(await response.text());
    if (!data?.ok) throw new Error('Respuesta sin zonas');
    return data;
}

// Guarda el control con el foco para devolvérselo tras reemplazar el formulario.
function rememberFocus() {
    const active = document.activeElement;
    if (!active?.name || !active.closest('[data-query]')) return null;
    return {
        name: active.name,
        value: active.type === 'checkbox' || active.type === 'radio' ? active.value : null,
        text: 'selectionStart' in active && typeof active.value === 'string' ? active.value : null,
        start: active.selectionStart ?? null,
        end: active.selectionEnd ?? null,
    };
}

function restoreFocus(saved) {
    if (!saved) return;
    const candidates = [...document.querySelectorAll(`[data-query] [name="${CSS.escape(saved.name)}"]`)];
    const target = candidates.find((el) => saved.value === null || el.value === saved.value);
    if (!target) return;
    // Lo que se siguió escribiendo mientras llegaba la respuesta no se pierde.
    if (saved.text !== null && target.value !== saved.text) target.value = saved.text;
    target.focus({ preventScroll: true });
    if (saved.start !== null && typeof target.setSelectionRange === 'function') {
        try {
            target.setSelectionRange(saved.start, saved.end);
        } catch {
            // algunos tipos de input (number) no aceptan selección
        }
    }
}

function swap(zones) {
    const focus = rememberFocus();
    for (const [name, html] of Object.entries(zones)) {
        const current = zone(name);
        if (current) current.outerHTML = html;
    }
    restoreFocus(focus);
    watchInfinite();
}

function setBusy(busy) {
    const results = zone('resultados');
    if (results) results.setAttribute('aria-busy', busy ? 'true' : 'false');
    document.documentElement.toggleAttribute('data-query-cargando', busy);
}

function done(url, data) {
    const total = zone('total')?.textContent?.trim() ?? '';
    announce(total);
    document.dispatchEvent(new CustomEvent('wp-query:update', { detail: { url, total: data.total ?? null, zonas: Object.keys(data.zonas) } }));
}

/*
 * Carga una URL del listado y reemplaza sus zonas. history: 'push' (un filtro nuevo), 'replace' (mientras se
 * escribe) o 'none' (botón atrás).
 */
async function load(rawUrl, { history = 'push', scroll = false } = {}) {
    const url = cleanUrl(rawUrl); // la barra, el historial y el respaldo usan siempre la URL limpia
    setBusy(true);
    try {
        const data = await fetchZones(url);
        swap(data.zonas);
        if (history === 'push') window.history.pushState({ wpQuery: true }, '', url);
        if (history === 'replace') window.history.replaceState({ wpQuery: true }, '', url);
        if (scroll) zone('resultados')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
        // Solo aquí: "cargar más" no cambia la URL, así que el título y el <head> siguen siendo los de la página.
        if (data.titulo) document.title = data.titulo;
        syncHead(data.head);
        done(url, data);
    } catch (error) {
        if (error.name === 'AbortError') return;
        window.location.assign(url);
    } finally {
        setBusy(false);
    }
}

// "Cargar más" / infinito: agrega los elementos de la página siguiente y reemplaza la paginación.
async function loadMore(link) {
    if (link.dataset.queryCargando) return;
    link.dataset.queryCargando = '1';
    link.setAttribute('aria-busy', 'true');
    try {
        const data = await fetchZones(link.href);
        // Los elementos van dentro de [data-query-items] si la zona lo marca (una rejilla dentro de la zona).
        const results = zone('resultados');
        const incoming = document.createElement('template');
        incoming.innerHTML = data.zonas.resultados ?? '';
        const source = incoming.content.querySelector('[data-query-items]') ?? incoming.content.firstElementChild;
        const destination = results?.querySelector('[data-query-items]') ?? results;
        const items = [...(source?.children ?? [])];
        const first = items[0];
        destination?.append(...items);
        const pagination = zone('paginacion');
        if (pagination) pagination.outerHTML = data.zonas.paginacion ?? '<div data-query="paginacion"></div>';
        if (first && config.paginacion === 'cargar_mas') {
            first.setAttribute('tabindex', '-1');
            first.focus({ preventScroll: reducedMotion() });
        }
        watchInfinite();
        done(cleanUrl(link.href), data);
    } catch (error) {
        if (error.name !== 'AbortError') window.location.assign(cleanUrl(link.href));
    }
}

function watchInfinite() {
    if (config.paginacion !== 'infinito' || !('IntersectionObserver' in window)) return;
    observer?.disconnect();
    const link = document.querySelector('[data-query="paginacion"] [data-query-mas]');
    if (!link) return;
    observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            loadMore(link);
        }
    }, { rootMargin: '400px 0px' });
    observer.observe(link);
}

// ---------- Eventos ----------

function onChange(event) {
    const target = form();
    if (!target || !target.contains(event.target) || config.modo === 'boton') return;
    if (event.type === 'input' && !['search', 'text', 'number', 'range'].includes(event.target.type)) return;
    window.clearTimeout(timer);
    const typing = event.type === 'input';
    timer = window.setTimeout(() => {
        const url = urlFromForm(target);
        // Al salir de un campo ya cargado mientras se escribía, `change` no pide lo mismo otra vez.
        if (url !== window.location.href) load(url, { history: typing ? 'replace' : 'push' });
    }, typing ? DEBOUNCE : 0);
}

function onSubmit(event) {
    const target = form();
    if (!target || event.target !== target) return;
    event.preventDefault();
    window.clearTimeout(timer);
    load(urlFromForm(target));
}

function onClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    const area = link?.closest('[data-query]');
    // Los enlaces de los resultados (las tarjetas) son páginas normales.
    if (!link || !area || area.getAttribute('data-query') === 'resultados' || link.hasAttribute('data-query-ignorar')) return;
    if (link.target && link.target !== '_self') return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    if (link.hasAttribute('data-query-mas')) loadMore(link);
    else load(url.toString(), { scroll: area.getAttribute('data-query') === 'paginacion' });
}

function onPopState(event) {
    if (event.state?.wpQuery) load(window.location.href, { history: 'none' });
}

export function initQuery() {
    if (!zone('resultados') || document.documentElement.hasAttribute('data-query-listo')) return;
    document.documentElement.setAttribute('data-query-listo', '');
    readConfig();
    window.history.replaceState({ wpQuery: true }, '', window.location.href);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onChange);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('click', onClick);
    window.addEventListener('popstate', onPopState);
    watchInfinite();
}
