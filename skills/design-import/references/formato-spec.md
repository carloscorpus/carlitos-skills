# Spec format

`scripts/init.mjs --page` creates `specs/<slug>.md` with the page summary. You add one block per section. `scripts/check.mjs` validates exactly this shape, so keep the labels as written (Spanish, bold, with the colon inside the bold).

## Page summary (top of the file)

```markdown
# Página: Inicio

- **Resumen:** Presenta la empresa y lleva al visitante a pedir una cotización.
- **Fuente:** `index.html`
- **Plantilla:** `front-page.php`
- **Tipo:** estática
- **Contenido:** ninguno
- **Secciones (en orden):** hero, servicios, testimonios, contacto
- **Skills usadas:** wp-form (contacto), wp-helper
- **Grupo ACF:** Inicio
- **Ubicación:** página de inicio (front page)
- **Padre:** ninguno
- **SEO:**
  - H1: «Diseño de interiores en Lima» (la etiqueta del hero; la frase grande pasa a `<p>` con las mismas clases)
  - Tipo de página: `WebPage`
  - Aviso: el H1 del diseño «Espacios que inspiran» no nombra el tema
- **Notas de página:**
  - título SEO "Inicio | Empresa"
  - sin meta descripción en el diseño
- **Estado:** pendiente
```

`SEO` (for `wp-seo`): sub-bullets, two spaces. `H1`: the visible text that is the page's only `h1` and where it comes from; it must name the topic of the page (what someone would search: "Psiquiatría", "Depresión", the person's name), not a slogan. When the design's `h1` is a phrase, **never change the design or the structure**: propose an already visible text (eyebrow, label, name, breadcrumb's last item) as the `h1`, the phrase becomes a `<p>` with the same classes, and write `Aviso:` with the design's `h1` until the user agrees. `Tipo de página`: the schema.org type of the page: `WebPage`, `ProfilePage` (a person's profile), `CollectionPage` (a list), `AboutPage`, `ContactPage`, `MedicalWebPage` (a health condition or treatment)… Optional, when the page is about something with its own data: `Entidad: \`Person\` (jobTitle \`campo\`, knowsAbout taxonomía \`tax\`)` (a person is `Person`, never `Physician`, which is a practice), `Título:` (a Yoast title template for a detail, list or taxonomy: `%%title%% %%sep%% %%cf_<campo>%% %%sep%% %%sitename%%`), `Descripción:` (the field for the fallback meta description), `Preguntas:` (the repeater with visible questions and answers, only when the page shows them). The full format is in `wp-seo`'s `references/spec-seo.md`. `check.mjs` warns when the line or its `H1`/`Tipo de página` is missing and while an `Aviso` stays.

`Notas de página`: a list, one note per indented line under the label (the design's SEO title and description, `noindex`, animations; the `h1` goes in `SEO`, anything that affects the whole page). No acceptance criteria here: those are in `_shared.md`. `check.mjs` warns about a long single-line paragraph. `Resumen`: what the page is about and what the visitor does there, in one or two sentences. `Skills usadas`: `ninguna` or the skills the sections delegate to.

`Tipo`: `estática`, `listado`, `detalle` or `global` (only the `opciones` spec, for what repeats on every page). `Contenido`: `ninguno` for a static page; for a list or detail, the name of a row of the "Contenido dinámico" table in `_shared.md` (`check.mjs` verifies it). `Grupo ACF`: the name of the page's field group. `Ubicación`: its location rule, in plain words (`página de inicio (front page)`, `página de entradas (posts page)` for the blog list, `plantilla <archivo>`, `página de opciones: <nombre>`, `tipo de contenido = <contenido>`, or `ninguna` with `Grupo ACF: ninguno` for a page with no fields of its own: login, account, cart, checkout). `init.mjs --page` fills all four with defaults you adjust. A 1.0 spec without them still validates, with a warning.

`Página WP` (optional): which WordPress page wp-acf creates for this spec. Without it, a static page is created with the spec's slug, except when its template is under `woocommerce/` (WooCommerce creates cart, checkout and account itself). `ninguna`: no page (a view of another page, such as the tabs of `/cuenta/` or `/administrador/`). `<slug>`: the page is created with that slug instead of the spec's; when several specs are views of one page, the main one says `Página WP: cuenta` and the others `ninguna`. Two specs cannot create the same slug.

`URL` (optional, list and detail only): the address of the content type when it is not its key. The list says `URL: /soluciones-de-sueno/` (archive) and the detail `URL: /soluciones-de-sueno/<slug>/` (each entry). wp-acf puts them in the content type's `has_archive_slug` and `rewrite.slug`; one segment, lowercase, digits and hyphens.

`Padre` (optional, `ninguno` when missing): the slug of another static spec this page hangs from, when the design nests it (a "Diseño web" page under "Servicios", a breadcrumb `Servicios › Diseño web`, a URL like `/servicios/diseno-web/`). wp-acf creates it as a child page, so its address becomes `/servicios/diseno-web/`. Only static pages that are not the home; `check.mjs` rejects a missing parent, a parent that is not static and cycles. `init.mjs --page … --parent servicios` writes it.

## Filters (lists only)

A `listado` spec says how its list is filtered, so wp-query can wire it without asking again. `init.mjs --type listado` adds these labels (with defaults) and an empty table; fill them from the design:

```markdown
- **Al filtrar:** sin recargar
- **Paginación:** números
- **Por página:** 12
- **Filtros en móvil:** panel
- **Estado:** pendiente

**Filtros**

| Filtro | Tipo | Fuente | Varios | Conteo | Vista |
|---|---|---|---|---|---|
| `categoria` | taxonomía | `categoria_producto` | sí (o) | dinámico | checkbox |
| `precio` | rango | `producto_ficha_precio` | no | — | deslizador |
| `material` | opciones | `producto_ficha_material` | sí (y) | fijo | chips |
| `fecha` | fecha | `post_date` | — | — | select de año |
| `q` | búsqueda | título y contenido | — | — | campo |
| `orden` | orden | reciente, az, `producto_ficha_precio` asc, `producto_ficha_precio` desc | — | — | select |
```

- `Al filtrar`: `sin recargar` (results change as soon as a filter changes) or `botón aplicar` (only when the visitor presses the button). `Paginación`: `números`, `cargar más`, `infinito` or `ninguna`. `Por página`: a number. `Filtros en móvil`: `igual` or `panel` (a drawer; the section says `Skill: wp-modal`).
- `Filtro`: the name in the URL (`?categoria=sillas,mesas&precio=100-300`), lowercase. Not a WordPress query var (`s`, `p`, `page`, `cat`, `tag`, `year`, `order`, `orderby`…), nor a taxonomy or content name: the search is `q`.
- `Tipo` and `Fuente`:

| Tipo | Fuente | Notes |
|---|---|---|
| `taxonomía` | a taxonomy of the content's row in "Contenido dinámico" (`category`, `post_tag` for the blog) | Hierarchical terms show nested when the design does. |
| `rango` | a `number` or `range` field of the detail spec | Min–max: slider or two inputs. |
| `opciones` | a `select`, `checkbox`, `radio`, `button_group` or `true_false` field of the detail spec | The options are the field's `Opciones: a, b, c`. |
| `fecha` | `post_date` or a `date_picker` field | Year, month or a range, as the design shows. |
| `búsqueda` | free text (what it searches) | One per list. |
| `orden` | the options, comma separated: `reciente`, `antiguo`, `az`, `za`, `relevancia` or `` `campo` asc/desc `` | One per list. |

- `Varios`: `no`, `sí (o)` (any of the chosen values) or `sí (y)` (all of them). Only `taxonomía` and `opciones`; a `true_false` field is always `no`. Different filters always combine with "and".
- `Conteo`: `ninguno`, `fijo` (the total of each option) or `dinámico` (how many results each option would give with the other filters applied). Only `taxonomía` and `opciones`; follow the design (`Sillas (12)`).
- `Vista`: how the design shows it (checkbox, radio, select, chips, slider, two inputs, field). Required.

**A WooCommerce shop** (`Origen: woo`, `Filtros de tienda: sí`) uses the same table with these sources. Products have no ACF fields of the project, so there is no detail-spec field to point at:

| Tipo | Fuente in a shop |
|---|---|
| `taxonomía` | `product_cat`, `product_tag` or an attribute `pa_<name>` (also the taxonomies listed in the content's row) |
| `rango` | `` `precio` `` (WooCommerce's price) |
| `búsqueda` | free text |
| `orden` | the usual keywords plus `popularidad`, `valoracion` and `` `precio` `` asc/desc |
| `opciones`, `fecha` | not available: use an attribute |

The filter names cannot be `orderby`, `min_price`, `max_price` or `rating_filter` (WooCommerce's own variables, which keep working beside them). With `Filtros de tienda: no` the table is not needed.

`check.mjs` validates all of it against `_shared.md` and the detail spec. A list without the table only warns (specs written before 1.6.0).

## Section block

```markdown
## Sección: hero

- **Origen:** `index.html` líneas 14-39
- **Destino:** `template-parts/pages/home/hero.php`
- **Grupo:** `home_hero`
- **Skill:** ninguna
- **Comportamiento:** el botón lleva a la sección contacto; la imagen se recorta con `object-cover` (relación 16:9); en móvil el texto va sobre la imagen
- **Indicaciones del diseño:**
  - el slider avanza solo cada 5 segundos.
  - el botón lleva a /contacto.
- **Estado:** pendiente

**Campos ACF**

| Campo | Tipo | Descripción | Valor actual | Requerido |
|---|---|---|---|---|
| `home_hero_titulo` | text | Título principal de la portada. Se muestra en grande sobre la imagen. | Hacemos crecer tu negocio | sí |
| `home_hero_imagen` | image | Imagen de fondo del hero. Se recorta para llenar el bloque. Recomendado: hasta 2000 px en el lado más largo, horizontal. | — | sí |
| `home_hero_boton` | link | Botón principal: texto y destino | Cotizar | no |

**Criterios de aceptación**

- [ ] Cumple los criterios comunes de `_shared.md`
- [ ] La imagen se recorta con `object-cover` sin deformarse en móvil
```

## Rules

- `Origen` points to the file and lines of the design; `Destino` to the file(s) in the theme (comma-separated if there are several, relative to the theme root).
- `Grupo`: the `group` field of the section (`<page>_<section>`, unique in the theme) or `ninguno` when the section has no fields. Every field of the table starts with it.
- `Indicaciones del diseño` (only with a Figma source whose `enlaces/` has notes for the section): the user's notes, copied word for word, one per indented line. They win over what the design shows; apply them in `Comportamiento`, the fields and the criteria. The user's page notes go the same way into `Notas de página`. `check.mjs` warns when one is missing and fails when the page is `aprobado` or `aplicado`. See "The user's notes" in [fuente-figma.md](fuente-figma.md).
- `Skill`: `ninguna`, `wp-form`, `wp-modal`, `wp-accordion`, `wp-helper`. A section with a skill has no markup of yours: `Comportamiento` says what the skill must do (recipients, trigger, motion).
- `ACF` (optional, written by `wp-acf`, not by you): `pendiente` or `conectado`. `conectado` means the section template reads its fields from ACF and the text now lives in the initial load (`inc/acf/seed/`), so `check.mjs` stops comparing "valor actual" with the template for that section.
- `Query` (optional, written by `wp-query`, only in a `listado` or `detalle`): `pendiente` or `conectado`. `conectado` means the section shows the real query (the loop, the filters, the pagination or the related items) instead of the design's sample items.
- `Estado` of each section: `pendiente`, `aprobado`, `descartado`, `aplicado`. The page's `Estado` and its row in `_index.md` must match.
- "Campos ACF" lists every text, image, link and repeated group of the section. A static section (a divider) has a header-only table. Value `—` for images and links.
- Criteria are verifiable by a command or by looking at the page. The common set is written once in "Criterios comunes" of `_shared.md`; the section starts with the line "Cumple los criterios comunes de `_shared.md`" and adds only its own. Do not copy the common set: `check.mjs` warns when three or more are repeated.
- Elements kept out of the page (cookie banners, chat widgets) go in the summary's notes, not as blocks.
