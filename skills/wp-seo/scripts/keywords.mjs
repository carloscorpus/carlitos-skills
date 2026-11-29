#!/usr/bin/env node
// Sugerencias de búsqueda (autocompletado de Google y Bing) para investigar palabras clave. Apoyo OPCIONAL: los
// endpoints no son oficiales y pueden cambiar o bloquearse. Si fallan, avisa en `warnings` y sale con 0: la
// investigación sigue con la búsqueda web de Claude (references/palabras-clave.md). Sin dependencias.
//
// Uso:
//   node keywords.mjs --frases "psiquiatra en lima, psicologo online" [--hl es] [--gl pe] [--expandir]
//                     [--target <tema>] [--out <archivo.json>] [--pausa 400]
//
// Solo envía las frases de búsqueda, nunca datos del proyecto. --expandir suma "<frase> a", "<frase> b"… (más
// pedidos, más ideas). Guarda el resultado en specs/seo/investigacion/sugerencias-<fecha>.json del tema (o --out).
// Para las pruebas, las URL base se cambian con WP_SEO_SUGGEST_GOOGLE y WP_SEO_SUGGEST_BING.
//
// Sale con JSON en stdout. Códigos: 0 hecho (aunque una fuente falle), 1 error de uso.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fail } from './lib/common.mjs';
import { USER_AGENT } from './lib/html.mjs';

let args;
try {
    ({ values: args } = parseArgs({
        options: {
            frases: { type: 'string' },
            hl: { type: 'string', default: 'es' },
            gl: { type: 'string', default: '' },
            expandir: { type: 'boolean', default: false },
            target: { type: 'string', default: process.cwd() },
            out: { type: 'string' },
            pausa: { type: 'string', default: '400' },
        },
    }));
} catch (e) {
    fail(1, e.message);
}
const seeds = (args.frases ?? '').split(',').map((s) => s.trim()).filter(Boolean);
if (!seeds.length) fail(1, 'Falta --frases "frase uno, frase dos".');
if (seeds.length > 30) fail(1, 'Máximo 30 frases por corrida.');
const hl = args.hl.toLowerCase();
const gl = args.gl.toLowerCase();
const pause = Math.max(0, Number(args.pausa) || 0);

const GOOGLE = process.env.WP_SEO_SUGGEST_GOOGLE ?? 'https://suggestqueries.google.com/complete/search';
const BING = process.env.WP_SEO_SUGGEST_BING ?? 'https://api.bing.com/osjson.aspx';

// Ambos responden en el formato OpenSearch: [consulta, [sugerencias, …], …].
async function suggest(source, query) {
    const url = source === 'google'
        ? `${GOOGLE}?client=firefox&hl=${encodeURIComponent(hl)}${gl ? `&gl=${encodeURIComponent(gl)}` : ''}&q=${encodeURIComponent(query)}`
        : `${BING}?query=${encodeURIComponent(query)}&market=${encodeURIComponent(`${hl}-${(gl || hl).toUpperCase()}`)}`;
    const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    // Google responde en latin1 cuando no reconoce el idioma: se intenta utf-8 y, si sale roto, latin1.
    let text = buffer.toString('utf8');
    if (text.includes('�')) text = buffer.toString('latin1');
    const data = JSON.parse(text);
    if (!Array.isArray(data) || !Array.isArray(data[1])) throw new Error('formato inesperado');
    return data[1].filter((s) => typeof s === 'string').map((s) => s.trim()).filter(Boolean);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const queries = seeds.flatMap((seed) => (args.expandir ? [seed, ...'abcdefghijlmnoprstuv'.split('').map((l) => `${seed} ${l}`)] : [seed]));
const warnings = [];
const failed = { google: 0, bing: 0 };
const results = {};
for (const seed of seeds) results[seed] = { google: [], bing: [] };

for (const source of ['google', 'bing']) {
    for (const query of queries) {
        if (failed[source] >= 3) break; // la fuente no responde: no insistir
        try {
            const seed = seeds.find((s) => query === s || query.startsWith(`${s} `));
            results[seed][source].push(...await suggest(source, query));
        } catch (e) {
            failed[source]++;
            if (failed[source] === 3) warnings.push(`El autocompletado de ${source} no responde (${e.message}): sigue con la búsqueda web.`);
        }
        if (pause) await sleep(pause);
    }
}

const suggestions = Object.fromEntries(Object.entries(results).map(([seed, bySource]) => {
    const all = new Map();
    for (const [source, list] of Object.entries(bySource)) {
        for (const s of list) {
            const key = s.toLowerCase();
            const entry = all.get(key) ?? { frase: s, fuentes: [] };
            if (!entry.fuentes.includes(source)) entry.fuentes.push(source);
            all.set(key, entry);
        }
    }
    // Primero lo que sugieren las dos fuentes.
    return [seed, [...all.values()].sort((a, b) => b.fuentes.length - a.fuentes.length)];
}));
const total = Object.values(suggestions).reduce((n, list) => n + list.length, 0);
if (!total) warnings.push('No se obtuvo ninguna sugerencia: la investigación sigue solo con la búsqueda web.');

const target = resolve(args.target);
const date = new Date().toLocaleDateString('sv');
const out = args.out ? resolve(args.out) : existsSync(join(target, 'style.css')) ? join(target, `specs/seo/investigacion/sugerencias-${date}.json`) : null;
const report = { fecha: date, idioma: hl, pais: gl || null, frases: seeds, expandir: args.expandir, sugerencias: suggestions };
if (out && total) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(report, null, 2));
}
console.log(JSON.stringify({ ok: true, file: out && total ? out : null, total, warnings, ...report }, null, 2));
