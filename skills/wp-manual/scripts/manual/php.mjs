// Lectura aproximada del PHP del tema, sin dependencias: llamadas con paréntesis balanceados, argumentos de
// get_template_part y un rastreo simple de qué variables vienen de qué campo de ACF. No es un parser de PHP:
// alcanza para las plantillas de wp-acf / design-import (asignaciones, foreach y piezas con $args).

// Texto entre el paréntesis o corchete que abre en `start` y su cierre (respeta las comillas).
export function balanced(code, start) {
    let depth = 0;
    let quote = null;
    for (let i = start; i < code.length; i++) {
        const c = code[i];
        if (quote) {
            if (c === '\\') i += 1;
            else if (c === quote) quote = null;
            continue;
        }
        if (c === '"' || c === "'") quote = c;
        else if (c === '(' || c === '[') depth += 1;
        else if (c === ')' || c === ']') {
            depth -= 1;
            if (depth === 0) return code.slice(start + 1, i);
        }
    }
    return code.slice(start + 1);
}

// Parte una lista de argumentos (o los elementos de un array) por las comas de primer nivel.
export function splitTop(text) {
    const out = [];
    let depth = 0;
    let quote = null;
    let from = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quote) {
            if (c === '\\') i += 1;
            else if (c === quote) quote = null;
            continue;
        }
        if (c === '"' || c === "'") quote = c;
        else if (c === '(' || c === '[') depth += 1;
        else if (c === ')' || c === ']') depth -= 1;
        else if (c === ',' && depth === 0) { out.push(text.slice(from, i)); from = i + 1; }
    }
    out.push(text.slice(from));
    return out.map((s) => s.trim()).filter(Boolean);
}

// Llamadas a una función: [{ index, args: [texto, …] }].
export function calls(code, fn) {
    const out = [];
    for (const m of code.matchAll(new RegExp(`\\b${fn}\\s*\\(`, 'g'))) {
        const start = m.index + m[0].length - 1;
        out.push({ index: m.index, args: splitTop(balanced(code, start)) });
    }
    return out;
}

const literal = (text) => /^\s*(['"])((?:[^'"\\]|\\.)*)\1\s*$/.exec(text ?? '')?.[2] ?? null;

// Pares 'clave' => expresión de un array literal (`[...]` o `array(...)`).
export function arrayPairs(text) {
    const t = String(text ?? '').trim();
    let inner = null;
    if (t.startsWith('[')) inner = balanced(t, 0);
    else if (/^array\s*\(/i.test(t)) inner = balanced(t, t.indexOf('('));
    const pairs = new Map();
    if (inner === null) return pairs;
    for (const item of splitTop(inner)) {
        const m = /^(['"])([\w-]+)\1\s*=>\s*([\s\S]*)$/.exec(item);
        if (m) pairs.set(m[2], m[3]);
    }
    return pairs;
}

// Los args de una pieza pueden venir en una variable armada antes: `$form = [ … ];` → ese array.
function argsDe(code, text, index) {
    const v = /^\s*\$(\w+)\s*$/.exec(text ?? '')?.[1];
    if (!v) return arrayPairs(text);
    let pairs = new Map();
    for (const m of code.slice(0, index).matchAll(new RegExp(`\\$${v}\\s*=\\s*(?=\\[|array\\s*\\()`, 'g'))) {
        const from = m.index + m[0].length;
        pairs = arrayPairs(code[from] === '[' ? `[${balanced(code, from)}]` : `array(${balanced(code, code.indexOf('(', from))})`);
    }
    return pairs;
}

// get_template_part('ruta', 'nombre', [args]) → { index, slug, name, args: Map }.
export function templateParts(code) {
    return calls(code, 'get_template_part').map(({ index, args }) => ({
        index,
        slug: literal(args[0]),
        name: literal(args[1]),
        args: argsDe(code, args[2], index),
    })).filter((c) => c.slug);
}

// Archivo de una pieza (`template-parts/components/cta` → …/cta.php) dentro de la lista de archivos del tema.
export function resolverPieza(files, slug, name = null) {
    const norm = (p) => String(p ?? '').replace(/\\/g, '/');
    const busca = (rel) => files.find((f) => norm(f.path).endsWith(`/${rel}.php`));
    return (name && busca(`${slug}-${name}`)) || busca(slug) || null;
}

const REF = /\$(\w+)((?:\s*\[\s*['"][\w-]+['"]\s*\])*)/g;
const MARCA = '@'; // variable que tiene el resultado de get_field (no es un campo)

// Campos que llegan a una expresión: `$v['k']` con `$v` rastreada → k; `$v` → los campos de `$v`;
// `$args['n']` en una pieza → los campos que la sección le pasó en `n`. En la plantilla de la sección
// (`ctx.seccion`) cualquier `['k']` cuenta, como antes.
function fuentes(expr, taint, ctx) {
    const out = new Set();
    for (const [, name, chain] of expr.matchAll(REF)) {
        const ks = [...chain.matchAll(/['"]([\w-]+)['"]/g)].map((m) => m[1]);
        if (name === 'args' && ctx.args) {
            const base = ks.length ? ctx.args.get(ks[0]) : null;
            if (!base?.size) continue;
            if (ks.length > 1) out.add(ks.at(-1));
            else for (const k of base) out.add(k);
            continue;
        }
        const t = taint.get(name);
        if (ks.length) { if (t?.size || ctx.seccion) out.add(ks.at(-1)); } else if (t) for (const k of t) out.add(k);
    }
    return out;
}

// Campos que un archivo imprime con `helper(...)`, siguiendo variables, bucles y las piezas que llama.
export function camposConHelper(file, helper, files, ctx = { seccion: true }, pila = new Set()) {
    if (!file || pila.has(file.path) || pila.size > 3) return new Set();
    const pilaHija = new Set([...pila, file.path]);
    const { code } = file;
    const taint = new Map();
    const sumar = (name, keys) => {
        if (!keys.size) return false;
        const t = taint.get(name) ?? new Set();
        const antes = t.size;
        for (const k of keys) t.add(k);
        taint.set(name, t);
        return t.size > antes;
    };
    const asignaciones = [...code.matchAll(/\$(\w+)(?:\s*\[[^\]]*\])*\s*(?:\.=|\?\?=|=)(?![=>])\s*([^;]*);/g)];
    const bucles = calls(code, 'foreach').map(({ args }) => /^([\s\S]*)\bas\b([\s\S]*)$/.exec(args.join(','))).filter(Boolean);
    for (let pasada = 0; pasada < 6; pasada++) {
        let cambio = false;
        for (const [, name, rhs] of asignaciones) {
            const keys = fuentes(rhs, taint, ctx);
            if (/\bget_field\s*\(/.test(rhs)) keys.add(MARCA);
            if (sumar(name, keys)) cambio = true;
        }
        for (const [, origen, destino] of bucles) {
            const keys = fuentes(origen, taint, ctx);
            for (const [, name] of destino.matchAll(/\$(\w+)/g)) if (sumar(name, keys)) cambio = true;
        }
        if (!cambio) break;
    }
    const out = new Set();
    for (const { args } of calls(code, helper)) for (const k of fuentes(args.join(','), taint, ctx)) out.add(k);
    for (const tp of templateParts(code)) {
        const argMap = new Map([...tp.args].map(([n, expr]) => [n, fuentes(expr, taint, ctx)]));
        if (![...argMap.values()].some((s) => s.size)) continue;
        const pieza = resolverPieza(files, tp.slug, tp.name);
        for (const k of camposConHelper(pieza, helper, files, { args: argMap }, pilaHija)) out.add(k);
    }
    out.delete(MARCA);
    return out;
}

// Campos que el tema agrega por código (acf_add_local_field / acf_add_local_field_group): no están en acf-json.
export function camposPorCodigo(files) {
    const out = [];
    for (const file of files) {
        for (const fn of ['acf_add_local_field_group', 'acf_add_local_field']) {
            for (const { args } of calls(file.code, fn)) {
                const pairs = arrayPairs(args[0]);
                const name = literal(pairs.get('label')) || literal(pairs.get('title')) || literal(pairs.get('name')) || '(sin nombre)';
                out.push({ file: file.path, name, group: fn.endsWith('_group') });
            }
        }
    }
    return out;
}
