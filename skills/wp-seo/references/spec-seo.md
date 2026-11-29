# The SEO line of the specs

`design-import` writes these lines; `wp-seo` reads them (`generate.mjs`, `status.mjs`, `check.mjs`, `audit.mjs`). When a project has specs without them, add them with the user before generating.

## Page spec: `- **SEO:**`

In the page summary, after `Padre` and before `Notas de página`. Sub-bullets with two spaces:

```markdown
- **SEO:**
  - H1: «Dra. Mariela Linares» (`especialista_perfil_nombre_corto`)
  - Tipo de página: `ProfilePage`
  - Entidad: `Person` (jobTitle `especialista_perfil_cargo`, knowsAbout taxonomía `que_trata`, hasCredential `especialista_perfil_colegiaturas.registro`)
  - Título: %%title%% %%sep%% %%cf_especialista_perfil_cargo%% en %%sitename%%
  - Descripción: `especialista_sobre_biografia`
```

| Key | Required | What it is |
|---|---|---|
| `H1` | yes | The visible text that is the page's only `h1`, and where it comes from (field or WordPress title). It must name the topic. |
| `Tipo de página` | yes | schema.org type added to Yoast's `WebPage`: `WebPage` (nothing to add), `ProfilePage`, `CollectionPage`, `AboutPage`, `ContactPage`, `MedicalWebPage`, `ItemPage`… |
| `Entidad` | no | What the page is about, as its own node: a type and its properties in parentheses, separated by commas. `prop \`campo\`` reads an ACF field (`grupo_sub` or `grupo_repeater.sub` for each row), `prop taxonomía \`tax\`` the terms' names, `prop = \`valor\`` a fixed value. `name`, `url`, `image` (featured image) and `description` (the fallback below) come by default. |
| `Título` | no | A Yoast title template for this template's content type, archive or taxonomy (the Plantilla says which). Only for detail, archive or taxonomy templates; a single page's title goes in the inventory. |
| `Descripción` | no | ACF fields (in order) for the fallback meta description when Yoast's box is empty. `` `extracto` `` is WordPress' excerpt (written, or generated from the content), useful as the last option for posts. |
| `Preguntas` | no | The repeater with visible questions and answers for FAQPage: `` `grupo_preguntas.grupos.preguntas` (pregunta, respuesta) ``. Adds `FAQPage` by itself. |
| `Aviso` | no | When the design's H1 does not name the topic: which visible text is proposed as H1. `check.mjs` reports it until it is removed. |

The `Plantilla` label of the spec decides where it applies: `front-page.php` (home), `home.php` (posts page), `single-<type>.php`, `archive-<type>.php`, `taxonomy-<tax>.php`, `category.php`, `tag.php`, or a page template (`pages/template-faq.php`). `woocommerce/…` templates are skipped: WooCommerce prints its own product schema.

## `_shared.md`: `## SEO`

```markdown
## SEO

- **Tipo de negocio:** `MedicalClinic`
- **Datos del negocio:** `opciones_contacto`
- **Zona:** Lima, PE
- **Propiedades:** medicalSpecialty = `Psychiatric`; priceRange = `$$`
```

- **Tipo de negocio:** one or more schema.org types (backticks) added to Yoast's `#organization`. The most specific one that is true. `Organization` alone when there is no place customers visit.
- **Datos del negocio:** the options-page group with the contact data. Subfields are recognised by name: `telefono…`, `correo`/`email`, `direccion` (one text: "Calle 123, Distrito 15038" is split), or `calle`, `distrito`/`ciudad`, `region`, `codigo_postal`, `pais`; `horario` (repeater `dias`, `abre`, `cierra`); `mapa` (Google Map field).
- **Zona:** city or region and the 2-letter country code. Used for the address when there are no fields for them, and for local keywords.
- **Propiedades:** extra fixed properties of the business, separated by `;`.
- **Sin indexar** (optional): taxonomies that stay out of Google even if the design has a listing for them (`` `category` ``). Without it, a taxonomy is indexed only when the design has its own template (`taxonomy-<tax>.php`, `category.php`, `tag.php`).

The `opciones` spec (`Tipo: global`) has no SEO line: it is not a page.
