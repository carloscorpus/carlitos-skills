# Migration without losing rankings

Not every migration is the same. Ask once and write it in `specs/seo/migracion/_migracion.md` (`--capturar` creates it):

| Case | URLs change? | Redirects | Domain |
|---|---|---|---|
| **Solo hosting** (same site, new server) | no | none | same |
| **Otra plataforma, mismo dominio** (Wix, Squarespace, another CMS → WordPress) | yes | every old URL → its new page | same |
| **Dominio nuevo** | usually | every old URL on the old domain → same/new page on the new domain | changes |

## Before the switch (it cannot be done after)

- `redirects.mjs --capturar https://old-site` saves its sitemaps (`sitemaps/`) and every page URL (`urls-viejas.json`): from the sitemap or, when there is none, a bounded crawl.
- Ask the user for Search Console › Páginas › export (CSV) and pass it with `--gsc`: it has the URLs Google knows, including some not in the sitemap.
- Write the old titles and descriptions of the main pages in the inventory if they ranked well.

After the switch the old site is gone and only partial sources remain: Search Console (pages with traffic, 404 report), `--archive` (archive.org's list of captured URLs; a public service, only the domain is sent), Redirection's 404 log (`--csv404` with its CSV export) and `site:domain` searches. Say this clearly when the switch already happened.

## Map, approve, export

1. `redirects.mjs --mapear --nuevo <new site>` matches each old URL: same path (`igual`, no redirect), same last segment (`slug`), similar words (`parecida`) or `sin par`. It writes `mapeo.md`.
2. Review with the user: a `sin par` goes to the closest page (the section, never everything to the home page; a page that truly has no equivalent can stay 404/410). They set `Estado: aprobado`. Re-running `--mapear` keeps their edits.
3. `redirects.mjs --exportar` → `redirection.json`, the Redirection plugin's JSON format (Herramientas › Redirection › Importar/Exportar). Each redirect: 301, `match_data.source.flag_query: "pass"` (**Ignorar y pasar parámetros**), case and trailing slash ignored, no regex. The CSV import has no column for the query option: use the JSON.

Before importing, look at the redirects the site already has (Herramientas › Redirection): a catch-all rule from earlier work (`/post/(.*)` → `/blog/`) or WordPress' own guesses can answer before the new ones; remove or reorder them. Import **once**: importing the same file again duplicates every redirect. The file creates its own group, "Migración (wp-seo)" (it uses an id that Redirection does not have; id 1 is its default group and the name would be lost).

Ask for the production domain of the new site and write it in `_migracion.md` (`Dominio nuevo`); for "dominio nuevo" the old domain is what the audit looks for as a leftover.

Why "pass": links shared on social networks or campaigns carry `?utm_source=…`, `?fbclid=…`, `?gclid=…`. With Redirection's default "exact match", `/old?fbclid=x` does not match `/old` and lands on a 404. With "ignore & pass" it matches and the parameters reach the new page (analytics keeps the campaign). Also set it as the default in Redirection › Opciones for redirects added later.

Old sitemap paths (`/sitemap.xml` of the old platform) should redirect to the new sitemap index.

## After the switch

- `redirects.mjs --verificar https://site` requests every approved old URL without parameters, with `?utm_source=…` and with `?fbclid=…`: one 301, destination 200, the expected page, parameters passed. `porCausa` groups the failures and `next` says what they mean (everything answers 200: the DNS still points to the old site or nothing was imported; everything 404: not imported or the group is disabled; only the variants with parameters: "Ignorar y pasar parámetros" is missing).
- `audit.mjs https://site` on production.
- **Domain-replacement leftovers.** All-in-One WP Migration (and search-replace tools) rewrite the domain everywhere, including inside e-mail addresses: production → local turned `contacto@dominio.com` into `contacto@dominio.local`, and local → production into `contacto@www.dominio.com`. Search the HTML (the audit does) and the options for `@www.`, `@….local` and the old domain; fix the field, not the template. `.local` URLs of the local site itself are normal and not flagged.
- Watch Redirection's 404 log for a few weeks and add what still arrives.

## Accounts (the user does it)

`--exportar` writes `pendientes-cuenta.md`: DNS and HTTPS (one canonical host, one 301), Search Console (property, new sitemap, request indexing; "Cambio de dirección" for a new domain), Bing Webmaster Tools (import from Search Console; several AI assistants rely on Bing), Google Business Profile ("Sitio web" button), social links, and keeping the old platform until redirects are verified. Search Console messages like "Página con redirección" or "Excluida por la etiqueta noindex" are expected after a migration.
