# Audit

`node <skill>/scripts/audit.mjs <url> [--target <theme>] [--out <dir>] [--max 300] [--dominio-viejo dominio.com]`

Read only: GET and HEAD (plus one POST to `xmlrpc.php` that only asks for its list of methods), user agent `wp-seo-audit/1.0`, 4 requests at a time. A URL that answers 502, 503 or 504 is asked again twice (after 1 s and 3 s): Local WP can answer 502 "no live upstreams" for a few seconds when PHP is busy with the audit itself. Some hostings (SiteGround) reset the connection for agents that imitate a browser; if production answers "El sitio no responde" while the browser opens it, try `WP_SEO_USER_AGENT=<otro>` and `--concurrencia 2`. Run it on the local site before delivery and before closing a phase, and on production after publishing. With `--target` (or run from the theme root) it compares against the specs and the inventory; to audit a site without touching its theme (a site you only observe), pass `--out` to a folder outside it.

## What it checks

| Area | Checks | Level |
|---|---|---|
| Rastreo | sitemap URL that redirects or does not answer 200 (a 5xx that stays after the retries says so and suggests a lower `--concurrencia`); internal links that break with 4xx or a redirect loop (❌), that do not answer (5xx or no connection, ⚠️, counted apart from the broken ones) or that go through a redirect (⚠️); http/https and www variants → one 301 to one host (production) | ❌/⚠️ |
| Títulos y metadatos | missing or duplicate `<title>`; default plugin titles ("Archivo", "Archives"); length (more than 65 characters ⚠️, Google shows ~60); missing, duplicate, long (>165) or short (<50) description; `lang`; canonical missing or elsewhere; Open Graph title, description, image; page 2 with the same title | ❌/⚠️ |
| Encabezados | exactly one H1; H1 sharing no word with the title; H1 different from the inventory; repeated H1s | ❌/⚠️ |
| Imágenes | `alt` missing; `width`/`height` missing; weight > 300 KB (⚠️), > 1 MB or broken (❌) | ❌/⚠️ |
| Datos estructurados | invalid JSON-LD; repeated `@id`; no WebPage; a person typed `Physician`; with specs: business types on `#organization`, address, page types, entity, FAQPage. The page node is the `*Page` node whose `@id` is the URL or its canonical: on a post type archive Yoast prints `"@type": "CollectionPage"` alone, without `WebPage` | ❌/⚠️ |
| URLs de WordPress | one term of every public taxonomy (taken from the public REST API, since they are often not in the sitemap): default title and noindex as the config asks; search page with noindex; author archive (`/?author=1`) closed and not revealing the user; date archives; feed; page 2 of a listing indexable with its own canonical | ❌/⚠️ |
| Sitemap y robots | sitemap found; no noindex page in it; no other domain in it; robots.txt answers and declares the sitemap | ❌/⚠️ |
| IA (GEO) | robots.txt does not block GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot, Claude-SearchBot, Claude-User, Google-Extended, Bingbot, Googlebot; `llms.txt` exists | ❌/⚠️ |
| Seguridad | `/wp-json/wp/v2/users` lists users without a session (❌); `readme.html` published; `xmlrpc.php` answers `system.listMethods` with a list (a GET always answers 405, and the fault -32601 means it is off) | ❌/⚠️ |
| Restos de dominio | e-mails with `@www.` or `@….local` (❌), with every page where they appear ("en todas las páginas" when it comes from the footer or the business schema); the old domain (`--dominio-viejo` or `_migracion.md`) | ❌ |

## GEO (search with AI)

What makes a site readable and citable by AI assistants is mostly the same as classic SEO: content in the HTML (not loaded by JS), clear titles and H1, structured data that says what each page is, and crawlers allowed. Plus: `llms.txt` (Yoast), not blocking the AI bots above, and being in Bing (Bing Webmaster Tools), which several assistants use. `Google-Extended` only controls Gemini training/grounding, not Google Search.

## Security items

They are not SEO, but they show up in the same review and the client sees them: user enumeration (`/wp-json/wp/v2/users`, `/?author=1`), `readme.html`, XML-RPC. The fix for the theme is in `wp-vite-theme` (`inc/seguridad.php`): users endpoint closed without a session, author enumeration redirected, XML-RPC off with a filter to turn it back on. `readme.html` is deleted on the server.

## Reporting

In the chat, short and grouped by area: first ❌ with what to do and the URLs (up to 5, then "y N más"), then ⚠️, then one line of ✅. The full detail is in `<out>/<date>-<host>.md` and `.json`. When the local copy lags behind production, say which results may differ instead of calling them errors. The H1 check compares the H1 with the title without the brand (`og:site_name`, at the start or the end); a home whose title is only the brand can still be a false positive: explain it, do not hide it. Report file names use the local date.
