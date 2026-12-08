# Skill chain

`specs/_index.md` ends with a "Cadena de skills" section: where the theme stands in
design-import → wp-helper → wp-acf → wp-query → wp-woocommerce → wp-seo → wp-manual. It is computed from the theme and the specs by `scripts/cadena.mjs`, never written by hand.

```
node <skill>/scripts/cadena.mjs [--target <dir>] [--specs specs] [--skills-dir <dir>] [--write]
```

- Without `--write` it only reads and prints the JSON (`rows`, `specs`, `warnings`, `block`).
- `--write` puts the table between `<!-- design-import:cadena:inicio -->` and `<!-- design-import:cadena:fin -->` (without markers it appends the section at the end). It changes nothing outside the markers, keeps the BOM and the line endings of the file, and does not write when nothing changed.
- `--skills-dir` says where the other skills are (default: the folder that holds design-import). A skill that is not there is `no detectable`, unless it does not apply.
- Exit codes: `0` ok, `1` usage, `2` it cannot write safely (broken or repeated markers, file not UTF-8: fix by hand), `3` `_index.md` changed while writing or could not be renamed (run it again).

Run it with `--write` after working with any skill of the chain. `status.mjs` adds one line to `next` when the section is missing, stale or broken, and `check.mjs` warns when it is stale or broken (no warning when there is no section).

## States

Each skill is evaluated in this order. The first match wins:

1. `no aplica`: the specs could be read, the scope of `_shared.md` is approved and they say the project does not need it. This wins even if the skill is not installed.
2. `no detectable`: the skill is not installed, the specs its rule needs are missing, or they could not be read (a missing state, a broken row of `_index.md`, a state that differs from `_index.md`). The "Falta" column says which.
3. `hecho`: every check of its row holds, and only those ("Qué se comprobó" lists them).
4. `en curso`: some hold.
5. `pendiente`: none hold. When the place being checked is not certain (a theme without the wp-vite-theme structure), it is `no detectable` instead.

## What counts

- **Page spec**: a row of `_index.md` whose `Plantilla` is a `.php` file of the theme. Anything else (data, a plugin, emails, content without a template) is a **documentary spec**. A Figma or folder source changes nothing. A documentary spec never keeps a skill `en curso`. In `pendiente` or `aprobado` it is counted in design-import's "Falta" ("1 spec documental aprobado sin aplicar"); in `aplicado` or `descartado` only in "Qué se comprobó".
- Files in `specs/` that are not in `_index.md` are not read. Pages and sections in `descartado` do not count.
- **wp-acf** counts the sections with a `Grupo` other than `ninguno` (forms, modals, accordions and dividers without a group do not count), as wp-acf's `check.mjs` does.
- **wp-query** counts the `listado` pages; a WooCommerce shop without a "Filtros" table does not count, as wp-query's `status.mjs` does. A `detalle` does not count: wp-query only touches it when it shows related items.

## Rules per skill

| Skill | No aplica | Hecho |
|---|---|---|
| design-import | never | `_shared.md` approved and every page `aplicado` |
| wp-helper | never | `*_image` and `*_link` functions in `inc/` |
| wp-acf | no section has a group and no page is `pendiente` | `inc/acf/runner.php` and its `require`, `acf-json/*.json`, every counted section `ACF: conectado` |
| wp-query | no counted listing | `inc/query/motor.php` and its `require`, every listing with a `Query: conectado` section |
| wp-woocommerce | no content has `Origen: woo` | `inc/woocommerce/base.php` and its `require`, no `woo:` marker left in `woocommerce/**/*.php` |
| wp-seo | never | `inc/seo/motor.php` and its `require`, `inc/seo/config.php`, at least one `.md` in `specs/seo/auditoria/` (it does not check that the config is current or the audit recent) |
| wp-manual | never | a `manual-*.pdf` in `specs/manual/salida/` (only that folder is checked) |

What each skill leaves in the theme (paths, `require` lines, labels, the `woo:` marker) lives in `scripts/cadena/reglas.mjs`, with the file of the other skill it comes from. `tests/check.mjs` fails when one of those files no longer contains it. Engine versions are not checked here: each skill's `status.mjs` does that.
