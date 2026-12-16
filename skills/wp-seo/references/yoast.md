# Yoast SEO settings

Checked against Yoast SEO 28.9 (`inc/options/class-wpseo-option-titles.php`, `class-wpseo-options.php`) and the developer docs: https://developer.yoast.com/customization/apis/metadata-api/ , https://yoast.com/help/list-available-snippet-variables-yoast-seo/ . Needs Yoast SEO 25.3 or later (llms.txt).

## What Herramientas › SEO del tema sets

`generate.mjs` writes the proposals into `inc/seo/config.php`; the admin screen compares them with the site and applies the ticked rows with `WPSEO_Options::set()` (never `update_option` on the raw array, so Yoast's validation and its option watchers run; enabling `enable_llms_txt` this way schedules and writes the file).

| Key (`wpseo_titles`) | Proposed | Why |
|---|---|---|
| `title-<type>` | spec `Título` of `single-<type>.php`, else `%%title%% %%page%% %%sep%% %%sitename%%` | Every content type has its own template. |
| `title-ptarchive-<type>` | spec `Título` of `archive-<type>.php`, else `%%pt_plural%% %%page%% %%sep%% %%sitename%%` | Yoast's default is `%%pt_plural%% Archive …`, translated as "Especialistas archivo". Only when the type has an archive. |
| `noindex-ptarchive-<type>` | `false` | The listing is a real page. |
| `title-tax-<tax>` | spec `Título` of `taxonomy-<tax>.php`, else `%%term_title%% %%page%% %%sep%% %%sitename%%` | Default is `%%term_title%% Archives …`. |
| `noindex-tax-<tax>` | `true` when the design has no listing for it (`taxonomy-<tax>.php`, `category.php`, `tag.php`) | A taxonomy without its own page only makes thin, duplicate pages. noindex also removes it from Yoast's sitemap. |
| `display-metabox-tax-<tax>` | same as the listing | No SEO box where it does nothing. |
| `disable-author` | `true` | One-author sites: the author archive duplicates the blog and shows the admin's user name. |
| `disable-date` | `true` | Date archives duplicate the blog. |
| `wpseo` › `enable_llms_txt` | `true` | `/llms.txt`, a summary for AI assistants (Yoast › Ajustes › Funciones del sitio › Herramientas de IA). |
| Inventory rows | `_yoast_wpseo_focuskw`, `_yoast_wpseo_title`, `_yoast_wpseo_metadesc` of the post (also the posts page of Ajustes › Lectura, which `url_to_postid()` does not find); for an archive URL, `title-ptarchive-…` / `metadesc-ptarchive-…`; for a term URL, the term's `focuskw`, `title` and `desc` | From `specs/seo/palabras-clave.md`, `aprobado` rows. Yoast rebuilds its index when a `_yoast_wpseo_*` post meta changes. A term is written with one `WPSEO_Taxonomy_Meta::set_values()` per term with everything the term already has plus the ticked values (Yoast rebuilds the whole term record on every save from what it receives, so saving one value at a time would empty the others, the canonical and the social fields) and then the screen asks Yoast's `Indexable_Term_Watcher::build_indexable()` to rebuild that term, since saving the option alone does not. A term of a taxonomy with noindex (or not public) shows as "No aplica". |

Notes:
- A content type whose archive is turned off in PHP (`has_archive => false` in a `register_post_type_args` filter) still gets `…-ptarchive-…` proposals from `acf-json/`; the screen shows them as "No aplica" and never writes them. Same for a taxonomy made non-public in PHP.
- `_shared.md` › SEO › `Sin indexar` forces `noindex` for a taxonomy even if the design has a listing for it (a project decision, such as blog categories).
- For an archive URL, a title or description in the inventory wins over the spec's `Título` (the inventory is per URL and approved by the client). Yoast has no focus keyphrase for archives: that column is documentation only.

"Never overwrite manual edits": a row comes ticked only when the current value is Yoast's default, empty or the value this screen applied last (saved in the option `<prefix>_seo_aplicado`). Anything else is shown as "Editado a mano" and needs an explicit tick.

## Variables for title templates

| Variable | Gives |
|---|---|
| `%%title%%`, `%%sitename%%`, `%%sep%%`, `%%page%%` | post title, site title, separator, "Página 2 de 4" (keep `%%page%%` on archives so page 2 has a different title) |
| `%%pt_single%%`, `%%pt_plural%%` | the content type's labels |
| `%%term_title%%`, `%%ct_<tax>%%` | the term name; the post's terms of `<tax>` |
| `%%cf_<meta_key>%%` | a custom field by its meta key |

ACF stores a subfield of a group as `<group>_<sub>`: the field `especialista_perfil_cargo` of the specs is exactly the meta key, so `%%cf_especialista_perfil_cargo%%` works. Fields inside repeaters and image fields do not.

Title pattern: what the page offers + what the person searches + brand ("Psiquiatras en Lima: consulta presencial y online - Marca"). Profiles: full name + specialty. Local searches include the place.

## Still manual in Yoast (tell the user)

- Ajustes › Representación del sitio: organization (not person), name, logo, social profiles (`sameAs`). The schema engine adds to that node; without "organization" there is no `#organization` to add to.
- Ajustes › Funciones del sitio: keep XML sitemaps on; llms.txt page selection if they want to choose pages.
- Ajustes › Optimización del rastreo (optional): remove `X-Pingback`, generator, feeds the site does not use.
- Herramientas › Optimizar datos SEO after a bulk change (or `wp yoast index` if they use WP-CLI).

## Yoast's traffic lights

Yoast analyses only the WordPress editor content. On ACF sites the text lives in fields and templates, so readability and keyphrase checks show false reds ("keyphrase not in the first paragraph", "text too short"). They do not measure the page Google sees. The audit (`audit.mjs`) reads the real HTML.
