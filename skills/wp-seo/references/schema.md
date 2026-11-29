# Schema (structured data)

Yoast already prints a graph: `WebSite`, `Organization` (`#organization`), `WebPage`, `BreadcrumbList`, `Article` for posts, images. Free Yoast does not read ACF fields and has no LocalBusiness. `inc/seo/schema.php` adds to that graph; it never replaces it.

Sources: https://developer.yoast.com/features/schema/api/ , https://schema.org , https://developers.google.com/search/docs/appearance/structured-data/local-business , …/profile-page .

## How the engine adds

| Hook | What it adds |
|---|---|
| `wpseo_schema_organization` | the business types (appended to `@type`), `telephone`, `email`, `address` (PostalAddress), `openingHoursSpecification`, `geo`, extra properties. What Yoast has (name, logo, sameAs) is kept. |
| `wpseo_schema_webpage` | the page types (`ProfilePage`, `MedicalWebPage`…), `mainEntity` (ProfilePage) or `about` pointing to the entity, and `FAQPage` + `mainEntity` with the questions. |
| `wpseo_schema_graph_pieces` | a piece (`Abstract_Schema_Piece`, Yoast's recommended way to add nodes) with the page's entity: `@id` `<permalink>#<type>`, `worksFor`/`provider`/`organizer` → `#organization`. |
| `rank_math/json_ld` | the same on Rank Math (business on `publisher`, type on `WebPage`, entity as a new node). Not tested on a real Rank Math site yet. |

Rules: an empty field prints nothing (Yoast drops a node that lacks required data); `@id`s are stable and never repeated; nothing on a WooCommerce product page (WooCommerce prints `Product`).

## Replacing a hand-made layer

A theme made before this skill may already add schema or descriptions in its own files (`inc/seo.php`, `inc/seo-schema.php`…). `status.mjs` and `install.mjs` list them as `capaPropia`, and `install.mjs` refuses (exit 2) when one of them declares a function with the same name as the engine (PHP would stop with "Cannot redeclare"). Never run both: the graph would get two `Person` or two `MedicalCondition` nodes for the same page.

1. Write the spec lines so the engine covers the same: compare the generated `inc/seo/config.php` with the old file (business types and fields, page types, entity properties, FAQ source, description fields).
2. In the same change: remove the old files' `require_once` from `functions.php` (the files can stay until the client approves), then `install.mjs` and `generate.mjs`.
3. Check the real page before and after (`audit.mjs`, or the JSON-LD of one profile, one detail, the FAQ page). Expected differences: the entity `@id` changes (`#especialista` → `#person`), list order may change (terms come sorted by name), and descriptions are cut at ~155 characters.

## Business type

From `_shared.md` › SEO › Tipo de negocio. Use the most specific true subtype; an array is allowed. Common ones:

| Business | Type |
|---|---|
| Clinic, medical centre | `MedicalClinic` (with `medicalSpecialty`) |
| Dentist, optician, pharmacy | `Dentist`, `Optician`, `Pharmacy` |
| Psychologist's or doctor's own practice | `MedicalBusiness` or `IndividualPhysician` (a practice, still an organization) |
| Law firm, accountant, notary | `LegalService` (or `Attorney`), `AccountingService`, `Notary` |
| Agency, consultancy, studio | `ProfessionalService` |
| Shop | `Store` or a subtype (`ClothingStore`…) |
| Restaurant, café | `Restaurant`, `CafeOrCoffeeShop` (`servesCuisine`, `menu` as Propiedades) |
| School, academy | `EducationalOrganization` or `School` |
| Hotel | `Hotel`, `LodgingBusiness` |
| Online-only company | `Organization` |

LocalBusiness wants `address` with `streetAddress`, `addressLocality`, `addressRegion`, `postalCode`, `addressCountry` (2 letters). Ask the client for the fields if the design only has one line of address; `design-import` documents split fields for local businesses.

## Page types and entities

| Page | Tipo de página | Entidad |
|---|---|---|
| Profile of a person (doctor, lawyer, teacher, team member) | `ProfilePage` | `Person` (`jobTitle`, `knowsAbout`, `hasCredential`, `sameAs`) |
| A health condition or treatment | `MedicalWebPage` | `MedicalCondition` (or `MedicalTherapy`) |
| A service | `WebPage` | `Service` (`serviceType`, `areaServed`) |
| Listing (team, services, blog) | `CollectionPage` | — |
| About us | `AboutPage` | — |
| Contact | `ContactPage` | — |
| FAQ page | `FAQPage` through `Preguntas` | — |

`Physician` and `IndividualPhysician` are organizations (a practice) in schema.org. For a professional use `Person` with `worksFor` the business; never mark a person as `Physician`. Google's ProfilePage guide uses `Person` as `mainEntity`.

`hasCredential` from a text field or repeater becomes `EducationalOccupationalCredential` (`credentialCategory: license`). `image` and `logo` accept ACF image fields.

## FAQPage

- Only where real questions **with their answers** are visible on that page (a page can have other content too).
- Questions shown in an accordion count (a closed `<details>` is still in the page). What does not count is collapsed content that is not questions and answers (a "ver más", specs, conditions).
- Not the same block on many pages: one page per block (`generate.mjs` warns).
- The text in the JSON-LD comes from the same field the page prints, so it never drifts.
- Google stopped showing FAQ rich results on 7 May 2026 for all sites. The markup is still valid schema.org: other search engines and AI assistants read what the page answers. It is cheap because it comes from the same field.
- When the page also has a `ProfilePage`, the profile keeps `mainEntity` and FAQPage is not added.
