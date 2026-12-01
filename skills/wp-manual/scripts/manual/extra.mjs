// Capítulos extra: borradores escritos a mano (`specs/manual/extra-<nombre>.md`, `- **Tipo:** extra`) para lo
// que no sale de ACF, como los envíos guardados de wp-form. Sus secciones y números salen del propio
// borrador; cada sección puede indicar de dónde sale su captura. Formato en references/borrador.md.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBorrador } from './borrador.mjs';

export const PREFIJO_EXTRA = 'extra-';

// Capítulos extra de la carpeta del manual, en orden alfabético. Van al final del manual.
export function loadExtras(root) {
    if (!existsSync(root)) return [];
    const out = [];
    for (const file of readdirSync(root).filter((f) => f.startsWith(PREFIJO_EXTRA) && f.endsWith('.md')).sort()) {
        const b = parseBorrador(readFileSync(join(root, file), 'utf8'));
        if (!/^extra$/i.test(b.meta.Tipo ?? '')) continue;
        const sections = Object.entries(b.sections).map(([name, s]) => ({
            name,
            label: s.titulo || name,
            fields: [...s.textos.keys()].map((n) => ({ n, name: n, label: s.labels.get(n) ?? '', type: 'extra', required: false })),
            admin: s.admin,
            selector: s.selector,
            captura: s.captura,
        }));
        out.push({
            id: file.replace(/\.md$/, ''),
            kind: 'extra',
            title: b.title || file,
            where: b.meta['Dónde'] ?? '',
            admin: { llegar: b.meta.Admin ?? '' },
            pages: [],
            sections,
            fields: sections.reduce((n, s) => n + s.fields.length, 0),
        });
    }
    return out;
}

// Capítulos del manual: los del inventario y luego los extra.
export const allChapters = (inventory, root) => [...inventory.chapters, ...loadExtras(root)];

// Borrador del capítulo "Envíos de formularios" (envíos guardados de wp-form). Textos generales: Claude los
// ajusta a los formularios del proyecto (cuáles guardan, si alguno numera sus solicitudes). Lo que antes iba en
// una sección «Qué conviene saber» (una hoja casi vacía) va breve en la nota de «Cómo llegar». `opciones`: la
// página de opciones donde están los correos de los formularios; `adjuntos`: algún formulario sube archivos.
export function esqueletoEnvios(postType, { opciones = '', adjuntos = false } = {}) {
    const lista = `edit.php?post_type=${postType}`;
    const donde = opciones ? `en **${opciones}**` : 'en las opciones del sitio';
    const nota = [
        'Solo los usuarios **Administradores** ven este menú: los envíos tienen datos personales.',
        `Si un envío dice **Correo no enviado**, los datos no se pierden: atiéndelo desde aquí y revisa los correos del formulario ${donde}.`,
        'Para borrar un envío, marca su casilla y elige **Mover a la papelera** en «Acciones en lote».',
        ...(adjuntos ? ['Los archivos adjuntos llegan en el correo al área y no se guardan aquí (solo su nombre).'] : []),
    ].join(' ');
    return `# Capítulo: Envíos de formularios

<!-- Capítulo extra (no sale de ACF): lo creó init.mjs porque el tema guarda los envíos de wp-form.
     Ajusta los textos a los formularios del proyecto. Para quitarlo del manual: - **Incluir:** no -->

- **Tipo:** extra
- **Dónde:** Envíos
- **Admin:** ${lista}
- **Estado:** pendiente

## Cómo llegar

1. En el menú de la izquierda entra a **Envíos**.
2. Haz clic en **Ver** debajo de un envío para abrir su detalle.

> ${nota}

## Sección: listado · Listado de envíos

- **Resumen:** Cada vez que alguien envía un formulario de la web, además del correo al área, se guarda una copia aquí. No se crean ni se editan a mano: solo se leen y, si hace falta, se borran.
- **Admin:** ${lista}
- **Selector:** #posts-filter

- **1** Envío — El nombre del formulario y el correo de la persona que lo envió.
- **2** Formulario — De qué formulario de la web viene.
- **3** Estado — **Enviado** si el correo llegó al área; **Correo no enviado** si falló (los datos quedan aquí).
- **4** Fecha — Día y hora en que se recibió.
- **5** Buscar envíos — Busca por nombre de formulario o por correo.

## Sección: detalle · Ver un envío

- **Resumen:** Muestra el estado del correo, la fecha de recepción y una tabla con cada pregunta del formulario y lo que respondió la persona. Es de solo lectura: no hay botón para guardar cambios.
- **Admin:** ${lista}#primero
- **Selector:** #poststuff

- **1** Estado — Si el correo al área se envió o no.
- **2** Recibido — Fecha y hora del envío.
- **3** Datos — Una fila por campo del formulario, con su respuesta.
`;
}
