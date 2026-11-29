// Busca un `php` que se pueda ejecutar: el que se pasa, el del PATH o el de Local (lightning-services), del más
// nuevo al más viejo. Igual que wp-helper. Devuelve la ruta o null.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const runs = (bin) => spawnSync(bin, ['-v'], { encoding: 'utf8' }).status === 0;

export function findPhp(explicit) {
    if (explicit) return explicit;
    for (const bin of ['php', 'C:/php/php.exe', '/usr/bin/php']) if (runs(bin)) return bin;
    const roots = [
        join(process.env.APPDATA ?? '', 'Local/lightning-services'),
        join(homedir(), 'Library/Application Support/Local/lightning-services'),
        join(homedir(), '.config/Local/lightning-services'),
    ];
    const byVersion = (a, b) => b.localeCompare(a, 'en', { numeric: true });
    const bins = ['bin/win64/php.exe', 'bin/win32/php.exe', 'bin/darwin-arm64/bin/php', 'bin/darwin/bin/php', 'bin/linux/bin/php'];
    for (const root of roots.filter(existsSync)) {
        for (const v of readdirSync(root).filter((d) => d.startsWith('php-')).sort(byVersion)) {
            for (const rel of bins) if (existsSync(join(root, v, rel)) && runs(join(root, v, rel))) return join(root, v, rel);
        }
    }
    return null;
}
