# What `generate.mjs` writes

Everything goes in the theme's `acf-json/`, one file per item, named by its key (`group_…json`). ACF loads these files by itself; the engine imports them into the database so the admin can edit them (ACF's own "Sync").

## Keys

`<kind>_` + the first 13 hex characters of `sha1("wp-acf:<kind>:<name>")`. They depend only on the name, so generating again never changes them and no stored content is lost. `field_` keys use the full spec name (`home_hero_slides.imagen`), `group_` the page slug, `post_type_` the content name, `taxonomy_` the taxonomy key and `ui_options_page_` the page slug. The engine rebuilds the same field keys in PHP (`<prefix>_acf_key()`): the seed files only name fields.

`modified` changes only when the content changes, which is what makes ACF offer "Sync".

## Field groups

One `group_*.json` per page spec with the state asked for (`--states`, default `aplicado`).

- `title`: the page's `Grupo ACF`.
- `fields`: one `group` field per section (`name` = the section's `Grupo`, for example `home_hero`), skipping sections with `Grupo: ninguno` or `Estado: descartado`. Its subfields are the table rows: `home_hero_titulo` is the subfield `titulo`, which ACF stores as `home_hero_titulo`.
- A row `a_b_items` of type `repeater` with rows `a_b_items.titulo`, `a_b_items.imagen` becomes a repeater with those subfields (nested repeaters work the same, one dot per level). A `group` row works the same way. The repeater row must exist before its subfields.
- `instructions`: the row's description (it keeps the "Recomendado: …" text). `required`: the row's "Requerido". Nothing else limits the editor: no `maxlength`, no image size limits. The one exception is the rows of a repeater: if the description of the repeater row says `Máximo: 6` and/or `Mínimo: 2` (also `Máx. 6`, `Mínimo de 2`), the repeater gets `max: 6` / `min: 2` (0 = no limit). The text stays in `instructions`. A `0` maximum or a minimum above the maximum is an error; a number-less "máximo" in prose is not a limit; the words are ignored on any row that is not a `repeater` or a `relationship` (there they limit how many entries are chosen).
- `label`: the field name humanized in Spanish ("titulo_principal" → "Título principal"); the admin can rename it.
- **Admin screen** (`Pantalla ACF`, only the screen: field names, keys, `get_field()`, seeds and stored data are the same in both):
  - `pestañas` (Rank Math style): when the page has 2 or more sections, a `tab` field (`placement: left`, empty `name`, key `tab_` + hash of the section's group) goes before each section, labelled like the section; each section `group` has `layout: row` (label on the left, field on the right) and `wrapper.class: wpacf-seccion`, which the engine's admin CSS uses to hide the section title the tab already shows. A page with one section gets no tab, only `layout: row`.
  - `clásica`: the sections stacked, `layout: block`, no class (as up to 1.13.0).
  - Which one: `- **Pantalla ACF:** pestañas` or `clásica` in `specs/_shared.md` wins. Without it, a theme whose `acf-json/` already has field groups keeps what they have (a group with a top-level `tab` or the `wpacf-seccion` class = pestañas, otherwise clásica, with a warning on how to switch), and a theme without them (a new project) gets `pestañas`. Any other value is exit code `4`. Switching rewrites the group files, so `generate.mjs` reports them as conflicts: `--overwrite` them, then the engine syncs them.
  - `generate.mjs` returns `screen` and `screenSource` (`etiqueta`, `acf-json`, `nuevo`); `status.mjs` returns `screen`; `check.mjs` ignores the top-level tabs and warns when a group has the other screen.
- `location`, from the page's `Ubicación`:

| `Ubicación` in the spec | ACF location rule |
|---|---|
| `página de inicio (front page)` | `page_type == front_page` |
| `página de entradas (posts page)` | `page_type == posts_page` (the blog list page; the engine creates it and sets it in Settings > Reading) |
| `plantilla pages/template-x.php` | `page_template == pages/template-x.php` |
| `página de opciones: Ajustes del sitio` | `options_page == ajustes-del-sitio` (and the options page is generated) |
| `tipo de contenido = producto` | `post_type == producto` (`post` when the content's origin is `post`, `product` when `woo`) |
| `ninguna` (with `Grupo ACF: ninguno`) | no group: the page has no fields (login, account, cart) |

Any other text is an error: fix the spec. A page with `Grupo ACF: ninguno`, `Ubicación: ninguna` or no section with a group gets no `group_*.json`; saying `ninguna` while a section has a group is an error (its fields would be lost).

## Content types and taxonomies

From the "Contenido dinámico" table of `_shared.md`, only for contents used by a page that is being generated (its `Contenido`, its `Ubicación` or a `relationship` field that picks from it):

- Origin `cpt` → `post_type_*.json`: key = the content name (up to 20 characters, lowercase, digits, `_` or `-`), Spanish labels from the name (`producto` → Producto / Productos), `supports` title, editor and thumbnail, archive on, REST on, the taxonomies listed in the table. The editor can change labels, icon and supports in the ACF admin.
- The spec's `URL` sets the addresses: `URL: /soluciones-de-sueno/` in the list → `has_archive_slug`, `URL: /soluciones-de-sueno/<slug>/` in the detail → `rewrite.slug` (with `permalink_rewrite: custom_permalink`). It is read from every spec with that `Contenido`, whatever its state. Without it, the content's key is the address. An invalid URL is exit code `4`; `check.mjs` warns when the JSON has other addresses.
- Origin `post` (the blog) registers no content type; origins `woo` and `plugin` (a type a plugin registers, such as `curso`) are not generated, nor their taxonomies, but they work in `relationship`, `post_object` and `Ubicación` with the content's name as `post_type`.
- Each taxonomy named between backticks in the "Taxonomías" cell → `taxonomy_*.json` (hierarchical when the cell says "jerárquica"; `category` and `post_tag` are native and are not generated). The terms listed after the colon are the example terms: the seed file creates them.

## Options pages

Every `página de opciones: <Name>` in a `Ubicación` produces `ui_options_page_*.json` (`page_title` = the name, `menu_slug` = its slug, save button and message in Spanish, data in `options`). "Ajustes del sitio" is the top menu; the others become its submenus. Read their values with `get_field('<group>', 'option')`.

## `inc/acf/paginas.php`

The WordPress pages the engine creates: every static page (`Tipo: estática`) with the state asked for. The page whose template is `front-page.php` is `inicio` and becomes the front page; the others use their slug and `pages/template-<slug>.php`. Lists, details and the options spec are not pages. The file is regenerated whole each time, never a conflict.

- `Página WP: ninguna`: the spec is not a page (a view of `/cuenta/`, `/administrador/`).
- `Página WP: <slug>`: the page is created with that slug (`'slug' => 'cuenta'`); the key stays the spec's slug, so seeds (`'page'`) and menus (`'pagina'`) still name the spec. Two specs with the same final slug are exit code `4`.
- A template under `woocommerce/` (cart, checkout, thank-you) is not a page unless `Página WP` says a slug: WooCommerce creates those pages.

A page with `Padre: <slug>` gets `'padre' => '<slug>'` and is listed after its parent. The engine creates it under the parent (`/servicios/diseno-web/`); if a page with that slug already sits at the top level (made by an engine before 1.3.0), it is moved under the parent without touching its content, and the report says `ahora cuelga de <slug>`. A parent that is not generated with the same states (`--states`) or a cycle is exit code `4`.

## Conflicts

A file equal to the new one except for line endings (CRLF from git on Windows) is `unchanged`: not a conflict and not rewritten. A file in `acf-json/` that already exists and is different (usually saved from the ACF admin, which rewrites it) is a conflict: ask the user, then `--overwrite <file>` or `--skip <file>`. `orphans` lists JSON files that no spec produces; they are never deleted.
