# Keyword research and the inventory

Goal: one focus keyphrase per indexable page, the title, the description and the H1 that go with it, approved by the user. It also answers the client's "matriz de palabras clave".

## Process

1. **List the pages**: the sitemap of the local site (or `_index.md`) and the content types (one row per important item: each profile, each service; one row for the template when there are dozens of similar items).
2. **Seeds** per page: what the page offers in the words a customer uses, plus the place for local businesses ("psiquiatra en lima", "abogado laboral arequipa").
3. **Suggestions** (optional support): `node <skill>/scripts/keywords.mjs --frases "seed one, seed two" --hl es --gl pe [--expandir]`. It asks Google's and Bing's autocomplete (unofficial endpoints, only the phrases are sent). If it warns that a source failed or returns nothing, continue without it.
4. **Web search** (always): search each main seed and look at related searches, "people also ask", and the titles and H1s of the first competitors. Prefer phrases with clear intent (service + place, problem + treatment) over generic ones. Do not invent search volumes: without a tool with real data, say "interest seen in suggestions and competitors". If the user gives a Search Console or Keyword Planner export, use its real numbers.
5. **Assign** one phrase per page; two pages must not compete for the same phrase.
6. **Write** title (~60 characters: offer + search + brand), description (~155, unique, says what the visitor gets and invites to act) and the H1 (visible text that names the topic; see h1.md).

## `specs/seo/palabras-clave.md`

```markdown
# Palabras clave

Investigación: 2026-11-28. Fuentes: búsqueda web, autocompletado de Google y Bing.

| URL | Frase clave | Título | Descripción | H1 | Estado |
|---|---|---|---|---|---|
| `/especialistas/` | psiquiatras y psicólogos en lima | Psiquiatras y psicólogos en Lima - Marca | Conoce a nuestro equipo… | Especialistas | aprobado |
| `/especialistas/<perfil>/` (plantilla) | nombre + especialidad | — (plantilla de Yoast) | — (respaldo: biografía) | nombre corto | aprobado |
```

- One row per URL. A row for a template documents the pattern: put `—` in Título/Descripción (the Yoast template and the ACF fallback cover them); it is not applied to a post.
- The blog page (the posts page in Ajustes › Lectura) and the terms of a taxonomy that is indexed (`/<taxonomía>/<término>/`) are applied like any page. A term of a taxonomy with noindex shows as "No aplica": no row needed.
- `Estado`: `pendiente` until the user approves; only `aprobado` goes to `inc/seo/config.php` (`generate.mjs`) and then to Yoast (Herramientas › SEO del tema).
- Show the user the table, not the raw research; keep the research notes below the table or in `specs/seo/investigacion/`.
