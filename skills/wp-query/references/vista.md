# The view contract

The template keeps the design's HTML. It replaces fixed sample data with the engine's data and keeps the zones that change when filtering.

## Zones

| Zone | Element | Required |
|---|---|---|
| `data-query="filtros"` | the `<form method="get">` with the filters | when the list has filters |
| `data-query="resultados"` | the grid or list of items, including the empty state | always |
| `data-query="paginacion"` | the wrapper of `<prefix>_query_pagination()` | unless `Paginación: ninguna` |
| `data-query="total"` | the "N resultados" text (`aria-live="polite"`) | recommended |

## Helpers (`<prefix>` is the theme prefix)

| Helper | Returns |
|---|---|
| `<prefix>_query_filters()` | `[clave => filter]` of the current list. Each filter has `clave`, `name` (`categoria[]` when it takes several values), `tipo`, `vista`, `etiqueta` (the taxonomy's name if the spec gives none), `varios`, `valor` and `opciones`. Each option has `valor`, `etiqueta`, `conteo` (null without counts), `marcada`, `desactivada`, `url` (toggles it) and `hijos` (nested terms). A range adds `min`, `max` and `names` [`min`, `max`]; a date adds the years with content as `opciones` and `names` [`desde`, `hasta`]. |
| `<prefix>_query_filter('precio')` | one filter of the above, or null |
| `<prefix>_query_active()` | the active filters as chips: `filtro`, `etiqueta`, `url` that removes it |
| `<prefix>_query_reset_url()` | the list without filters (the form's `action` and the "Limpiar" link) |
| `<prefix>_query_total()` | `['numero' => 12, 'texto' => '12 resultados']` |
| `<prefix>_query_pagination($args)` | prints `<nav aria-label="Paginación">`: numbers, or one "Cargar más" link (`data-query-mas`) for `cargar más` / `infinito`. `$args`: `prev_text`, `next_text`, `more_text`, `class` |
| `<prefix>_query_related($post, $n)` | a `WP_Query` with related items; call `wp_reset_postdata()` after the loop |
| `<prefix>_query_is_filtered()` | true when any filter, search or sort is active |

## Pattern

```php
<form method="get" action="<?php echo esc_url(demo_query_reset_url()); ?>" data-query="filtros">
    <?php $categoria = demo_query_filter('categoria'); ?>
    <fieldset>
        <legend><?php echo esc_html($categoria['etiqueta']); ?></legend>
        <?php foreach ($categoria['opciones'] as $opcion) : ?>
            <label class="chip">
                <input type="checkbox" name="<?php echo esc_attr($categoria['name']); ?>" value="<?php echo esc_attr($opcion['valor']); ?>"
                    <?php checked($opcion['marcada']); ?> <?php disabled($opcion['desactivada']); ?>>
                <?php echo esc_html($opcion['etiqueta']); ?>
                <?php if ($opcion['conteo'] !== null) : ?><span>(<?php echo esc_html((string) $opcion['conteo']); ?>)</span><?php endif; ?>
            </label>
        <?php endforeach; ?>
    </fieldset>
    <button type="submit">Aplicar</button>
</form>

<p data-query="total" aria-live="polite"><?php echo esc_html(demo_query_total()['texto']); ?></p>

<div data-query="resultados">
    <?php if (have_posts()) : ?>
        <?php while (have_posts()) : the_post(); ?>
            <?php get_template_part('template-parts/components/producto-card', null, ['id' => get_the_ID()]); ?>
        <?php endwhile; ?>
    <?php else : ?>
        <p>No hay productos con estos filtros. <a href="<?php echo esc_url(demo_query_reset_url()); ?>">Limpiar filtros</a></p>
    <?php endif; ?>
</div>

<div data-query="paginacion"><?php demo_query_pagination(); ?></div>
```

- The card component keeps receiving its data in `$args`: build the same array from the current post (title, link, image, ACF fields) instead of the fixed sample arrays.
- Write each control with the design's classes and the helper's data; a filter the design shows as a select stays a select.
- `Al filtrar: botón aplicar` keeps a submit button. With `sin recargar` the button can be visually hidden, but it stays in the form so the list works without JavaScript.
- `Filtros en móvil: panel`: the form goes inside the `wp-modal` drawer of the spec; it is the same form, not a copy.
- The empty state is inside `resultados`, with a link to `<prefix>_query_reset_url()` when the design has one.

## Without reload (`src/js/modules/query.js`)

The main JS imports the module only on pages with `[data-query="resultados"]`. It needs nothing from the template beyond the zones; the list's settings (`Al filtrar`, `Paginación`) come in `<script id="wp-query-config">`, printed by the engine.

- **Filtering.** With `Al filtrar: sin recargar`, any change in the form loads the new URL; a search, number or range field waits 300 ms after the last key. With `botón aplicar`, only submitting does. Empty values, `paged` and a range end equal to its input's `min`/`max` are left out of the URL; several values become `categoria=sillas,mesas`.
- **The request.** The list's URL plus the engine's reserved parameter `_wpq=1`, with the header `X-WP-Query: 1` and `cache: 'no-store'`. The engine renders the page with its normal template and answers JSON with the HTML of every `data-query` zone (see "Page caches" below). The module replaces each zone it receives (any name, not only the four of the table), keeps the focus and the caret of the field being typed in, sets `aria-busy` on `resultados`, updates the title and the `<head>` data (below) and announces the new total. A response that is HTML (a page cache) is read the same way; any error opens the URL as a normal page.
- **The `<head>`.** When the URL changes (filter, pagination, category or tag, back button), the canonical, `robots`, `description`, `og:title`, `og:description`, `og:url`, `og:image` (and its details), `twitter:title`, `twitter:description` and `twitter:image` become those of the new page: changed, created if missing, removed if the new page does not have them (Yoast prints no canonical on `noindex` pages). The engine reads them from the page's own `<head>`, so they work with any SEO plugin or none. "Load more" and infinite scroll do not change the URL, so they leave the title and the `<head>` alone. A theme with its own canonical fix on `wp-query:update` must remove it: it runs after the engine and overwrites its value. `rel="prev/next"` and JSON-LD are not updated (only search engines read them, from the server).
- **History.** Each filter is a new history entry (typing replaces it). The back button reloads the zones of that URL.
- **Links.** Links inside a zone (chips, "Limpiar", pagination numbers) load without reload; links inside `resultados` (the cards) and links with `data-query-ignorar` are normal links. A pagination number scrolls to the results (instantly with `prefers-reduced-motion`).
- **Load more / infinite.** The `data-query-mas` link of `<prefix>_query_pagination()` appends the next page's items. When the grid is an inner element of the zone, mark it `data-query-items` (the items are its children); otherwise the zone's children are the items. `cargar más` moves the focus to the first new item; `infinito` loads when the link comes into view and keeps the link as a fallback.
- **Event.** After each update `document` receives `wp-query:update` (`detail`: `url`, `total`, `zonas`), for example to close the mobile filters drawer or re-run an animation.

## Page caches

Many page caches (on the server, the CDN or a plugin) keep one copy per URL and ignore or drop a custom `Vary`. If the partial request used the same URL as the page, the first request after a purge could store the JSON, and every visitor of that URL would then see JSON instead of the page (or the JS would get the cached HTML). So the partial request has a URL of its own:

- **The JS** asks for `<list URL>&_wpq=1` (`?_wpq=1` without other parameters), keeps the `X-WP-Query: 1` header and fetches with `cache: 'no-store'`, so the browser cache does not keep the JSON either.
- **The parameter is never seen.** It never goes to the address bar (`pushState`/`replaceState`), to the JSON's `url`, to the pagination links, to the form's `action`, to the canonical, to the chips' links or to `<prefix>_query_url()`. It is not a filter: filter names start with a letter and the engine only reads the filters of the definition. The engine also removes it from the links WordPress builds from the request's URL (`get_pagenum_link`, `paginate_links`) and, as a safety net, from every `href` and `action` of the zones.
- **The engine** treats a request as partial **only** when it has `_wpq`, and answers with `Cache-Control: no-store, no-cache, must-revalidate, max-age=0, private` (`nocache_headers()`), `X-Robots-Tag: noindex`, `Vary: X-WP-Query` and `DONOTCACHEPAGE` (cache plugins honor it). Those headers are an extra defense; the real one is the URL.
- **The header alone is not enough.** A request to the list's normal URL with `X-WP-Query: 1` and no `_wpq` gets the page's HTML, like any visitor. Until 1.2.2 the engine accepted the header alone (for an older JS): anyone could ask the normal URL with it and get JSON, and a cache that ignores `Vary` and `Cache-Control` would serve that JSON to every visitor. The safety of the page must not depend on the hosting's cache. An older JS (header only) still works: it receives the HTML and reads the zones from it with `DOMParser`; without zones it opens the URL as a normal page. The normal page no longer sends `Vary: X-WP-Query`, because its answer no longer changes with the header.
- **Someone opens a `_wpq` URL by hand:** they get that same JSON, with `noindex` and `no-store`. It is not redirected to the clean URL, because telling the JS from a person would mean trusting the header again, which is exactly what some caches and proxies drop; and no link of the site carries the parameter, so nothing leads there.
- Without JavaScript nothing changes: the form is a normal GET to the clean URL and the pagination is normal links.

### Check it in production

After updating the engine, run `pnpm build`, deploy and **purge the page cache** (the server's, the CDN's and the plugin's). Then, with the URL of a list (`https://site/list/`, an invented parameter so the URL is new to the cache):

```bash
# 1. Purge the cache. Then the request the JS makes (parameter + header):
curl -s -D - -o /dev/null -H "X-WP-Query: 1" "https://site/list/?prueba=1&_wpq=1"
#    Expect: Content-Type: application/json, Cache-Control with no-store and private,
#            X-Robots-Tag: noindex, Vary: X-WP-Query.

# 2. The clean URL must still be the page:
curl -s -D - "https://site/list/?prueba=1" | head -n 40
#    Expect: Content-Type: text/html and the page's HTML (<!doctype html>), not {"ok":...}.

# 3. The header alone (as an older JS did, or anyone with curl) on the normal URL, on a new URL:
curl -s -D - -H "X-WP-Query: 1" "https://site/list/?prueba=2" | head -n 40
#    Expect HTML: Content-Type: text/html and <!doctype html>, never {"ok":...}. The header alone is not partial.
curl -s -D - "https://site/list/?prueba=2" | head -n 40
#    Expect HTML again (the copy a cache may have kept is the page).
```

Then open `https://site/list/?prueba=1` in the browser (and reload): it must show the page. Filter, clear the filters and paginate: the address bar never shows `_wpq`.

If step 3 shows JSON, the engine installed is 1.2.2 or older (`install.mjs --check` and `status.mjs` warn about it) or the cache still holds a copy from before the update: update the engine, purge the cache and repeat with a new `prueba` value.
