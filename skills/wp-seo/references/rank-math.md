# Rank Math

v1 detects Rank Math, audits the site the same way (the audit reads HTML) and adds the schema through `rank_math/json_ld`. It does not write Rank Math's settings: Herramientas › SEO del tema shows the proposed values as a checklist to do by hand. Not tested on a real Rank Math site yet; verify the output with the Rich Results Test.

Source: https://rankmath.com/kb/filters-hooks-api-developer/ (and the plugin's `includes/class-installer.php`).

| Yoast (config.php) | Rank Math (Títulos y meta) | Option key (`rank-math-options-titles`) |
|---|---|---|
| `title-<type>` | Tipos de contenido › <type> › Título | `pt_<type>_title` |
| `title-ptarchive-<type>` | Tipos de contenido › <type> › Título del archivo | `pt_<type>_archive_title` |
| `title-tax-<tax>` | Taxonomías › <tax> › Título | `tax_<tax>_title` |
| `noindex-tax-<tax>` | Taxonomías › <tax> › Robots: noindex | `tax_<tax>_custom_robots` + `tax_<tax>_robots` |
| `disable-author` | Autores › Archivos de autor: desactivado | `disable_author_archives` |
| `disable-date` | Misceláneas › Archivos de fecha: desactivado | `disable_date_archives` |
| `enable_llms_txt` | Panel › módulo "LLMS Txt" | module |
| `_yoast_wpseo_focuskw` / `_title` / `_metadesc` | the post's Rank Math box | `rank_math_focus_keyword`, `rank_math_title`, `rank_math_description` |

Variables differ: Rank Math uses `%title%`, `%sep%`, `%sitename%`, `%pt_plural%`, `%term%`, `%customfield(<meta_key>)%`. Translate the templates when writing them by hand.
