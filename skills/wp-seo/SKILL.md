---
name: wp-seo
description: 'SEO and AI-search readiness (GEO) for a WordPress theme with Yoast SEO (Rank Math detected and audited), in three modes. Configure: Yoast title and description templates for every content type, archive and taxonomy (never the default "X Archive"), noindex for taxonomies without their own listing, author/date archives off, llms.txt on, applied from an admin screen that shows the change first and never overwrites manual edits; keyword research that fills Yoast''s focus keyphrase and leaves a URL/keyphrase/title/description/H1 inventory; schema from ACF added to Yoast''s graph for any business type (LocalBusiness subtypes, health, professional services: Person for people, FAQPage only for visible Q&A); one H1 that names the topic without changing the design; alt for photos of people; fallback meta description from ACF. Migrate: save old URLs before the switch, propose the old→new map, export it for the Redirection plugin (301, ignore & pass parameters), verify it and find domain-replacement leftovers. Audit: crawl the sitemap before delivery or closing a phase (local and production) and report ✅/⚠️/❌, with an optional plain-language client report (HTML/PDF). Use when the user says "SEO", "configura Yoast", "títulos SEO", "meta descripción", "schema", "datos estructurados", "palabras clave", "frase clave", "migración", "redirecciones", "301", "Search Console", "auditoría SEO", "revisión SEO", "GEO", "llms.txt", "antes de entregar", or a spec says `skill: wp-seo`. Runs after wp-acf.'
metadata:
  version: "1.1.0"
---

# wp-seo

A site can look finished and still fail on search: Yoast's defaults turn a custom post type archive into "Especialistas Archive - Site", every profile gets the same fixed title, the schema says nothing about the business, the H1 is an emotional phrase, old URLs die in a migration and a `contacto@www.dominio.com` slips in from the domain replacement. This skill makes those things right from the start, from what the theme already has: `design-import` specs (an **SEO** line per page and an **SEO** section in `_shared.md`), ACF fields (`acf-json/`) and the site options.

All the scripts print JSON, use the theme's prefix and never write outside the theme (`specs/seo/`, `inc/seo/`, `functions.php`, `CLAUDE.md`). Anything shown to the user is in Spanish, plain and short.

## Pick the mode

| The user wants | Mode |
|---|---|
| Set up SEO while building the theme (after `wp-acf`), "configura Yoast", titles, schema, keywords | **Configurar** |
| Move a site (new hosting, another platform, new domain), redirects, Search Console | **Migrar** |
| Check before delivery or before closing a phase, "revisión integral", the client asks what is wrong | **Auditar** |

Start every mode with `node <skill>/scripts/status.mjs` from the theme root: plugins, engine, config, specs with and without the SEO line, inventory, migration files, last audit, and `next`. Skip what is done.

## Configurar

1. **Spec lines.** Every page spec needs its **SEO** line and `_shared.md` its **SEO** section (format in [references/spec-seo.md](references/spec-seo.md)). If `design-import` already wrote them, review them; if not, write them with the user from the templates and the design. Ask the business type once (a schema.org type, as specific as possible: `MedicalClinic`, `Dentist`, `LegalService`, `AccountingService`, `Restaurant`, `Store`, `RealEstateAgent`… or `Organization` when there is no physical place). Read [references/schema.md](references/schema.md) for which page types and entities fit.
2. **H1.** For every template check that its single H1 names the topic of the page (what someone would search). When the design's H1 is a phrase ("La estabilidad es posible"), fix it structurally: an already visible text (the eyebrow, the label, the name) becomes the `h1` and the phrase becomes a `<p>` with the same classes. Never change the design or the visual structure. Patterns in [references/h1.md](references/h1.md).
3. **Keywords.** Research per page following [references/palabras-clave.md](references/palabras-clave.md): web search (related searches, competitors' titles, the local intent) plus `keywords.mjs --frases "…"` for autocomplete suggestions. That script is optional support: when it warns that a source failed, carry on with web search. Write `specs/seo/palabras-clave.md` (URL | Frase clave | Título | Descripción | H1 | Estado) and let the user approve rows. Only `aprobado` rows are applied.
4. **Install and generate.** `install.mjs --dry-run`, ask about conflicts, then `install.mjs`. If it lists `capaPropia` (the theme already adds schema or descriptions in its own files) or `colisiones` (same function names: PHP would stop), do not install on top: follow "Replacing a hand-made layer" in [references/schema.md](references/schema.md) and remove the old `require_once` in the same change. Then `generate.mjs --dry-run` and `generate.mjs`: it writes `inc/seo/config.php` (title templates, noindex, llms.txt, business data, page types, entities, FAQ sources, approved inventory). Fix every warning in the specs, not in the generated file.
5. **Templates.** Photos of people get `alt` "Foto de {nombre}" (`sprintf(__('Foto de %s', '<slug>'), $nombre)`); when the photo link repeats the name for screen readers, hide that link (`aria-hidden="true" tabindex="-1"`). Apply the H1 fixes from step 2.
6. **Apply.** Ask the user to open **Herramientas › SEO del tema** in the local admin, review the table (current → proposed) and press "Aplicar lo marcado". It never overwrites a value edited by hand unless they tick it on purpose. With Rank Math the screen is a manual checklist ([references/rank-math.md](references/rank-math.md)). Yoast settings that the screen does not cover are in [references/yoast.md](references/yoast.md) (site representation, social profiles).
7. **Check and audit.** `check.mjs` (static) and then `audit.mjs <local url>`; fix the ❌ before saying it is done.

Yoast only analyses the WordPress editor, not ACF fields or the template, so its traffic lights show false reds on ACF sites. Tell the user to trust the audit (the real HTML), not the dots.

## Migrar

Read [references/migracion.md](references/migracion.md). Ask once which case it is and write it in `specs/seo/migracion/_migracion.md`: **solo hosting** (same URLs, no redirects), **otra plataforma, mismo dominio**, **dominio nuevo**.

1. **Before the switch**: `redirects.mjs --capturar <old site>` saves its sitemaps and URL list. Old URLs are lost if they are not saved before; after the switch only partial sources remain (Search Console export `--gsc`, archive.org `--archive`, the 404 log `--csv404`, `site:` searches). Say so if the switch already happened.
2. `redirects.mjs --mapear --nuevo <new site>` proposes old → new in `mapeo.md`. Review it with the user; they approve rows.
3. Ask for the production domain of the new site (`_migracion.md`). `redirects.mjs --exportar` writes `redirection.json` (301, "Ignorar y pasar parámetros": without it links with `?utm_…` or `?fbclid=…` fell through to 404) and `pendientes-cuenta.md`. Before importing, check the redirects the site already has (an old catch-all rule can win) and import only once (a second import duplicates them).
4. **After the switch**: `redirects.mjs --verificar <site>` (each redirect with and without parameters) and `audit.mjs` on production. Look for domain-replacement leftovers: All-in-One WP Migration turned `contacto@dominio.com` into `contacto@www.dominio.com` (and into `@dominio.local` from production to local). The audit flags e-mails with `@www.` or `@….local` and the old domain; `.local` URLs of the local site itself are normal.
5. Account work (DNS, Search Console, Google Business Profile, Bing, the old platform) is the user's: hand them `pendientes-cuenta.md`.

## Auditar

`node <skill>/scripts/audit.mjs <url> [--target <theme>]` (read only: GET and HEAD, plus a POST to `xmlrpc.php` that only asks for its list of methods). Run it locally before delivery and on production after publishing. What it checks and how to read it: [references/auditoria.md](references/auditoria.md). Report in the chat as a short ✅/⚠️/❌ summary grouped by area, with the URLs of each ❌ and what to do. When the local site lags behind production, report differences as differences, not as failures of the skill.

The **client report is optional**: only when the user asks. Write the four blocks in plain language in `specs/seo/informe.md` and run `report.mjs [--marca "<cliente>"] [--pdf]` ([references/informe.md](references/informe.md)).

## Rules

- The specs are the source of truth. `inc/seo/config.php` is generated: change the spec and run `generate.mjs` again. The engine (`inc/seo/motor.php`, `schema.php`, `pieza.php`, `descripcion.php`, `admin.php`) is never edited per project; update it with `install.mjs --overwrite`.
- Schema is **added** to Yoast's graph (types appended, nodes added with stable `@id`), never replaced; an empty field prints nothing; WooCommerce's Product is never touched. `Physician` is a practice in schema.org: a professional is a `Person`.
- FAQPage only on the page where real questions with answers are visible (it can be a page that is not only FAQ); never for merely collapsed content and never the same block repeated across pages. Google stopped showing FAQ rich results in May 2026; the markup still describes the page to other search engines and AI assistants.
- Never change the design or the visual structure to fix SEO: change which visible element is the `h1`, the attributes or the metadata.
- Titles: what the page offers + what the person searches + brand, about 60 characters, never "Archivo". Descriptions: unique, about 155 characters.
- Do not block AI crawlers in `robots.txt` (GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot, Claude-SearchBot, Google-Extended) unless the user asks.
- Escape all output, start PHP files with `defined('ABSPATH') || exit;`, use the theme prefix, `pnpm` (never `npm`/`npx`) for anything the theme installs.

## Do not

- Do not touch accounts (Search Console, DNS, Google Business Profile, the old platform): leave the checklist.
- Do not write Yoast settings or post meta from a script or the database: the admin screen shows and applies them so the user sees each change.
- Do not overwrite a title, description or keyphrase someone wrote by hand without their explicit tick.
- Do not post, submit forms or change anything on a site while auditing or verifying: GET and HEAD only (the one exception is the read-only `system.listMethods` call to `xmlrpc.php`).

## Reference

- [references/spec-seo.md](references/spec-seo.md): the SEO line of a page spec and the SEO section of `_shared.md`.
- [references/yoast.md](references/yoast.md): what the admin screen sets, title templates, variables (`%%cf_…%%`), what stays manual.
- [references/schema.md](references/schema.md): the engine, business types, page types, entities, ids, FAQPage.
- [references/palabras-clave.md](references/palabras-clave.md): keyword research and the inventory.
- [references/h1.md](references/h1.md): one H1 that names the topic without changing the design.
- [references/migracion.md](references/migracion.md): the three cases, before/after, Redirection, leftovers.
- [references/auditoria.md](references/auditoria.md): every check, GEO and security, how to report.
- [references/rank-math.md](references/rank-math.md): equivalents when the site uses Rank Math.
- [references/informe.md](references/informe.md): the optional client report.
