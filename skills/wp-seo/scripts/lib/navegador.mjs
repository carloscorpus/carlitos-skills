// playwright-core y el navegador para pasar el informe a PDF. No se incluye en la skill: se toma del proyecto o
// de --playwright-from, y usa Edge o Chrome ya instalados (nunca descarga navegadores). Igual que wp-manual.

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function findPlaywright(dirs) {
    for (const dir of dirs.filter(Boolean)) {
        if (!existsSync(join(dir, 'package.json')) && !existsSync(join(dir, 'node_modules'))) continue;
        try {
            const require = createRequire(join(dir, 'package.json'));
            const mod = await import(pathToFileURL(require.resolve('playwright-core')).href);
            return { module: mod.chromium ? mod : mod.default, from: dir };
        } catch { /* sigue con la próxima carpeta */ }
    }
    return null;
}

export function installCommand(dir) {
    if (existsSync(join(dir, 'pnpm-lock.yaml'))) return 'pnpm add -D playwright-core';
    if (existsSync(join(dir, 'yarn.lock'))) return 'yarn add -D playwright-core';
    return 'npm install --save-dev playwright-core';
}

export async function launch(pw) {
    const errors = [];
    for (const channel of ['msedge', 'chrome']) {
        try {
            return { browser: await pw.chromium.launch({ channel, headless: true }), channel };
        } catch (e) { errors.push(`${channel}: ${e.message.split('\n')[0]}`); }
    }
    throw new Error(`No se encontró Edge ni Chrome instalados. ${errors.join(' | ')}`);
}
