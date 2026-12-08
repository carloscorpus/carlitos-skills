# PDF design

Approved with NERD on the copam pilot. Black and white, NERD logos, title font Archivo Black, text Inter (both in `assets/fuentes/`, SIL OFL 1.1; licenses next to them).

## Formats

| Format | Page | Section page |
|---|---|---|
| `horizontal` | 1920 × 1080 (16:9) | Left column (940 px): admin screenshot and, where it fits, the web reference. Right column: summary, numbered list, reminder. Placement of the web image below. |
| `vertical` | 1240 × 1754 (A4 ratio) | Top: summary, admin (up to 690 px) + web (up to 370 px). Bottom: numbered list (two columns with more than 7). The images take the height the text leaves free, up to 72% of the page (measured in the browser before printing). |

### Web image in the horizontal format (measured in the browser before printing)

1. **Below the admin**, in the left column, when the admin stays 560 px wide or more.
2. Else **below the text**, in the right column, when it fits 420 px wide or more.
3. Else **side by side** with the admin, never wider together than the 940 px column: the admin at full height; the web takes what is left if it is 300 px or more, otherwise the admin keeps at least 560 px (readable) and the web takes the rest.

`build.mjs` measures every page: an image over a text, or out of the page, is reported in `solapes` and in `salida/revision-<formato>.json` (`check.mjs` reads it too).

### Several sections on one page (default; `--sin-juntar` turns it off)

Horizontal only. 2, 3 or 4 consecutive sections of the same chapter share a page, in bands (screenshots left, text right). Each band has a minimum height: its text fits (measured with its title) and the screenshots stay readable (admin at least max(380, half of min(its width, 940)) px wide; web 300 px, or 90% of its width if smaller). Stacked, the web can be narrower than the admin (k = 1, 0.85, 0.7, 0.55, 0.4). Each run of consecutive sections is split with dynamic programming: fewest pages and, on a tie, the emptiest page as full as possible; the spare height goes first to each band's ideal height (where its screenshots stop growing). Each band has its section name as title; the page header names every section in the same format as a single page, on one line («Capítulo · 02 Hero · 03 Servicios · 04 Contacto»). If it does not fit, the longest name loses its last word first (with «…», never ending on «de», «y» and the like), then single words lose letters down to 6, and only as a last resort the header shows just the numbers («Capítulo · 02 · 03 · 04»); the full names are always in the band titles. The reminder appears once. Pages and the contents are renumbered afterwards. `salida/revision-horizontal.json` lists `juntadas` and each band's minimum and ideal height (`medidas`). Lumenti: 105 → 90 pages, no overlaps.

`--formato ambos` builds both (the default until the team picks one; set `MANUAL_FORMATO` in `.env.manual`).

## Pages

1. Cover (black): client, "Manual de administración", legal name and date (both optional: empty, not printed), NERD logo.
2. Contents: only the main parts (Login, Reglas generales, one line per chapter).
3. Black separator before each part: big title + frame with the NERD eyes.
4. Login: screenshot + steps with the real panel address.
5. General rules: the four rules with their screenshots (only those captured) and the fixed one «Lo que no se edita en cada página» (breadcrumbs are fixed; header and footer are edited once in the options page).
6. Per chapter: "Dónde se edita" (screenshot + "Cómo llegar" + note) and one page per section (in horizontal, 2 to 4 short ones share a page in bands). Chapters with `Incluir: no` are left out; extra chapters go at the end, and a section of theirs without screenshot is a text-only page.

Every white page: top bar `CLIENTE · MANUAL DE ADMINISTRACIÓN` and, on the right in bold, `CAPÍTULO · NN SECCIÓN` (the only title of the page; a page with joined sections lists them all, `CAPÍTULO · NN SECCIÓN · NN SECCIÓN`); bottom right the NERD logo and the page number. Section pages end with the reminder «Después de editar, haz clic en Actualizar. Reglas generales en la pág. N.» («Guardar cambios» in options pages, which is their button), in subtle grey text without a box. Screenshots and «Sin captura» have a light grey border (1.5 px `#c8c8c8`); black lines are only for the page header and between bands.

The admin screenshot is always larger than the web one; badges are black pills (first level) or outlined (inside a list), the same as on the screenshot.

## Brand files

`assets/marca/`: `logo-nerd-blanco.png`, `logo-nerd-negro.png`, `ojitos-nerd-blanco.png`, `ojitos-nerd-negro.png` (transparent, extracted from small PNGs). Replace them with versions from the original SVG keeping the same names.

## Report

`reporte.pdf` is plain A4 for the team: chapters (sections, fields, screenshots, state), what is not covered and why, errors and warnings. It is not given to the client.
