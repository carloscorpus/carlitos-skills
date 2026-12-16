#!/usr/bin/env node
// Pruebas de wp-seo. Sin dependencias: los sitios (el auditado, el viejo y el nuevo de una migración, el
// autocompletado) son servidores HTTP locales de la misma prueba. Con `php` también prueba el motor PHP.
//
// Uso: node skills/wp-seo/tests/check.mjs [--php <ruta>]

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPhp } from '../scripts/lib/php.mjs';

const testsDir = dirname(fileURLToPath(import.meta.url));
const skillDir = resolve(testsDir, '..');
const repoDir = resolve(skillDir, '../..');
const fixture = join(testsDir, 'fixtures/tema');
const tmp = mkdtempSync(join(tmpdir(), 'wp-seo-'));
let passed = 0;
let count = 0;

async function test(name, fn) {
    try {
        const r = await fn();
        if (r === 'skip') {
            console.log(`skip ${name}`);
            return;
        }
        passed++;
        console.log(`ok   ${name}`);
    } catch (e) {
        process.exitCode = 1;
        console.log(`FAIL ${name}\n     ${e.message.split('\n').join('\n     ')}`);
    }
}

// Corre un script sin bloquear el proceso (los servidores de prueba viven en este mismo proceso).
function run(name, args = [], env = {}) {
    return new Promise((done) => {
        const child = spawn(process.execPath, [join(skillDir, 'scripts', name), ...args], { env: { ...process.env, ...env } });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (d) => (stdout += d));
        child.stderr.on('data', (d) => (stderr += d));
        child.on('close', (code) => {
            let json = null;
            try {
                json = JSON.parse(stdout);
            } catch { /* sin JSON */ }
            done({ code, json, stdout, stderr });
        });
    });
}

function theme(edit) {
    const dir = join(tmp, String(++count), 'demo');
    cpSync(fixture, dir, { recursive: true });
    if (edit) edit(dir);
    return dir;
}
function change(dir, file, from, to) {
    const path = join(dir, file);
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    assert.ok(text.includes(from), `${file} no contiene: ${from}`);
    writeFileSync(path, text.replace(from, to));
}
const read = (dir, file) => readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
const messages = (r) => (r.json?.findings ?? []).map((f) => `${f.level}: ${f.message}`);

// Servidor de prueba: `routes` es { 'GET /ruta?query': (req) => ({ status, headers, body }) }; la ruta sin query
// es el respaldo. Devuelve la URL base.
function serve(routes) {
    return new Promise((done) => {
        const server = createServer((req, res) => {
            const url = new URL(req.url, 'http://x');
            const handler = routes[`${req.method} ${url.pathname}${url.search}`] ?? routes[`${req.method} ${url.pathname}`]
                ?? (req.method === 'HEAD' ? routes[`GET ${url.pathname}`] : null);
            const out = handler ? handler(req, url) : { status: 404, body: 'no' };
            res.writeHead(out.status ?? 200, { 'content-type': out.type ?? 'text/html; charset=utf-8', ...(out.headers ?? {}) });
            res.end(req.method === 'HEAD' ? undefined : out.body ?? '');
        });
        server.listen(0, '127.0.0.1', () => {
            servers.push(server);
            done(`http://127.0.0.1:${server.address().port}`);
        });
    });
}
const servers = [];

const page = ({ title, h1 = [], bodyClass = 'page', lang = 'es', robots = '', jsonld = [], extra = '', head = '', base }) => `<!doctype html>
<html${lang ? ` lang="${lang}"` : ''}><head><title>${title}</title>
<meta name="description" content="Descripción de ${title}">
${robots ? `<meta name="robots" content="${robots}">` : ''}
<meta property="og:title" content="${title}"><meta property="og:description" content="d"><meta property="og:image" content="${base}/img/og.webp">
${head}
${jsonld.map((j) => `<script type="application/ld+json">${typeof j === 'string' ? j : JSON.stringify(j)}</script>`).join('\n')}
</head><body class="${bodyClass}">${h1.map((h) => `<h1>${h}</h1>`).join('')}${extra}</body></html>`;

const php = findPhp(process.argv.includes('--php') ? process.argv[process.argv.indexOf('--php') + 1] : undefined);

try {
    // ---------- generate ----------
    await test('generate --dry-run: resumen y avisos sin escribir', async () => {
        const dir = theme();
        const r = await run('generate.mjs', ['--target', dir, '--dry-run']);
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.status, 'nuevo');
        assert.deepEqual(r.json.summary.taxonomies, { conListado: ['categoria_servicio'], noindex: ['category', 'post_tag', 'area'] });
        assert.ok(r.json.warnings.some((w) => w.includes('home.md') && w.includes('SEO')), 'avisa la página sin línea SEO');
        assert.ok(!existsSync(join(dir, 'inc/seo/config.php')));
    });

    await test('generate: títulos sin "Archivo", noindex de taxonomías sin listado, autor, fecha y llms.txt', async () => {
        const dir = theme();
        assert.equal((await run('generate.mjs', ['--target', dir])).code, 0);
        const config = read(dir, 'inc/seo/config.php');
        assert.match(config, /^<\?php\ndefined\('ABSPATH'\) \|\| exit;/);
        assert.match(config, /Generado por wp-seo/);
        assert.match(config, /'title-profesional' => '%%title%% %%sep%% %%cf_profesional_perfil_cargo%% en %%sitename%%'/);
        assert.match(config, /'title-ptarchive-profesional' => 'Profesionales de salud en %%sitename%% %%page%%'/);
        assert.match(config, /'title-ptarchive-servicio' => '%%pt_plural%% %%page%% %%sep%% %%sitename%%'/);
        assert.match(config, /'noindex-tax-area' => true/);
        assert.match(config, /'display-metabox-tax-area' => false/);
        assert.match(config, /'noindex-tax-categoria_servicio' => false/);
        assert.match(config, /'disable-author' => true/);
        assert.match(config, /'disable-date' => true/);
        assert.match(config, /'enable_llms_txt' => true/);
        assert.doesNotMatch(config, /'title-[^']*' => '[^']*[Aa]rchiv/, 'ninguna plantilla de título dice archivo');
    });

    await test('generate: negocio, rutas reales de ACF, FAQ e inventario aprobado', async () => {
        const dir = theme();
        await run('generate.mjs', ['--target', dir]);
        const config = read(dir, 'inc/seo/config.php');
        assert.match(config, /'tipos' => \['MedicalClinic'\]/);
        assert.match(config, /'telephone' => 'telefono',/, 'prefiere "telefono" a "telefono_citas"');
        assert.match(config, /'streetAddress' => 'direccion'/);
        assert.match(config, /'openingHours' => 'horario'/);
        assert.match(config, /'region' => 'Lima',\n\s+'pais' => 'PE'/);
        assert.match(config, /'ruta' => \['profesional_perfil', 'cargo'\]/);
        assert.match(config, /'ruta' => \['profesional_perfil', 'colegiaturas', '\*', 'registro'\]/);
        assert.match(config, /'ruta' => \['faq_preguntas', 'grupos', '\*', 'preguntas', '\*'\]/);
        assert.match(config, /'frase' => 'psiquiatras en lima'/);
        assert.doesNotMatch(config, /contacto clínica/, 'la fila pendiente no entra');
    });

    await test('generate: avisa campos que no existen, FAQPage sin preguntas y el mismo bloque en dos páginas', async () => {
        const dir = theme((d) => {
            change(d, 'specs/profesional.md', 'jobTitle `profesional_perfil_cargo`', 'jobTitle `profesional_perfil_puesto`');
            change(d, 'specs/profesionales.md', '`CollectionPage`', '`CollectionPage`, `FAQPage`');
            change(d, 'specs/categoria-servicio.md', '  - Tipo de página: `CollectionPage`', '  - Tipo de página: `CollectionPage`\n  - Preguntas: `faq_preguntas.grupos.preguntas`');
            change(d, 'specs/_shared.md', 'Lima, PE', 'Lima, Perú');
        });
        const r = await run('generate.mjs', ['--target', dir, '--dry-run']);
        const w = r.json.warnings.join('\n');
        assert.match(w, /profesional_perfil_puesto` no está en acf-json/);
        assert.match(w, /FAQPage sin "Preguntas"/);
        assert.match(w, /dan FAQPage en categoria-servicio\.md, faq\.md/);
        assert.match(w, /código de 2 letras/);
    });

    await test('generate: un config.php que no generó wp-seo es conflicto (código 2) salvo --overwrite', async () => {
        const dir = theme((d) => writeFileSync(join(d, 'inc/seo-config-placeholder'), ''));
        await run('generate.mjs', ['--target', dir]);
        writeFileSync(join(dir, 'inc/seo/config.php'), "<?php\nreturn [];\n");
        assert.equal((await run('generate.mjs', ['--target', dir])).code, 2);
        assert.equal((await run('generate.mjs', ['--target', dir, '--overwrite'])).code, 0);
        assert.match(read(dir, 'inc/seo/config.php'), /Generado por wp-seo/);
    });

    // ---------- install / status / check ----------
    await test('install: copia el motor con el prefijo, conecta functions.php y el bloque de CLAUDE.md (idempotente)', async () => {
        const dir = theme();
        const r = await run('install.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        assert.deepEqual(r.json.written.sort(), ['inc/seo/admin.php', 'inc/seo/descripcion.php', 'inc/seo/motor.php', 'inc/seo/pieza.php', 'inc/seo/schema.php']);
        assert.match(read(dir, 'functions.php'), /require_once get_theme_file_path\('\/inc\/setup\.php'\);\nrequire_once get_theme_file_path\('\/inc\/seo\/motor\.php'\);/);
        const motor = read(dir, 'inc/seo/motor.php');
        assert.match(motor, /Versión del motor: 1\.\d+\.\d+/);
        assert.match(motor, /function demo_seo_config\(\)/);
        assert.match(motor, /const DEMO_SEO_VERSION/);
        assert.match(read(dir, 'inc/seo/pieza.php'), /class demo_seo_pieza extends Abstract_Schema_Piece/);
        assert.match(read(dir, 'inc/seo/admin.php'), /'demo-seo'/);
        for (const f of ['motor', 'schema', 'pieza', 'descripcion', 'admin']) assert.doesNotMatch(read(dir, `inc/seo/${f}.php`), /\{\{/);
        assert.match(read(dir, 'CLAUDE.md'), /<!-- wp-seo:start -->\n## SEO \(wp-seo /);
        const again = await run('install.mjs', ['--target', dir]);
        assert.equal(again.code, 0);
        assert.deepEqual(again.json.written, []);
        assert.equal((read(dir, 'functions.php').match(/inc\/seo\/motor\.php/g) ?? []).length, 1);
    });

    await test('install --check: sin config.php sale con 4; después de generate, 0', async () => {
        const dir = theme();
        await run('install.mjs', ['--target', dir]);
        const before = await run('install.mjs', ['--target', dir, '--check']);
        assert.equal(before.code, 4);
        assert.deepEqual(before.json.missing, ['config']);
        await run('generate.mjs', ['--target', dir]);
        assert.equal((await run('install.mjs', ['--target', dir, '--check'])).code, 0);
    });

    await test('install: un archivo del motor distinto es conflicto (2) hasta --overwrite', async () => {
        const dir = theme();
        await run('install.mjs', ['--target', dir]);
        writeFileSync(join(dir, 'inc/seo/schema.php'), '<?php // tocado');
        assert.equal((await run('install.mjs', ['--target', dir])).code, 2);
        assert.equal((await run('install.mjs', ['--target', dir, '--overwrite', 'inc/seo/schema.php'])).code, 0);
    });

    await test('status: plugins, motor, specs sin línea SEO y el siguiente paso', async () => {
        const dir = theme();
        const r = await run('status.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.engine.installed, false);
        assert.equal(r.json.config, 'falta');
        assert.deepEqual(r.json.acf.postTypes.map((p) => p.name), ['profesional', 'servicio']);
        assert.deepEqual(r.json.inventory, { rows: 7, approved: 6 });
        assert.ok(r.json.next.some((n) => n.includes('home.md')));
        assert.ok(r.json.next.some((n) => n.includes('install.mjs')));
    });

    await test('check: tema completo sin errores; avisa la foto de persona sin alt con el nombre', async () => {
        const dir = theme();
        await run('install.mjs', ['--target', dir]);
        await run('generate.mjs', ['--target', dir]);
        const r = await run('check.mjs', ['--target', dir, ...(php ? ['--php', php] : [])]);
        assert.equal(r.code, 0, r.stdout);
        assert.ok(r.json.warnings.some((w) => w.includes('profesional-card.php') && w.includes('Foto de')), r.stdout);
        if (php) assert.equal(r.json.phpLint, 'ok');
        change(dir, 'template-parts/components/profesional-card.php', "the_post_thumbnail('medium');", "the_post_thumbnail('medium', ['alt' => sprintf(__('Foto de %s', 'demo'), get_the_title())]);");
        const fixed = await run('check.mjs', ['--target', dir]);
        assert.ok(!fixed.json.warnings.some((w) => w.includes('profesional-card.php')), fixed.stdout);
    });

    await test('check: una plantilla de título con "Archivo" es error (4); sin motor también', async () => {
        const dir = theme((d) => change(d, 'specs/profesionales.md', 'Profesionales de salud en', 'Profesionales Archivo en'));
        await run('install.mjs', ['--target', dir]);
        await run('generate.mjs', ['--target', dir]);
        const r = await run('check.mjs', ['--target', dir]);
        assert.equal(r.code, 4);
        assert.ok(r.json.errors.some((e) => e.includes('title-ptarchive-profesional')));
        const bare = theme();
        assert.equal((await run('check.mjs', ['--target', bare])).code, 4);
    });

    await test('install: si el tema ya declara funciones del motor (capa SEO propia cargada), no instala (2) y lo explica', async () => {
        const dir = theme((d) => {
            writeFileSync(join(d, 'inc/seo-viejo.php'), "<?php\ndefined('ABSPATH') || exit;\nfunction demo_seo_recortar($t) { return $t; }\nadd_filter('wpseo_schema_organization', fn($d) => $d);\n");
            change(d, 'functions.php', "require_once get_theme_file_path('/inc/setup.php');", "require_once get_theme_file_path('/inc/setup.php');\nrequire_once get_theme_file_path('/inc/seo-viejo.php');");
        });
        const dry = await run('install.mjs', ['--target', dir, '--dry-run']);
        assert.deepEqual(Object.keys(dry.json.colisiones), ['demo_seo_recortar']);
        assert.deepEqual(dry.json.capaPropia.map((c) => c.file), ['inc/seo-viejo.php']);
        const r = await run('install.mjs', ['--target', dir]);
        assert.equal(r.code, 2);
        assert.match(r.json.error, /Cannot redeclare/);
        assert.ok(!existsSync(join(dir, 'inc/seo/motor.php')), 'no escribe nada');
        // Al quitar el require (el archivo puede quedar), ya no choca.
        change(dir, 'functions.php', "require_once get_theme_file_path('/inc/seo-viejo.php');\n", '');
        assert.equal((await run('install.mjs', ['--target', dir])).code, 0);
        const st = await run('status.mjs', ['--target', dir]);
        assert.ok(st.json.next[0].includes('SEO propio'), st.json.next[0]);
    });

    await test('check: una función declarada dos veces en archivos que se cargan es error', async () => {
        const dir = theme();
        await run('install.mjs', ['--target', dir]);
        await run('generate.mjs', ['--target', dir]);
        writeFileSync(join(dir, 'inc/otra.php'), "<?php\ndefined('ABSPATH') || exit;\nfunction demo_seo_texto($t) { return $t; }\n");
        assert.equal((await run('check.mjs', ['--target', dir])).code, 0, 'sin cargar no choca');
        change(dir, 'functions.php', "require_once get_theme_file_path('/inc/setup.php');", "require_once get_theme_file_path('/inc/setup.php');\nrequire_once get_theme_file_path('/inc/otra.php');");
        const r = await run('check.mjs', ['--target', dir]);
        assert.equal(r.code, 4);
        assert.ok(r.json.errors.some((e) => e.includes('demo_seo_texto') && e.includes('Cannot redeclare')));
    });

    await test('generate: "Sin indexar" fuerza noindex aunque haya plantilla; el spec global no pide línea SEO; extracto como respaldo', async () => {
        const dir = theme((d) => {
            change(d, 'specs/_shared.md', '- **Zona:** Lima, PE', '- **Zona:** Lima, PE\n- **Sin indexar:** `categoria_servicio`');
            writeFileSync(join(d, 'specs/opciones.md'), '# Página: Ajustes del sitio\n\n- **Resumen:** r\n- **Plantilla:** `header.php`\n- **Tipo:** global\n- **Estado:** aplicado\n');
            change(d, 'specs/_index.md', '| Inicio |', '| Ajustes del sitio | [opciones.md](opciones.md) | `header.php` | aplicado |\n| Inicio |');
            change(d, 'specs/profesional.md', 'Descripción: `profesional_sobre_biografia`', 'Descripción: `profesional_sobre_biografia`, `extracto`');
        });
        const r = await run('generate.mjs', ['--target', dir]);
        assert.equal(r.code, 0, r.stdout);
        const config = read(dir, 'inc/seo/config.php');
        assert.match(config, /'noindex-tax-categoria_servicio' => true/);
        assert.match(config, /\['profesional_sobre', 'biografia'\],\n\s+'extracto',/);
        assert.ok(!r.json.warnings.some((w) => w.includes('opciones.md')), r.json.warnings.join('\n'));
    });

    // ---------- motor PHP ----------
    await test('motor PHP: negocio, ProfilePage + Person, FAQPage y descripción de respaldo (WordPress simulado)', async () => {
        if (!php) return 'skip';
        const dir = theme();
        await run('install.mjs', ['--target', dir]);
        await run('generate.mjs', ['--target', dir]);
        const r = spawnSync(php, ['-d', 'display_startup_errors=0', join(testsDir, 'motor.php'), dir, 'demo'], { encoding: 'utf8' });
        const out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
        assert.equal(r.status, 0, JSON.stringify(out.failures, null, 2));
        assert.ok(out.passed >= 25);
    });

    // ---------- keywords ----------
    await test('keywords: une Google y Bing, primero lo que sugieren los dos', async () => {
        const base = await serve({
            'GET /google': (req, url) => ({ type: 'application/json', body: JSON.stringify([url.searchParams.get('q'), ['psiquiatra lima', 'psiquiatra lima precio']]) }),
            'GET /bing': (req, url) => ({ type: 'application/json', body: JSON.stringify([url.searchParams.get('query'), ['psiquiatra lima precio', 'psiquiatra lima norte']]) }),
        });
        const dir = theme();
        const r = await run('keywords.mjs', ['--frases', 'psiquiatra lima', '--gl', 'pe', '--pausa', '0', '--target', dir], { WP_SEO_SUGGEST_GOOGLE: `${base}/google`, WP_SEO_SUGGEST_BING: `${base}/bing` });
        assert.equal(r.code, 0, r.stdout);
        assert.deepEqual(r.json.sugerencias['psiquiatra lima'].map((s) => s.frase), ['psiquiatra lima precio', 'psiquiatra lima', 'psiquiatra lima norte']);
        assert.ok(r.json.file && existsSync(r.json.file));
    });

    await test('keywords: si el autocompletado falla, avisa y sale con 0 (sigue la búsqueda web)', async () => {
        const base = await serve({ 'GET /google': () => ({ status: 503, body: 'no' }), 'GET /bing': () => ({ body: '<html>cambió</html>' }) });
        const r = await run('keywords.mjs', ['--frases', 'a, b, c', '--pausa', '0', '--target', tmp], { WP_SEO_SUGGEST_GOOGLE: `${base}/google`, WP_SEO_SUGGEST_BING: `${base}/bing` });
        assert.equal(r.code, 0, r.stdout);
        assert.equal(r.json.total, 0);
        assert.ok(r.json.warnings.some((w) => /google/.test(w)) && r.json.warnings.some((w) => /bing/.test(w)) && r.json.warnings.some((w) => /búsqueda web/.test(w)));
    });

    // ---------- audit ----------
    let auditJson = null;
    let auditTheme = null;
    await test('audit: detecta lo de la entrega real (archivo, H1, schema, usuarios, restos de dominio, bots de IA)', async () => {
        let base = '';
        const org = { '@type': ['Organization', 'MedicalClinic'], '@id': 'BASE/#organization', name: 'Demo', address: { '@type': 'PostalAddress', streetAddress: 'x' } };
        const graph = (...nodes) => ({ '@context': 'https://schema.org', '@graph': [org, ...nodes].map((n) => JSON.parse(JSON.stringify(n).replaceAll('BASE', base))) });
        base = await serve({
            'GET /robots.txt': () => ({ type: 'text/plain', body: 'User-agent: *\nDisallow: /wp-admin/\n\nUser-agent: GPTBot\nDisallow: /\n' }),
            'GET /sitemap_index.xml': () => ({ type: 'application/xml', body: `<?xml version="1.0"?><sitemapindex><sitemap><loc>${base}/page-sitemap.xml</loc></sitemap></sitemapindex>` }),
            'GET /page-sitemap.xml': () => ({ type: 'application/xml', body: `<urlset>${['/', '/profesionales/', '/profesionales/ana/', '/oculta/', '/vieja/'].map((p) => `<url><loc>${base}${p}</loc></url>`).join('')}</urlset>` }),
            'GET /': () => ({ body: page({ base, title: 'Clínica de salud mental en Lima - Demo', h1: ['Salud mental en Lima'], bodyClass: 'home page-template-default', head: `<link rel="canonical" href="${base}/">`, jsonld: [graph({ '@type': 'WebPage', '@id': `${base}/` })], extra: `<img src="/img/a.webp" alt="Foto" width="10" height="10"><a href="/roto/">x</a><a href="/vieja-2/">y</a><footer>contacto@www.demo.com</footer>` }) }),
            'GET /profesionales/': () => ({ body: page({ base, title: 'Profesionales archivo - Demo', h1: ['Profesionales'], bodyClass: 'archive post-type-archive post-type-archive-profesional', head: `<link rel="canonical" href="${base}/profesionales/">`, jsonld: [graph({ '@type': 'WebPage', '@id': `${base}/profesionales/` })] }) }),
            'GET /profesionales/ana/': () => ({ body: page({ base, lang: '', title: 'Dra. Ana - Demo', h1: ['Dra. Ana', 'Otra'], bodyClass: 'single single-profesional', jsonld: ['{"roto": ', graph({ '@type': 'WebPage', '@id': 'x' }, { '@type': 'Physician', '@id': 'x', jobTitle: 'Psiquiatra' })], extra: '<img src="/img/grande.webp">' }) }),
            'GET /oculta/': () => ({ body: page({ base, title: 'Página oculta de prueba - Demo', h1: ['Oculta'], robots: 'noindex, follow' }) }),
            'GET /vieja/': () => ({ status: 301, headers: { location: '/profesionales/' } }),
            'GET /vieja-2/': () => ({ status: 301, headers: { location: '/' } }),
            'GET /img/grande.webp': () => ({ type: 'image/webp', headers: { 'content-length': String(2 * 1024 * 1024) }, body: '' }),
            'GET /img/a.webp': () => ({ type: 'image/webp', body: 'x' }),
            'GET /?author=1': () => ({ body: page({ base, title: 'admin - Demo', h1: ['admin'], bodyClass: 'archive author author-admin' }) }),
            'GET /?s=seo-auditoria': () => ({ body: page({ base, title: 'Buscar - Demo', h1: ['Buscar'] }) }),
            'GET /wp-json/wp/v2/users': () => ({ type: 'application/json', body: JSON.stringify([{ id: 1, slug: 'admin' }]) }),
            'GET /readme.html': () => ({ body: '<html>WordPress</html>' }),
            'GET /xmlrpc.php': () => ({ status: 405, body: 'XML-RPC server accepts POST requests only.' }),
            'POST /xmlrpc.php': () => ({ type: 'text/xml', body: '<?xml version="1.0"?><methodResponse><params><param><value><array><data><value><string>wp.getUsersBlogs</string></value></data></array></value></param></params></methodResponse>' }),
            'GET /feed/': () => ({ type: 'application/rss+xml', body: '<rss/>' }),
        });
        auditTheme = theme();
        const out = join(tmp, 'auditoria');
        const r = await run('audit.mjs', [base, '--target', auditTheme, '--out', out]);
        assert.equal(r.code, 0, r.stderr || r.stdout);
        auditJson = r.json.files.find((f) => f.endsWith('.json'));
        const m = messages(r).join('\n');
        for (const expected of [
            /error: Título por defecto del plugin: "Profesionales archivo - Demo"/,
            /error: La página tiene 2 H1/,
            /error: Está en el sitemap pero tiene noindex/,
            /error: El sitemap lista una URL que redirige/,
            /error: JSON-LD inválido/,
            /error: @id repetido/,
            /error: Una persona marcada como Physician/,
            /error: El WebPage no tiene el tipo CollectionPage que pide profesionales\.md/,
            /error: Falta la entidad Person que pide profesional\.md/,
            /error: El archivo de autor está activo/,
            /error: \/wp-json\/wp\/v2\/users muestra 1 usuarios \(admin\)/,
            /error: Correo con un dominio que no existe, en 1 página: contacto@www\.demo\.com/,
            /error: robots\.txt bloquea a: GPTBot/,
            /error: 1 enlaces internos rotos/,
            /error: Imagen de 2\.0 MB/,
            /error: La página no declara el idioma/,
            /aviso: Imagen sin atributo alt/,
            /aviso: Falta llms\.txt/,
            /aviso: robots\.txt no declara el sitemap/,
            /aviso: El buscador interno se puede indexar/,
            /aviso: readme\.html está publicado/,
            /aviso: xmlrpc\.php responde/,
            /aviso: 1 enlaces internos pasan por una redirección/,
        ]) assert.match(m, expected);
        assert.doesNotMatch(m, /127\.0\.0\.1.*no existe/, 'la URL del sitio no es un resto de dominio');
        assert.ok(existsSync(auditJson.replace(/\.json$/, '.md')));
    });

    await test('audit: CollectionPage solo de Yoast, 502 pasajero o persistente y XML-RPC desactivado no son errores', async () => {
        let base = '';
        let busy = 0;
        const collection = { '@context': 'https://schema.org', '@graph': [{ '@type': 'CollectionPage', '@id': 'BASE/profesionales/' }] };
        base = await serve({
            'GET /robots.txt': () => ({ type: 'text/plain', body: `Sitemap: ${base}/sitemap.xml\n` }),
            'GET /sitemap.xml': () => ({ type: 'application/xml', body: `<urlset>${['/', '/profesionales/'].map((p) => `<url><loc>${base}${p}</loc></url>`).join('')}</urlset>` }),
            'GET /': () => ({ body: page({ base, title: 'Inicio del sitio de prueba', h1: ['Inicio del sitio'], head: `<link rel="canonical" href="${base}/">`, extra: '<a href="/pasajera/">a</a><a href="/caida/">b</a>' }) }),
            'GET /profesionales/': () => ({ body: page({ base, title: 'Profesionales de salud en Demo', h1: ['Profesionales'], bodyClass: 'archive post-type-archive post-type-archive-profesional', head: `<link rel="canonical" href="${base}/profesionales/">`, jsonld: [JSON.stringify(collection).replaceAll('BASE', base)] }) }),
            'GET /pasajera/': () => (++busy === 1 ? { status: 502, body: 'Bad Gateway' } : { body: page({ base, title: 'Página que se recupera', h1: ['Se recupera'] }) }),
            'GET /caida/': () => ({ status: 502, body: 'Bad Gateway' }),
            'GET /xmlrpc.php': () => ({ status: 405, body: 'XML-RPC server accepts POST requests only.' }),
            'POST /xmlrpc.php': () => ({ type: 'text/xml', body: '<?xml version="1.0"?><methodResponse><fault><value><struct><member><name>faultCode</name><value><int>-32601</int></value></member><member><name>faultString</name><value><string>server error. requested method system.listMethods does not exist.</string></value></member></struct></value></fault></methodResponse>' }),
        });
        const r = await run('audit.mjs', [base, '--target', theme(), '--out', join(tmp, 'aud-falsos')]);
        assert.equal(r.code, 0, r.stderr || r.stdout);
        const m = messages(r).join('\n');
        assert.doesNotMatch(m, /no tiene el tipo CollectionPage/, m);
        assert.doesNotMatch(m, /enlaces internos rotos/, m);
        assert.match(m, /aviso: 1 enlaces internos no respondieron \(502\), ni al repetirlos\. .*--concurrencia 2/);
        assert.ok(busy >= 2, 'la URL que dio 502 se volvió a pedir');
        assert.doesNotMatch(m, /xmlrpc\.php responde/, m);
        assert.match(m, /ok: xmlrpc\.php no está disponible \(responde el error -32601\)/);
    });

    await test('audit: .local del propio sitio no cuenta; un correo @….local sí', async () => {
        let base = '';
        base = await serve({
            'GET /robots.txt': () => ({ type: 'text/plain', body: `Sitemap: ${base}/sitemap.xml\n` }),
            'GET /sitemap.xml': () => ({ type: 'application/xml', body: `<urlset><url><loc>${base}/</loc></url></urlset>` }),
            'GET /': () => ({ body: page({ base, title: 'Inicio del sitio de prueba', h1: ['Inicio del sitio'], head: `<link rel="canonical" href="${base}/">`, extra: '<a href="http://demo.local/x">enlace local</a> contacto@demo.local' }) }),
        });
        const r = await run('audit.mjs', [base, '--out', join(tmp, 'aud2')]);
        const m = messages(r).join('\n');
        assert.match(m, /error: Correo con un dominio que no existe, en 1 página: contacto@demo\.local/);
        assert.equal((m.match(/no existe/g) ?? []).length, 1, m);
    });

    await test('audit: sitio que no responde sale con 5', async () => {
        const r = await run('audit.mjs', ['http://127.0.0.1:9', '--out', join(tmp, 'aud3')]);
        assert.equal(r.code, 5);
    });

    // ---------- report ----------
    await test('report: arma los 4 bloques con los textos y el estado medido (HTML)', async () => {
        if (!auditJson) return 'skip';
        writeFileSync(join(auditTheme, 'specs/seo/informe.md'), '# Informe\n\nRespondemos cada punto.\n\n## Títulos y metadatos\n\nCada página tiene su **título**.\n\n| Página | Título |\n|---|---|\n| Inicio | Clínica |\n\n## SEO técnico y datos estructurados\n\n- Sitemap al día.\n');
        const r = await run('report.mjs', ['--target', auditTheme, '--auditoria', auditJson, '--marca', 'Demo <Salud>']);
        assert.equal(r.code, 0, r.stdout);
        const html = readFileSync(r.json.archivos[0], 'utf8');
        assert.match(html, /<span>1\.<\/span> Títulos y metadatos/);
        assert.match(html, /<strong>título<\/strong>/);
        assert.match(html, /<td>Inicio<\/td><td>Clínica<\/td>/);
        assert.match(html, /Por corregir/);
        assert.match(html, /Demo &lt;Salud&gt;/, 'escapa la marca');
        assert.match(html, /<span>3\.<\/span> Migración/, 'migración aparece por los datos de rastreo');
    });

    // ---------- redirects ----------
    await test('redirects: capturar, mapear (conserva lo decidido), exportar para Redirection y verificar con parámetros', async () => {
        let old = '';
        old = await serve({
            'GET /': () => ({ body: '<html><body>viejo</body></html>' }),
            'GET /sitemap.xml': () => ({ type: 'application/xml', body: `<urlset>${['/servicios-1', '/about-us', '/blog/post-uno.html', '/contacto', '/equipo', '/logo.png'].map((p) => `<url><loc>${old}${p}</loc></url>`).join('')}</urlset>` }),
        });
        let fresh = '';
        fresh = await serve({
            'GET /sitemap_index.xml': () => ({ type: 'application/xml', body: `<urlset>${['/contacto/', '/blog/post-uno/', '/nosotros/', '/servicios/psiquiatria/', '/equipo/'].map((p) => `<url><loc>${fresh}${p}</loc></url>`).join('')}</urlset>` }),
        });
        const dir = theme();
        const cap = await run('redirects.mjs', ['--target', dir, '--capturar', old]);
        assert.equal(cap.code, 0, cap.stdout);
        assert.equal(cap.json.total, 5, 'sin recursos como logo.png');
        assert.ok(existsSync(join(dir, 'specs/seo/migracion/_migracion.md')));
        assert.ok(existsSync(join(dir, 'specs/seo/migracion/sitemaps/01-sitemap.xml')));

        const map = await run('redirects.mjs', ['--target', dir, '--mapear', '--nuevo', fresh]);
        assert.equal(map.code, 0, map.stdout);
        assert.equal(map.json.igual, 3);
        assert.equal(map.json.parecida, 1);
        assert.equal(map.json.sinPar, 1);
        let mapeo = read(dir, 'specs/seo/migracion/mapeo.md');
        assert.match(mapeo, /\| `\/servicios-1` \| `\/servicios\/psiquiatria\/` \| parecida \| pendiente \|/);
        assert.match(mapeo, /\| `\/about-us` \| — \| sin par \| pendiente \|/);
        change(dir, 'specs/seo/migracion/mapeo.md', '| `/servicios-1` | `/servicios/psiquiatria/` | parecida | pendiente |', '| `/servicios-1` | `/servicios/psiquiatria/` | parecida | aprobado |');
        change(dir, 'specs/seo/migracion/mapeo.md', '| `/about-us` | — | sin par | pendiente |', '| `/about-us` | `/nosotros/` | sin par | aprobado |');
        await run('redirects.mjs', ['--target', dir, '--mapear', '--nuevo', fresh]);
        mapeo = read(dir, 'specs/seo/migracion/mapeo.md');
        assert.match(mapeo, /\| `\/about-us` \| `\/nosotros\/` \| sin par \| aprobado \|/, 'conserva lo decidido');

        const exp = await run('redirects.mjs', ['--target', dir, '--exportar']);
        assert.equal(exp.code, 0, exp.stdout);
        const data = JSON.parse(read(dir, 'specs/seo/migracion/redirection.json'));
        assert.equal(data.redirects.length, 2);
        assert.deepEqual(data.redirects[0].match_data.source, { flag_query: 'pass', flag_case: true, flag_trailing: true, flag_regex: false });
        assert.equal(data.redirects[0].action_code, 301);
        assert.deepEqual(data.redirects.map((r) => [r.url, r.action_data.url]), [['/about-us', '/nosotros/'], ['/servicios-1', '/servicios/psiquiatria/']]);
        assert.equal(data.groups[0].id, data.redirects[0].group_id);
        assert.notEqual(data.groups[0].id, 1, 'el 1 es el grupo por defecto de Redirection: el nombre se perdería');
        assert.ok(existsSync(join(dir, 'specs/seo/migracion/pendientes-cuenta.md')));

        // /servicios-1 pasa los parámetros; /about-us solo funciona sin parámetros (como Redirection en "exacto").
        const live = await serve({
            'GET /servicios-1': (req, url) => ({ status: 301, headers: { location: `/servicios/psiquiatria/${url.search}` } }),
            'GET /about-us': (req, url) => (url.search ? { status: 404 } : { status: 301, headers: { location: '/nosotros/' } }),
            'GET /servicios/psiquiatria/': () => ({ body: '<html>ok contacto@www.demo.com</html>' }),
            'GET /nosotros/': () => ({ body: '<html>ok</html>' }),
        });
        const ver = await run('redirects.mjs', ['--target', dir, '--verificar', live]);
        assert.equal(ver.code, 4, ver.stdout);
        assert.deepEqual(ver.json.fallas.map((f) => `${f.vieja} ${f.variante}`).sort(), ['/about-us fbclid', '/about-us utm']);
        assert.deepEqual(ver.json.restosDeDominio.map((r) => r.texto), ['contacto@www.demo.com']);
        assert.match(ver.json.next, /Ignorar y pasar parámetros/);
        assert.ok(Object.values(ver.json.porCausa).some((c) => c.total === 2), JSON.stringify(ver.json.porCausa));
        const dead = await serve({});
        const none = await run('redirects.mjs', ['--target', dir, '--verificar', dead]);
        assert.match(none.json.next, /dan 404: falta importar/);
        assert.match(read(dir, 'specs/seo/migracion/_migracion.md'), /Dominio nuevo:\*\* pendiente/);
    });

    await test('redirects: sin modo o con dos modos es error de uso', async () => {
        const dir = theme();
        assert.equal((await run('redirects.mjs', ['--target', dir])).code, 1);
        assert.equal((await run('redirects.mjs', ['--target', dir, '--exportar', '--mapear'])).code, 1);
        assert.equal((await run('redirects.mjs', ['--target', dir, '--exportar'])).code, 1, 'sin mapeo no exporta');
    });

    // ---------- shared ----------
    await test('sync-shared --check: las copias de scripts/lib coinciden con shared/', async () => {
        const r = spawnSync(process.execPath, [join(repoDir, 'scripts/sync-shared.mjs'), '--check'], { encoding: 'utf8' });
        assert.equal(r.status, 0, r.stdout);
    });
} finally {
    for (const s of servers) s.close();
    rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${passed} pruebas pasaron${process.exitCode ? ' (con fallas)' : ''}.`);
