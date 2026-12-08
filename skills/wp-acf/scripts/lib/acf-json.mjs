// Lectura del acf-json/ del tema (la usan generate.mjs, check.mjs y status.mjs). Sin dependencias.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Los grupos de campos que ya hay en acf-json/ (claves group_*). Un JSON roto se ignora aquí: check.mjs lo reporta.
export function existingGroups(outDir) {
    if (!existsSync(outDir)) return [];
    const out = [];
    for (const name of readdirSync(outDir).filter((n) => n.endsWith('.json'))) {
        try {
            const json = JSON.parse(readFileSync(join(outDir, name), 'utf8'));
            if (typeof json?.key === 'string' && json.key.startsWith('group_') && Array.isArray(json.fields)) out.push(json);
        } catch {
            // se ignora
        }
    }
    return out;
}
