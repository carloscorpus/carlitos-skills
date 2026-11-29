#!/usr/bin/env node
// Informe SEO para el cliente (OPCIONAL: solo si el usuario lo pide). HTML en lenguaje simple y, si hay navegador,
// PDF. Sin dependencias; el PDF usa playwright-core del proyecto o de --playwright-from con Edge o Chrome instalados.
//
// Uso (desde la raíz del tema):
//   node report.mjs [--auditoria <archivo.json>] [--textos specs/seo/informe.md] [--marca "Nombre"] [--pdf]
//                   [--out <dir>] [--playwright-from <dir>]
//
// Arma 4 bloques: 1. Títulos y metadatos, 2. Estrategia y contenidos, 3. Migración, 4. SEO técnico y datos
// estructurados (con IA/GEO y Google Business como recomendación). Cada bloque toma el texto que Claude redactó en
// specs/seo/informe.md (## con el nombre del bloque; Markdown simple: párrafos, listas, **negrita**, tablas) y, al
// final, el estado medido por la última auditoría. Un bloque sin texto ni datos no se imprime.
// Salida: specs/seo/informe/informe-seo.html (y .pdf).
//
// Sale con JSON en stdout. Códigos: 0 ok, 1 error de uso, 5 falta playwright-core o el navegador (con --pdf).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { fail } from './lib/common.mjs';
import { findPlaywright, installCommand, launch } from './lib/navegador.mjs';
import { read } from './lib/specs.mjs';

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            target: { type: 'string', default: process.cwd() },
            auditoria: { type: 'string' },
            textos: { type: 'string' },
            marca: { type: 'string' },
            pdf: { type: 'boolean', default: false },
            out: { type: 'string' },
            'playwright-from': { type: 'string' },
        },
    }));
} catch (e) {
    fail(1, e.message);
}
const target = resolve(args.target);
const auditDir = join(target, 'specs/seo/auditoria');
const auditFile = args.auditoria ? resolve(args.auditoria) : existsSync(auditDir) ? readdirSync(auditDir).filter((f) => f.endsWith('.json')).sort().map((f) => join(auditDir, f)).at(-1) : null;
const audit = auditFile && existsSync(auditFile) ? JSON.parse(readFileSync(auditFile, 'utf8')) : null;
const textsFile = args.textos ? resolve(args.textos) : join(target, 'specs/seo/informe.md');
const texts = existsSync(textsFile) ? read(textsFile) : '';
if (!audit && !texts) fail(1, 'No hay auditoría (audit.mjs) ni textos (specs/seo/informe.md) para armar el informe.');

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');

// Markdown simple → HTML.
function markdown(md) {
    const out = [];
    const lines = md.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        if (/^###\s/.test(line)) out.push(`<h3>${inline(line.replace(/^###\s/, ''))}</h3>`);
        else if (/^\s*\|/.test(line)) {
            const rows = [];
            while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
            i--;
            const cells = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map((r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
            out.push(`<table><thead><tr>${cells[0].map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${cells.slice(1).map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        } else if (/^\s*[-*]\s/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*[-*]\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s/, ''));
            i--;
            out.push(`<ul>${items.map((it) => `<li>${inline(it)}</li>`).join('')}</ul>`);
        } else {
            const para = [line];
            while (i + 1 < lines.length && lines[i + 1].trim() && !/^(\s*[-*|]|#)/.test(lines[i + 1])) para.push(lines[++i]);
            out.push(`<p>${inline(para.join(' '))}</p>`);
        }
    }
    return out.join('\n');
}

const sections = Object.fromEntries(texts.split(/^## /m).slice(1).map((part) => {
    const [title, ...body] = part.split('\n');
    return [title.trim().toLowerCase(), body.join('\n')];
}));
const intro = texts.split(/^## /m)[0].replace(/^# .*\n/, '').trim();
const BLOCKS = [
    { title: 'Títulos y metadatos', areas: ['Títulos y metadatos', 'Encabezados'] },
    { title: 'Estrategia y contenidos', areas: [] },
    { title: 'Migración', areas: ['Rastreo', 'Restos de dominio'] },
    { title: 'SEO técnico y datos estructurados', areas: ['Datos estructurados', 'Sitemap y robots', 'URLs de WordPress', 'Imágenes', 'IA (GEO)', 'Seguridad'] },
];
const WORD = { ok: 'Correcto', aviso: 'Para mejorar', error: 'Por corregir' };

const blocks = BLOCKS.map((b, i) => {
    const text = Object.entries(sections).find(([k]) => k.includes(b.title.toLowerCase().split(' ')[0]))?.[1] ?? '';
    const found = (audit?.findings ?? []).filter((f) => b.areas.includes(f.area));
    if (!text.trim() && !found.length) return '';
    const table = found.length ? `<h3>Estado medido</h3><table><thead><tr><th>Revisión</th><th>Estado</th></tr></thead><tbody>${found.map((f) => `<tr><td>${inline(f.message)}${f.urls?.length ? ` <span class="n">(${f.urls.length + (f.more ?? 0)} páginas)</span>` : ''}</td><td class="${f.level}">${WORD[f.level]}</td></tr>`).join('')}</tbody></table>` : '';
    return `<section><h2><span>${i + 1}.</span> ${esc(b.title)}</h2>${markdown(text)}${table}</section>`;
}).filter(Boolean);

const site = audit?.summary?.sitio ?? '';
const date = new Date().toLocaleDateString('es', { year: 'numeric', month: 'long' });
const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Revisión SEO${args.marca ? ` · ${esc(args.marca)}` : ''}</title>
<style>
@page { size: A4; margin: 18mm 16mm; }
body { font: 15px/1.55 system-ui, "Segoe UI", Roboto, sans-serif; color: #1f2933; max-width: 820px; margin: 2rem auto; padding: 0 1rem; }
header { border-bottom: 3px solid #4b7b7d; padding-bottom: .8rem; margin-bottom: 1.4rem; }
.marca { letter-spacing: .25em; text-transform: uppercase; font-size: .75rem; color: #4b7b7d; font-weight: 600; }
h1 { font-size: 1.9rem; margin: .2rem 0; } .sub { color: #52606d; font-size: .9rem; }
h2 { font-size: 1.3rem; margin-top: 2rem; break-after: avoid; } h2 span { color: #4b7b7d; }
h3 { font-size: .8rem; letter-spacing: .08em; text-transform: uppercase; color: #52606d; margin-top: 1.2rem; }
table { width: 100%; border-collapse: collapse; margin: .6rem 0; font-size: .92rem; } th, td { text-align: left; padding: .45rem .5rem; border-bottom: 1px solid #d9e2ec; vertical-align: top; }
th { font-size: .75rem; text-transform: uppercase; color: #52606d; } tr { break-inside: avoid; }
td.ok { color: #2f7a4f; } td.aviso { color: #9a6700; } td.error { color: #b42318; } .n { color: #7b8794; font-size: .85em; }
code { font-size: .9em; background: #f0f4f8; padding: 0 .2em; border-radius: 3px; } section { break-inside: auto; }
</style></head><body>
<header>${args.marca ? `<div class="marca">${esc(args.marca)}</div>` : ''}<h1>Revisión SEO del sitio web</h1><div class="sub">${esc(site)} · ${esc(date)}</div></header>
${intro ? markdown(intro) : ''}
${blocks.join('\n')}
</body></html>
`;

const outDir = args.out ? resolve(args.out) : join(target, 'specs/seo/informe');
mkdirSync(outDir, { recursive: true });
const htmlFile = join(outDir, 'informe-seo.html');
writeFileSync(htmlFile, html);
const files = [htmlFile];
if (args.pdf) {
    const pw = await findPlaywright([args['playwright-from'], target, process.cwd()]);
    if (!pw) fail(5, 'Falta playwright-core para el PDF (el HTML ya está listo).', { html: htmlFile, install: installCommand(args['playwright-from'] ?? target) });
    let browser;
    try {
        ({ browser } = await launch(pw.module));
    } catch (e) {
        fail(5, e.message, { html: htmlFile });
    }
    const page = await browser.newPage();
    await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    const pdf = join(outDir, 'informe-seo.pdf');
    await page.pdf({ path: pdf, format: 'A4', printBackground: true, preferCSSPageSize: true });
    await browser.close();
    files.push(pdf);
}
console.log(JSON.stringify({ ok: true, archivos: files, auditoria: auditFile, textos: existsSync(textsFile) ? textsFile : null, bloques: blocks.length }, null, 2));
